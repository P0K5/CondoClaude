import React from "react";
import { after } from "next/server";
import type {
  PrismaClient,
  AuditAction,
  EmailType,
  EmailStatus,
  EmailLog,
  Prisma,
} from "@prisma/client";
import { resend, EMAIL_FROM } from "@/lib/resend";
import { translate } from "@/lib/translate";
import { renderReceiptToBuffer } from "@/components/pdf/receipt-template";
import { PaymentReceipt } from "@/emails/PaymentReceipt";
import {
  AnnualBudgetActivation,
  type AnnualBudgetActivationProps,
} from "@/emails/AnnualBudgetActivation";
import {
  MidYearRevision,
  type MidYearRevisionProps,
} from "@/emails/MidYearRevision";
import {
  PenaltyApplied,
  type PenaltyAppliedProps,
} from "@/emails/PenaltyApplied";
import { CreditApplied, type CreditAppliedProps } from "@/emails/CreditApplied";
import { PaymentReminder } from "@/emails/PaymentReminder";
import type { OverdueCharge } from "@/emails/PaymentReminder";
import { MonthlySummary } from "@/emails/MonthlySummary";
import { Welcome } from "@/emails/Welcome";
import { describeCharge } from "@/lib/charge-description";
import {
  buildReceiptLineItems,
  type ReceiptLineItem,
} from "@/lib/receipt-line-items";

// ---------------------------------------------------------------------------
// Shared types
// ---------------------------------------------------------------------------

export type Locale = "pt" | "en";

export interface EmailAttachment {
  filename: string;
  content: Buffer;
}

/** Per-template typed data. Extend this union as new templates are built
 * (each in its own issue, per #56's "Update (2026-12-18)" scope note). */
export interface ReceiptEmailData {
  recipientName: string;
  condominiumName: string;
  condominiumAddress?: string;
  amount: string; // formatted, e.g. "450.00"
  paymentMethod: string;
  paymentDate: string; // formatted, e.g. "22/03/2026"
  receiptNumber: string;
  /** Pre-grouped by Charge.kind, reserve-fund charges nested under their
   * ordinary sibling — see lib/receipt-line-items.ts and issue #60. */
  lineItems: ReceiptLineItem[];
  portalUrl: string;
}

/** `locale` is supplied by `sendEmail()`/`renderTemplate()` itself (same
 * value as `SendEmailParams.locale`), so each per-template data type omits it
 * from the template component's own props — re-deriving the other fields
 * from the component's `Props` type (rather than duplicating them) keeps the
 * two in sync automatically when a template's props change. */
export type AnnualBudgetActivationEmailData = Omit<
  AnnualBudgetActivationProps,
  "locale"
>;
export type MidYearRevisionEmailData = Omit<MidYearRevisionProps, "locale">;
export type PenaltyAppliedEmailData = Omit<PenaltyAppliedProps, "locale">;
export type CreditAppliedEmailData = Omit<CreditAppliedProps, "locale">;

/** Per-owner data for the REMINDER template — sent by the overdue-reminders
 * cron (#64). One email per owner, aggregating every OVERDUE charge of
 * theirs the cron found. */
export interface ReminderEmailData {
  recipientName: string;
  condominiumName: string;
  condominiumAddress?: string;
  overdueCharges: OverdueCharge[];
  totalOverdue: string; // formatted, e.g. "€ 900,00"
  portalUrl: string;
}

/** Per-condominium data for the MONTHLY_SUMMARY template — sent by the
 * monthly-summary cron (#64) to every ADMIN user of the condominium. */
export interface MonthlySummaryEmailData {
  condominiumName: string;
  condominiumAddress?: string;
  month: string; // localized month name, e.g. "Março" / "March"
  year: number;
  revenue: string; // formatted
  expenses: string; // formatted
  balance: string; // formatted
  collectionRate: number; // percentage, e.g. 72
  paidCount: number;
  totalCount: number;
  pendingCount: number;
  pendingAmount: string; // formatted
  overdueCount: number;
  overdueAmount: string; // formatted
  openTickets: number;
  resolvedTickets: number;
  reserveFund: string; // formatted
  reserveFundHealthy: boolean;
  dashboardUrl: string;
}

export interface WelcomeEmailData {
  recipientName: string;
  unitIdentifier: string;
  condominiumName: string;
  condominiumAddress?: string;
  magicLinkUrl: string;
  expiresIn: number; // hours
}

export type EmailTemplateData =
  | ReceiptEmailData
  | AnnualBudgetActivationEmailData
  | MidYearRevisionEmailData
  | PenaltyAppliedEmailData
  | CreditAppliedEmailData
  | ReminderEmailData
  | MonthlySummaryEmailData
  | WelcomeEmailData;

export interface SendEmailParams {
  to: string;
  template: EmailType;
  data: EmailTemplateData;
  locale: Locale;
  attachments?: EmailAttachment[];
  /** Condominium the email belongs to — required so EmailLog can scope it. */
  condominiumId: string;
  /** User this email is addressed to, when known (for the EmailLog relation). */
  recipientId?: string | null;
}

export interface SendEmailResult {
  success: boolean;
  emailLogId: string;
  error?: string;
}

// ---------------------------------------------------------------------------
// Retry configuration
// ---------------------------------------------------------------------------

// 3 retries after the first attempt (4 attempts total), exponential backoff
// 1s / 4s / 16s between attempts, per the issue's acceptance criteria.
export const RETRY_DELAYS_MS = [1000, 4000, 16000];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface AttemptResult {
  success: boolean;
  error?: string;
}

export interface RunRetryAttemptsOptions {
  /** Delays (ms) between attempts. Defaults to RETRY_DELAYS_MS. */
  delaysMs?: number[];
  /** Overridable for tests, so backoff logic can be verified without
   * waiting real wall-clock seconds. */
  sleepFn?: (ms: number) => Promise<void>;
  /** Called after every attempt (1-indexed), before any delay. May return a
   * promise (e.g. to persist the attempt's outcome) — awaited before the
   * next delay/attempt, so writes happen in order. */
  onAttempt?: (attempt: number, result: AttemptResult) => void | Promise<void>;
}

export interface RunRetryAttemptsResult extends AttemptResult {
  attempts: number;
}

/** The final, settled outcome of sendEmail()'s retry chain — passed to its
 * optional `onSettled` hook. `attempts === 1` means it settled on the very
 * first try (success or failure, no retries happened); `attempts > 1` means
 * at least one retry ran before the chain settled. */
export interface SendEmailSettledResult {
  status: "SENT" | "FAILED";
  emailLogId: string;
  attempts: number;
  error?: string;
}

/**
 * Run `attemptFn` up to `delaysMs.length + 1` times, sleeping `delaysMs[i]`
 * between attempt `i+1` and `i+2`, stopping as soon as one succeeds. Pure
 * retry/backoff logic, decoupled from EmailLog/Resend so it can be unit
 * tested directly (see services/__tests__/email.service.test.ts).
 */
export async function runRetryAttempts(
  attemptFn: () => Promise<AttemptResult>,
  options: RunRetryAttemptsOptions = {},
): Promise<RunRetryAttemptsResult> {
  const delays = options.delaysMs ?? RETRY_DELAYS_MS;
  const sleepFn = options.sleepFn ?? sleep;
  const maxAttempts = delays.length + 1;
  let lastError: string | undefined;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const result = await attemptFn();
    await options.onAttempt?.(attempt, result);

    if (result.success) {
      return { success: true, attempts: attempt };
    }
    lastError = result.error;

    if (attempt < maxAttempts) {
      await sleepFn(delays[attempt - 1]!);
    }
  }

  return { success: false, attempts: maxAttempts, error: lastError };
}

function createDeferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
} {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/**
 * Keep `work` running after this request's response is sent, using Next's
 * `after()` (backed by `waitUntil` on Vercel) — without it, a serverless
 * function is frozen/terminated as soon as the response goes out, and the
 * background retry chain below would never actually get to run its
 * setTimeout-delayed attempts.
 *
 * `after()` throws when called outside a request scope (e.g. these
 * standalone test scripts, or any future non-request caller) — fall back to
 * a plain unawaited promise there, since there's nothing else to hook into.
 */
function scheduleBackground(work: Promise<unknown>): void {
  try {
    after(work);
  } catch {
    void work;
  }
}

// ---------------------------------------------------------------------------
// Rate limiting awareness (Resend free tier: 100 emails/day)
// ---------------------------------------------------------------------------

const DAILY_RATE_LIMIT = 100;
const DAILY_RATE_LIMIT_WARNING_THRESHOLD = 90;

async function warnIfApproachingDailyLimit(
  prisma: PrismaClient,
): Promise<void> {
  // Resend's quota resets at UTC midnight, not server-local midnight — use
  // the UTC day boundary so the count doesn't drift by a few hours around
  // local midnight.
  const now = new Date();
  const startOfDay = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );

  // Resend's 100/day limit is per account, not per condominium, so this is
  // intentionally NOT scoped to a condominiumId. Only count emails that
  // actually went out (SENT) — PENDING/FAILED rows never reached Resend
  // (or didn't count against the quota), so including them would
  // over-count and trigger the warning too early.
  const sentToday = await prisma.emailLog.count({
    where: { createdAt: { gte: startOfDay }, status: "SENT" },
  });

  if (sentToday >= DAILY_RATE_LIMIT_WARNING_THRESHOLD) {
    console.warn(
      `[email.service] Approaching Resend daily rate limit: ${sentToday}/${DAILY_RATE_LIMIT} emails sent today (account-wide).`,
    );
  }
}

// ---------------------------------------------------------------------------
// Template rendering
// ---------------------------------------------------------------------------

interface RenderedTemplate {
  subject: string;
  react: React.ReactElement;
}

/**
 * Thrown by renderTemplate() when a template isn't implemented yet. Kept as
 * a distinct error type — rather than a generic `Error` whose message
 * `resendEmail()` would otherwise have to pattern-match later — so the
 * render-failure branch below can tag the persisted EmailLog row with
 * `TEMPLATE_NOT_IMPLEMENTED_ERROR_MARKER` reliably, and `resendEmail()` can
 * recognize that marker without fragile substring-matching on free-form
 * error text.
 */
class TemplateNotImplementedError extends Error {
  constructor(template: EmailType) {
    super(`Email template not implemented yet: ${template}`);
    this.name = "TemplateNotImplementedError";
  }
}

/**
 * Prefix persisted on `EmailLog.error` whenever the failure was a
 * `TemplateNotImplementedError` (see renderTemplate()'s default case) — the
 * exception object itself doesn't survive past the request that created the
 * log row, so `resendEmail()` needs something durable in the stored string
 * to recognize "retrying this would just fail identically forever" later.
 */
export const TEMPLATE_NOT_IMPLEMENTED_ERROR_MARKER =
  "[template-not-implemented]";

function renderTemplate(
  template: EmailType,
  locale: Locale,
  data: EmailTemplateData,
): RenderedTemplate {
  switch (template) {
    case "RECEIPT": {
      const receiptData = data as ReceiptEmailData;
      const subject =
        locale === "pt"
          ? `[${receiptData.condominiumName}] Recibo ${receiptData.receiptNumber}`
          : `[${receiptData.condominiumName}] Receipt ${receiptData.receiptNumber}`;
      return {
        subject,
        react: React.createElement(PaymentReceipt, {
          locale,
          ...receiptData,
        }),
      };
    }
    case "ANNUAL_BUDGET_ACTIVATION": {
      const budgetData = data as AnnualBudgetActivationEmailData;
      const subject =
        locale === "pt"
          ? `[${budgetData.condominiumName}] Orçamento ${budgetData.fiscalYear} aprovado`
          : `[${budgetData.condominiumName}] Budget ${budgetData.fiscalYear} approved`;
      return {
        subject,
        react: React.createElement(AnnualBudgetActivation, {
          locale,
          ...budgetData,
        }),
      };
    }
    case "MID_YEAR_REVISION": {
      const revisionData = data as MidYearRevisionEmailData;
      const subject =
        locale === "pt"
          ? `[${revisionData.condominiumName}] Revisão do orçamento ${revisionData.fiscalYear}`
          : `[${revisionData.condominiumName}] ${revisionData.fiscalYear} budget revision`;
      return {
        subject,
        react: React.createElement(MidYearRevision, {
          locale,
          ...revisionData,
        }),
      };
    }
    case "PENALTY_APPLIED": {
      const penaltyData = data as PenaltyAppliedEmailData;
      const subject =
        locale === "pt"
          ? `[${penaltyData.condominiumName}] Penalidade por atraso aplicada`
          : `[${penaltyData.condominiumName}] Late-payment penalty applied`;
      return {
        subject,
        react: React.createElement(PenaltyApplied, {
          locale,
          ...penaltyData,
        }),
      };
    }
    case "CREDIT_APPLIED": {
      const creditData = data as CreditAppliedEmailData;
      const subject =
        locale === "pt"
          ? `[${creditData.condominiumName}] Crédito aplicado à sua fração`
          : `[${creditData.condominiumName}] Credit applied to your unit`;
      return {
        subject,
        react: React.createElement(CreditApplied, {
          locale,
          ...creditData,
        }),
      };
    }
    case "REMINDER": {
      const reminderData = data as ReminderEmailData;
      const subject =
        locale === "pt"
          ? `[${reminderData.condominiumName}] Pagamentos em atraso`
          : `[${reminderData.condominiumName}] Overdue payments`;
      return {
        subject,
        react: React.createElement(PaymentReminder, {
          locale,
          ...reminderData,
        }),
      };
    }
    case "MONTHLY_SUMMARY": {
      const summaryData = data as MonthlySummaryEmailData;
      const subject =
        locale === "pt"
          ? `[${summaryData.condominiumName}] Resumo Mensal — ${summaryData.month} ${summaryData.year}`
          : `[${summaryData.condominiumName}] Monthly Summary — ${summaryData.month} ${summaryData.year}`;
      return {
        subject,
        react: React.createElement(MonthlySummary, {
          locale,
          ...summaryData,
        }),
      };
    }
    case "WELCOME": {
      const welcomeData = data as WelcomeEmailData;
      const subject = "Bem-vindo ao CondoGest / Welcome to CondoGest";
      return {
        subject,
        react: React.createElement(Welcome, {
          recipientName: welcomeData.recipientName,
          unitIdentifier: welcomeData.unitIdentifier,
          condominiumName: welcomeData.condominiumName,
          condominiumAddress: welcomeData.condominiumAddress,
          magicLinkUrl: welcomeData.magicLinkUrl,
          expiresIn: welcomeData.expiresIn,
        }),
      };
    }
    // ANNOUNCEMENT, TICKET_NEW and TICKET_UPDATE templates are built by
    // their own issues (see #56 "Update (2026-12-18)") — the enum +
    // EmailLog schema already support them so those issues don't each
    // need their own Prisma migration.
    default:
      throw new TemplateNotImplementedError(template);
  }
}

// ---------------------------------------------------------------------------
// sendEmail — generic, template-driven email send via the EmailLog table
// ---------------------------------------------------------------------------

async function attemptSend(
  to: string,
  subject: string,
  react: React.ReactElement,
  attachments?: EmailAttachment[],
): Promise<{ success: boolean; error?: string }> {
  try {
    const result = await resend.emails.send({
      from: EMAIL_FROM,
      to: [to],
      subject,
      react,
      ...(attachments && attachments.length > 0 ? { attachments } : {}),
    });

    if (result.error) {
      throw new Error(result.error.message);
    }
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Unknown error",
    };
  }
}

/**
 * Run the full retry chain (up to 4 attempts, exponential backoff) and
 * persist the final outcome to EmailLog once it settles. Never throws.
 */
async function persistAttemptOutcome(
  prisma: PrismaClient,
  emailLogId: string,
  result: AttemptResult,
): Promise<void> {
  await prisma.emailLog
    .update({
      where: { id: emailLogId },
      data: result.success
        ? { status: "SENT", sentAt: new Date(), error: null }
        : { status: "FAILED", error: result.error ?? "Unknown error" },
    })
    .catch((err: unknown) => {
      // Best-effort — the log row may have been removed/changed; the email
      // send outcome above is unaffected either way. Still surface it:
      // a persistently failing update here would otherwise be invisible.
      console.error(
        `[email.service] Failed to persist status for EmailLog ${emailLogId}:`,
        err,
      );
    });
}

/**
 * Run the full retry chain (up to 4 attempts, exponential backoff),
 * persisting EACH attempt's outcome to EmailLog as it happens — not just
 * the final one. If the background chain gets frozen/killed before a later
 * retry runs (see sendEmail's docstring), the row is left at `FAILED` with
 * a real error from the attempt that did complete, never stuck at
 * `PENDING` with no explanation.
 */
async function runAndPersist(
  prisma: PrismaClient,
  emailLogId: string,
  to: string,
  subject: string,
  react: React.ReactElement,
  attachments: EmailAttachment[] | undefined,
  onFirstAttempt: (result: AttemptResult) => void,
): Promise<RunRetryAttemptsResult> {
  let firstAttemptSeen = false;

  return runRetryAttempts(() => attemptSend(to, subject, react, attachments), {
    onAttempt: async (attempt, result) => {
      // Persist BEFORE resolving the first-attempt deferred below:
      // sendEmail only awaits that deferred, so if it resolved first, the
      // caller could observe EmailLog still at PENDING for an instant.
      // `finally` guarantees the deferred still resolves even if persisting
      // ever starts throwing (it doesn't today — persistAttemptOutcome
      // swallows its own errors — but sendEmail hanging forever on a future
      // regression there would be a far worse failure than a stale log row).
      try {
        await persistAttemptOutcome(prisma, emailLogId, result);
      } finally {
        if (attempt === 1 && !firstAttemptSeen) {
          firstAttemptSeen = true;
          onFirstAttempt(result);
        }
      }
    },
  });
}

/**
 * Send an email using one of the generic templates, logging every attempt to
 * EmailLog (the single source of truth for delivery status).
 *
 * Non-blocking in the sense the acceptance criteria care about: this always
 * awaits only the *first* send attempt — a Resend outage never makes an API
 * response hang. If that attempt fails, the remaining retries (exponential
 * backoff: 1s, 4s, 16s) run in the background via `after()` and are not
 * awaited. EmailLog is updated as each background retry settles,
 * independently of whatever this call already returned — so the immediate
 * return value only ever reflects the first attempt.
 *
 * Pass `onSettled` to find out what the retry chain's FINAL outcome was —
 * not just the first attempt's. It fires exactly once, always
 * asynchronously relative to this function's own return (it's a `.then()`
 * on the same backgrounded chain used for retries) — even when no retry was
 * needed, don't assume it has already fired by the time `await sendEmail()`
 * resolves. Use it to keep something else (e.g. an audit trail) eventually
 * consistent with EmailLog without blocking the caller on it — see
 * `sendReceiptEmail`.
 */
export async function sendEmail(
  prisma: PrismaClient,
  params: SendEmailParams,
  options: {
    skipRateLimitCheck?: boolean;
    onSettled?: (result: SendEmailSettledResult) => void | Promise<void>;
  } = {},
): Promise<SendEmailResult> {
  if (!options.skipRateLimitCheck) {
    await warnIfApproachingDailyLimit(prisma);
  }

  let rendered: RenderedTemplate;
  try {
    rendered = renderTemplate(params.template, params.locale, params.data);
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : "Unknown error";
    const isTemplateNotImplemented = err instanceof TemplateNotImplementedError;
    const failedLog = await prisma.emailLog.create({
      data: {
        type: params.template,
        recipientEmail: params.to,
        recipientId: params.recipientId ?? null,
        subject: `(template not implemented: ${params.template})`,
        status: "FAILED",
        // Tag the stored error so resendEmail() can later recognize "this
        // will fail identically forever" without re-rendering the template
        // — see TEMPLATE_NOT_IMPLEMENTED_ERROR_MARKER's docstring.
        error: isTemplateNotImplemented
          ? `${TEMPLATE_NOT_IMPLEMENTED_ERROR_MARKER} ${errorMessage}`
          : errorMessage,
        condominiumId: params.condominiumId,
        locale: params.locale,
        // `as unknown as` is required here: EmailTemplateData is a plain
        // interface (no index signature), and Prisma.InputJsonObject needs
        // one for direct structural assignability — this isn't optional
        // type-silencing, tsc rejects a single-step cast.
        payload: params.data as unknown as Prisma.InputJsonValue,
      },
    });

    // Defer onSettled the same way the success/retry path below does (a
    // `.then()` on a backgrounded promise), never call it inline before
    // returning — otherwise it's guaranteed to have already fired by the
    // time `await sendEmail(...)` resolves, which breaks the "always
    // asynchronous relative to this function's own return" contract
    // documented on sendEmail() for every code path, not just this one.
    scheduleBackground(
      Promise.resolve()
        .then(() =>
          options.onSettled?.({
            status: "FAILED",
            emailLogId: failedLog.id,
            attempts: 0,
            error: errorMessage,
          }),
        )
        .catch((err: unknown) => {
          // onSettled is caller-supplied and could throw; a bug here must
          // never produce an unhandled rejection in the background.
          console.error(
            `[email.service] Error finalizing EmailLog ${failedLog.id}:`,
            err,
          );
        }),
    );
    return { success: false, emailLogId: failedLog.id, error: errorMessage };
  }

  const emailLog = await prisma.emailLog.create({
    data: {
      type: params.template,
      recipientEmail: params.to,
      recipientId: params.recipientId ?? null,
      subject: rendered.subject,
      status: "PENDING",
      condominiumId: params.condominiumId,
      locale: params.locale,
      // See the comment on the same cast above (render-failure branch).
      payload: params.data as unknown as Prisma.InputJsonValue,
    },
  });

  const firstAttemptDeferred = createDeferred<AttemptResult>();

  // Fire the full retry chain, but only await the first attempt below —
  // retries 2-4 (if needed) keep running after this function returns.
  // `onSettled` fires once, whenever the chain actually settles — on the
  // first attempt if it succeeds or there's no onSettled-worthy retry yet
  // possible to observe synchronously, or later from the background
  // continuation once retries 2-4 run.
  const chain = runAndPersist(
    prisma,
    emailLog.id,
    params.to,
    rendered.subject,
    rendered.react,
    params.attachments,
    (result) => firstAttemptDeferred.resolve(result),
  )
    .then((final) =>
      options.onSettled?.({
        status: final.success ? "SENT" : "FAILED",
        emailLogId: emailLog.id,
        attempts: final.attempts,
        error: final.error,
      }),
    )
    .catch((err: unknown) => {
      // runAndPersist already swallows its own errors; onSettled is
      // caller-supplied and could throw too. Either way, a bug here must
      // never produce an unhandled rejection in the background.
      console.error(
        `[email.service] Error finalizing EmailLog ${emailLog.id}:`,
        err,
      );
    });
  scheduleBackground(chain);

  const firstAttempt = await firstAttemptDeferred.promise;

  return {
    success: firstAttempt.success,
    emailLogId: emailLog.id,
    error: firstAttempt.error,
  };
}

// ---------------------------------------------------------------------------
// sendEmailBatch — sequential batch send with a small delay (rate limiting)
// ---------------------------------------------------------------------------

/**
 * Send a batch of emails sequentially with a small delay between sends, to
 * stay within Resend's rate limits (e.g. announcements to all owners).
 */
export async function sendEmailBatch(
  prisma: PrismaClient,
  items: SendEmailParams[],
  delayMs = 200,
): Promise<SendEmailResult[]> {
  // Check once per batch, not once per item — a 200-recipient announcement
  // would otherwise run 200 extra EmailLog.count queries for a number that
  // barely changes between consecutive sends a few hundred ms apart.
  await warnIfApproachingDailyLimit(prisma);

  const results: SendEmailResult[] = [];
  for (let i = 0; i < items.length; i++) {
    results.push(
      await sendEmail(prisma, items[i]!, { skipRateLimitCheck: true }),
    );
    if (i < items.length - 1) {
      await sleep(delayMs);
    }
  }
  return results;
}

// ---------------------------------------------------------------------------
// getEmailLog — paginated, filterable query over EmailLog
// ---------------------------------------------------------------------------

export interface GetEmailLogFilters {
  type?: EmailType;
  status?: EmailStatus;
  recipientEmail?: string;
  from?: Date;
  to?: Date;
  page?: number; // 1-based, default 1
  pageSize?: number; // default 20
}

export interface GetEmailLogResult {
  logs: EmailLog[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export async function getEmailLog(
  prisma: PrismaClient,
  condominiumId: string,
  filters: GetEmailLogFilters = {},
): Promise<GetEmailLogResult> {
  const page = filters.page && filters.page > 0 ? filters.page : 1;
  const pageSize =
    filters.pageSize && filters.pageSize > 0 ? filters.pageSize : 20;

  const where: Prisma.EmailLogWhereInput = {
    condominiumId,
    ...(filters.type ? { type: filters.type } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.recipientEmail
      ? { recipientEmail: filters.recipientEmail }
      : {}),
    ...(filters.from || filters.to
      ? {
          createdAt: {
            ...(filters.from ? { gte: filters.from } : {}),
            ...(filters.to ? { lte: filters.to } : {}),
          },
        }
      : {}),
  };

  const [logs, total] = await Promise.all([
    prisma.emailLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.emailLog.count({ where }),
  ]);

  return {
    logs,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

// ---------------------------------------------------------------------------
// resendEmail — retry a previously failed email from the log
// ---------------------------------------------------------------------------

export interface ResendEmailResult {
  success: boolean;
  error?: string;
  /** The id of the new EmailLog row created for the retry attempt, when one
   * was created (i.e. once validation of the original log passed) — lets
   * callers correlate the original FAILED row with its retry. */
  emailLogId?: string;
}

/**
 * Retry a previously FAILED email using the template data stored in its
 * EmailLog row. Not supported for templates whose attachments must be
 * freshly generated (currently only RECEIPT) — those keep their own
 * dedicated resend path (`resendReceiptEmail`), which regenerates the PDF
 * from the source Payment.
 */
export async function resendEmail(
  prisma: PrismaClient,
  emailLogId: string,
): Promise<ResendEmailResult> {
  const log = await prisma.emailLog.findUnique({ where: { id: emailLogId } });
  if (!log) {
    return { success: false, error: `EmailLog not found: ${emailLogId}` };
  }

  if (log.type === "RECEIPT") {
    return {
      success: false,
      error:
        "RECEIPT emails must be resent via resendReceiptEmail (regenerates the PDF attachment).",
    };
  }

  if (log.status !== "FAILED") {
    return {
      success: false,
      error: `EmailLog is ${log.status}, not FAILED — nothing to resend.`,
    };
  }

  // The original failure was renderTemplate() throwing because this
  // template isn't implemented yet (see sendEmail()'s render-failure
  // branch) — retrying would re-render the same unimplemented template,
  // fail identically, and (since resendEmail creates a new row per attempt
  // rather than mutating this one) leave behind an unbounded chain of
  // duplicate FAILED rows every time someone calls resendEmail on it. Every
  // non-RECEIPT template is in this state today (#56's explicit scope), so
  // reject up front with a clear reason instead of duplicating the row.
  if (log.error?.startsWith(TEMPLATE_NOT_IMPLEMENTED_ERROR_MARKER)) {
    return {
      success: false,
      error: `Cannot resend: the ${log.type} email template is not implemented yet, so retrying would fail identically. Resend once the template is built.`,
    };
  }

  if (!log.payload || !log.locale) {
    return {
      success: false,
      error: "EmailLog is missing the template data needed to resend it.",
    };
  }

  // Generic shape guard: `payload` must be a plain JSON object (not an
  // array, string, number, boolean) for any template's data to make sense.
  // This can't validate against a specific template's fields — none of the
  // non-RECEIPT templates exist yet (#56's explicit scope) — but it turns
  // a clearly-malformed/legacy payload into a distinct, honest error
  // instead of silently feeding it into renderTemplate().
  if (typeof log.payload !== "object" || Array.isArray(log.payload)) {
    return {
      success: false,
      error: "EmailLog payload is not a valid template data object.",
    };
  }

  if (log.locale !== "pt" && log.locale !== "en") {
    return {
      success: false,
      error: `EmailLog has an unsupported locale: ${log.locale}`,
    };
  }

  const result = await sendEmail(prisma, {
    to: log.recipientEmail,
    template: log.type,
    // `as unknown as` is required here too: Prisma's JsonValue is a wide
    // union (string | number | boolean | JsonObject | JsonArray | null)
    // tsc won't narrow directly to the specific EmailTemplateData shape.
    data: log.payload as unknown as EmailTemplateData,
    locale: log.locale,
    condominiumId: log.condominiumId,
    recipientId: log.recipientId,
  });

  return {
    success: result.success,
    error: result.error,
    emailLogId: result.emailLogId,
  };
}

// ---------------------------------------------------------------------------
// sendReceiptEmail — send receipt email for a payment
// ---------------------------------------------------------------------------

export interface SendReceiptEmailResult {
  success: boolean;
  error?: string;
}

/**
 * Send a receipt email for a payment to the unit owner.
 * Fetches payment details, generates PDF, and sends via the generic
 * sendEmail() (Resend + EmailLog).
 * Writes AuditLog entry with status (RECEIPT_EMAILED or RECEIPT_EMAIL_FAILED) —
 * kept alongside the new EmailLog entry since other code (and the audit
 * trail) already depends on these AuditLog actions.
 * Updates receiptSentAt on success.
 *
 * Non-blocking: like sendEmail(), this only awaits the *first* send
 * attempt — the caller (a payment Server Action) gets its response at the
 * same speed as before #56, even during a Resend outage. If that first
 * attempt fails, the AuditLog/receiptSentAt this function sets reflect
 * that immediately — but a background retry (sendEmail()'s `onSettled`
 * hook below) can still flip the outcome to SENT later. When that happens,
 * a follow-up AuditLog entry is written and receiptSentAt is updated, so
 * the audit trail eventually catches up with EmailLog's real outcome
 * instead of staying wrong forever on a transient failure a retry fixed.
 */
export async function sendReceiptEmail(
  prisma: PrismaClient,
  paymentId: string,
  locale: Locale = "pt",
): Promise<SendReceiptEmailResult> {
  try {
    // 1. Fetch payment with all required relations
    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: {
        unit: {
          include: {
            currentOwner: true,
            condominium: true,
          },
        },
        charge: {
          include: {
            quota: true,
          },
        },
        registeredBy: true,
      },
    });

    if (!payment) {
      throw new Error(`Payment not found: ${paymentId}`);
    }

    // 2. Check if owner has email
    const ownerEmail = payment.unit.currentOwner?.email;
    if (!ownerEmail) {
      // Log warning to AuditLog
      await prisma.auditLog.create({
        data: {
          action: "RECEIPT_EMAIL_FAILED" as AuditAction,
          entityType: "Payment",
          entityId: payment.receiptNumber,
          userId: payment.registeredById,
          condominiumId: payment.condominiumId,
          details: {
            reason: "No email found for unit owner",
            paymentId: payment.id,
            receiptNumber: payment.receiptNumber,
          },
        },
      });
      return { success: false, error: "No email found for unit owner" };
    }

    // 3. Fetch all payments sharing this receipt number (multi-charge support)
    // `charge.parentCharge.quota` lets quota-less charges (penalty/adjustment)
    // fall back to a meaningful description (see lib/charge-description.ts, #263).
    const allPaymentsForReceipt = await prisma.payment.findMany({
      where: {
        receiptNumber: payment.receiptNumber,
        condominiumId: payment.condominiumId,
      },
      include: {
        charge: {
          include: {
            quota: true,
            parentCharge: {
              include: { quota: { select: { description: true } } },
            },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    // 4. Generate PDF buffer
    const condominiumName = payment.unit.condominium?.name || "Condominium";
    const condominiumAddress = payment.unit.condominium?.address || "";
    const condominiumNif = payment.unit.condominium?.nif || undefined;

    const tCharge = await translate.getTranslations({
      locale,
      namespace: "payments.charge",
    });
    const receiptCharges = allPaymentsForReceipt.map((p) => ({
      description: describeCharge(p.charge, tCharge),
      period: "",
      amount: `€ ${Number(p.amount).toFixed(2).replace(".", ",")}`,
    }));
    const receiptTotal = allPaymentsForReceipt.reduce(
      (sum, p) => sum + Number(p.amount),
      0,
    );

    const pdfBuffer = await renderReceiptToBuffer({
      receiptNumber: payment.receiptNumber,
      condominiumName,
      condominiumAddress,
      condominiumNif,
      unitIdentifier: payment.unit.identifier,
      ownerName: payment.unit.currentOwner?.name || "Unit Owner",
      ownerNif: payment.unit.currentOwner?.nif || undefined,
      charges: receiptCharges,
      totalAmount: `€ ${receiptTotal.toFixed(2).replace(".", ",")}`,
      paymentMethod: payment.method,
      paymentDate: formatDatePT(payment.paymentDate),
      registeredBy: payment.registeredBy?.name || "Admin",
      emissionDate: formatDateShort(new Date()),
    });

    // 5. Send via the generic email service (Resend + EmailLog). Only the
    // first attempt is awaited (see sendEmail()'s docstring) — onSettled
    // catches the audit trail up if a later background retry flips a
    // first-attempt failure to an eventual success (step 7b below).
    const lineItems = buildReceiptLineItems(
      allPaymentsForReceipt.map((p) => ({
        amount: Number(p.amount),
        charge: p.charge,
      })),
      tCharge,
    );

    const emailResult = await sendEmail(
      prisma,
      {
        to: ownerEmail,
        template: "RECEIPT" as EmailType,
        locale,
        condominiumId: payment.condominiumId,
        recipientId: payment.unit.currentOwner?.id ?? null,
        data: {
          recipientName: payment.unit.currentOwner?.name || "Unit Owner",
          condominiumName,
          condominiumAddress: condominiumAddress || undefined,
          // The total across every charge sharing this receipt number, not
          // just this one Payment row — matches the PDF's `receiptTotal`
          // and the "Total pago" line the grouped breakdown below adds up
          // to (see docs/design/epic-7-email-system-templates.md §1).
          amount: `€ ${receiptTotal.toFixed(2).replace(".", ",")}`,
          paymentMethod: payment.method,
          paymentDate: formatDateShort(payment.paymentDate),
          receiptNumber: payment.receiptNumber,
          lineItems,
          portalUrl: buildPortalUrl(locale, "/financial/payments"),
        },
        attachments: [
          {
            filename: `${payment.receiptNumber}.pdf`,
            content: pdfBuffer,
          },
        ],
      },
      {
        onSettled: async (settled) => {
          if (settled.attempts <= 1 || settled.status !== "SENT") {
            // Either no retry was needed (the code below already records the
            // first attempt's own outcome) or it's still failing after
            // exhausting retries (no flip from what was already recorded) —
            // nothing to catch up either way.
            return;
          }
          try {
            // `receiptSentAt: null` makes this idempotent and race-safe: it
            // only touches rows the synchronous path below hasn't already
            // updated (e.g. if a manual resend raced with this background
            // retry).
            const updated = await prisma.payment.updateMany({
              where: {
                receiptNumber: payment.receiptNumber,
                condominiumId: payment.condominiumId,
                receiptSentAt: null,
              },
              data: { receiptSentAt: new Date() },
            });
            if (updated.count > 0) {
              await prisma.auditLog.create({
                data: {
                  action: "RECEIPT_EMAILED" as AuditAction,
                  entityType: "Payment",
                  entityId: payment.receiptNumber,
                  userId: payment.registeredById,
                  condominiumId: payment.condominiumId,
                  details: {
                    recipientEmail: ownerEmail,
                    paymentId: payment.id,
                    receiptNumber: payment.receiptNumber,
                    note: "A background retry succeeded after the initial send attempt failed; receiptSentAt updated retroactively.",
                  },
                },
              });
            }
          } catch (err) {
            console.error(
              `[email.service] Failed to catch up AuditLog/receiptSentAt for receipt ${payment.receiptNumber}:`,
              err,
            );
          }
        },
      },
    );

    if (!emailResult.success) {
      throw new Error(emailResult.error ?? "Failed to send receipt email");
    }

    // 6. Update receiptSentAt on all payments with the same receipt number
    await prisma.payment.updateMany({
      where: {
        receiptNumber: payment.receiptNumber,
        condominiumId: payment.condominiumId,
      },
      data: {
        receiptSentAt: new Date(),
      },
    });

    // 7. Write success AuditLog entry
    await prisma.auditLog.create({
      data: {
        action: "RECEIPT_EMAILED" as AuditAction,
        entityType: "Payment",
        entityId: payment.receiptNumber,
        userId: payment.registeredById,
        condominiumId: payment.condominiumId,
        details: {
          recipientEmail: ownerEmail,
          paymentId: payment.id,
          receiptNumber: payment.receiptNumber,
        },
      },
    });

    return { success: true };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : "Unknown error";

    // Log failure to AuditLog
    try {
      const payment = await prisma.payment.findUnique({
        where: { id: paymentId },
        select: {
          id: true,
          registeredById: true,
          condominiumId: true,
          receiptNumber: true,
        },
      });

      if (payment) {
        await prisma.auditLog.create({
          data: {
            action: "RECEIPT_EMAIL_FAILED" as AuditAction,
            entityType: "Payment",
            entityId: payment.receiptNumber,
            userId: payment.registeredById,
            condominiumId: payment.condominiumId,
            details: {
              error: errorMessage,
              paymentId: payment.id,
              receiptNumber: payment.receiptNumber,
            },
          },
        });
      }
    } catch {
      // Fail silently — logging the error already failed
    }

    return { success: false, error: errorMessage };
  }
}

// ---------------------------------------------------------------------------
// resendReceiptEmail — resend receipt email (updates receiptSentAt)
// ---------------------------------------------------------------------------

/**
 * Resend a receipt email for a payment, updating receiptSentAt even if already sent.
 * Same logic as sendReceiptEmail but explicitly for manual resend action.
 */
export async function resendReceiptEmail(
  prisma: PrismaClient,
  paymentId: string,
  locale: Locale = "pt",
): Promise<SendReceiptEmailResult> {
  // For resend, we use the same logic as sendReceiptEmail
  // The key difference is intentional: we ALWAYS update receiptSentAt on success
  return sendReceiptEmail(prisma, paymentId, locale);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatDatePT(date: Date): string {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

function formatDateShort(date: Date): string {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

/**
 * Build an absolute, locale-prefixed app URL for an email CTA (e.g.
 * "Ver no Portal"). Uses `NEXTAUTH_URL` (already required for Auth.js,
 * see `.env.example`) as the base — emails are sent from background
 * jobs/server actions with no request to derive an origin from.
 */
export function buildPortalUrl(locale: Locale, path: string): string {
  const envBase = process.env.NEXTAUTH_URL;
  if (!envBase && process.env.NODE_ENV === "production") {
    // Same "fail loud now" rationale as lib/resend.ts's missing API key:
    // a silent localhost fallback here means every customer-facing email
    // CTA link is broken in production with no visible error.
    console.error(
      "[email.service] NEXTAUTH_URL is not set in production — email CTA links will point at localhost.",
    );
  }
  const base = (envBase ?? "http://localhost:3000").replace(/\/$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${base}/${locale}${normalizedPath}`;
}
