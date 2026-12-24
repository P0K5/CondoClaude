/**
 * Unit tests for services/email.service.ts
 *
 * These tests use a hand-rolled in-memory mock of the Prisma client so they
 * run without a real database and without any test framework installation.
 * Run with: `npx tsx services/__tests__/email.service.test.ts`
 *
 * Each test function returns on pass, throws on failure.
 */

import {
  sendReceiptEmail,
  resendReceiptEmail,
  sendEmail,
  getEmailLog,
  resendEmail,
  runRetryAttempts,
  RETRY_DELAYS_MS,
  TEMPLATE_NOT_IMPLEMENTED_ERROR_MARKER,
  type ReceiptEmailData,
  type ReminderEmailData,
  type MonthlySummaryEmailData,
} from "../email.service";
import { resend } from "../../lib/resend";
import { translate } from "../../lib/translate";
import type { PrismaClient } from "@prisma/client";

// ---------------------------------------------------------------------------
// Mock types
// ---------------------------------------------------------------------------

type MockUser = {
  id: string;
  name: string;
  email: string;
};

type MockOwner = {
  id: string;
  name: string;
  email: string | null;
  nif?: string;
};

type MockCondominium = {
  id: string;
  name: string;
  address: string;
  nif?: string;
};

type MockUnit = {
  id: string;
  identifier: string;
  condominiumId: string;
  condominium: MockCondominium;
  currentOwner: MockOwner | null;
};

type MockQuota = {
  id: string;
  description: string;
  type: string;
  parentQuotaId: string | null;
};

type MockCharge = {
  id: string;
  kind: string;
  quotaId: string;
  quota: MockQuota;
  dueDate: Date;
  parentCharge: { quota: { description: string } | null } | null;
};

type MockPayment = {
  id: string;
  condominiumId: string;
  chargeId: string;
  unitId: string;
  amount: { toFixed: (n: number) => string };
  method: string;
  receiptNumber: string;
  receiptSentAt: Date | null;
  paymentDate: Date;
  registeredById: string;
  unit: MockUnit;
  charge: MockCharge;
  registeredBy: MockUser;
};

type MockAuditLog = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  userId: string;
  condominiumId: string;
  details: unknown;
};

type MockEmailLog = {
  id: string;
  type: string;
  recipientEmail: string;
  recipientId: string | null;
  subject: string;
  status: string;
  sentAt: Date | null;
  error: string | null;
  condominiumId: string;
  createdAt: Date;
  locale: string | null;
  payload: unknown;
};

// ---------------------------------------------------------------------------
// Minimal `where` matcher for EmailLog, covering the shapes getEmailLog()
// and warnIfApproachingDailyLimit() build.
// ---------------------------------------------------------------------------

function filterEmailLogs(logs: MockEmailLog[], where: unknown): MockEmailLog[] {
  const w = (where as Record<string, unknown>) ?? {};
  return logs.filter((log) => {
    if (w["condominiumId"] && log.condominiumId !== w["condominiumId"])
      return false;
    if (w["type"] && log.type !== w["type"]) return false;
    if (w["status"] && log.status !== w["status"]) return false;
    if (w["recipientEmail"] && log.recipientEmail !== w["recipientEmail"])
      return false;
    const createdAt = w["createdAt"] as { gte?: Date; lte?: Date } | undefined;
    if (createdAt?.gte && log.createdAt < createdAt.gte) return false;
    if (createdAt?.lte && log.createdAt > createdAt.lte) return false;
    return true;
  });
}

// ---------------------------------------------------------------------------
// In-memory Prisma mock for email service
// ---------------------------------------------------------------------------

function buildPrismaMock() {
  const payments: MockPayment[] = [];
  const auditLogs: MockAuditLog[] = [];
  const emailLogs: MockEmailLog[] = [];
  let idCounter = 0;

  function nextId(prefix: string) {
    return `${prefix}-${++idCounter}`;
  }

  const mock = {
    payment: {
      findUnique: async ({ where }: Record<string, unknown>) => {
        const w = where as Record<string, unknown>;
        const payment = payments.find((p) => p.id === w["id"]);
        return payment ?? null;
      },
      findMany: async ({ where }: Record<string, unknown>) => {
        const w = where as Record<string, unknown>;
        return payments.filter(
          (p) =>
            p.receiptNumber === w["receiptNumber"] &&
            p.condominiumId === w["condominiumId"],
        );
      },
      updateMany: async ({ where, data }: Record<string, unknown>) => {
        const w = where as Record<string, unknown>;
        const d = data as Record<string, unknown>;
        const updated: MockPayment[] = [];
        for (const p of payments) {
          if (
            p.receiptNumber === w["receiptNumber"] &&
            p.condominiumId === w["condominiumId"]
          ) {
            p.receiptSentAt = d["receiptSentAt"] as Date;
            updated.push(p);
          }
        }
        return { count: updated.length };
      },
    },
    auditLog: {
      create: async ({ data }: Record<string, unknown>) => {
        const d = data as Record<string, unknown>;
        const log: MockAuditLog = {
          id: nextId("audit"),
          action: d["action"] as string,
          entityType: d["entityType"] as string,
          entityId: d["entityId"] as string,
          userId: d["userId"] as string,
          condominiumId: d["condominiumId"] as string,
          details: d["details"],
        };
        auditLogs.push(log);
        return log;
      },
    },
    emailLog: {
      create: async ({ data }: Record<string, unknown>) => {
        const d = data as Record<string, unknown>;
        const log: MockEmailLog = {
          id: nextId("email"),
          type: d["type"] as string,
          recipientEmail: d["recipientEmail"] as string,
          recipientId: (d["recipientId"] as string | null) ?? null,
          subject: d["subject"] as string,
          status: (d["status"] as string) ?? "PENDING",
          sentAt: (d["sentAt"] as Date | null) ?? null,
          error: (d["error"] as string | null) ?? null,
          condominiumId: d["condominiumId"] as string,
          createdAt: new Date(),
          locale: (d["locale"] as string | null) ?? null,
          payload: d["payload"] ?? null,
        };
        emailLogs.push(log);
        return log;
      },
      update: async ({ where, data }: Record<string, unknown>) => {
        const w = where as Record<string, unknown>;
        const d = data as Record<string, unknown>;
        const log = emailLogs.find((l) => l.id === w["id"]);
        if (!log) throw new Error(`EmailLog not found: ${w["id"]}`);
        Object.assign(log, d);
        return log;
      },
      findUnique: async ({ where }: Record<string, unknown>) => {
        const w = where as Record<string, unknown>;
        return emailLogs.find((l) => l.id === w["id"]) ?? null;
      },
      findMany: async ({ where, skip, take }: Record<string, unknown>) => {
        const filtered = filterEmailLogs(emailLogs, where);
        const sorted = [...filtered].sort(
          (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
        );
        const s = (skip as number) ?? 0;
        const t = (take as number) ?? sorted.length;
        return sorted.slice(s, s + t);
      },
      count: async ({ where }: Record<string, unknown>) => {
        return filterEmailLogs(emailLogs, where).length;
      },
    },
    // Expose internals for assertions
    _payments: () => payments,
    _auditLogs: () => auditLogs,
    _emailLogs: () => emailLogs,
  };

  return mock as unknown as PrismaClient & {
    _payments: () => MockPayment[];
    _auditLogs: () => MockAuditLog[];
    _emailLogs: () => MockEmailLog[];
  };
}

// ---------------------------------------------------------------------------
// Test runner
// ---------------------------------------------------------------------------

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    console.log(`  PASS  ${name}`);
    passed++;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`  FAIL  ${name}\n         ${msg}`);
    failed++;
  }
}

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

// ---------------------------------------------------------------------------
// Resend mock — monkeypatches the shared client from lib/resend.ts so tests
// never make a real network call, and can control success/failure.
// ---------------------------------------------------------------------------

type ResendSendFn = typeof resend.emails.send;

function mockResendSend(impl: ResendSendFn): () => void {
  const original = resend.emails.send;
  resend.emails.send = impl;
  return () => {
    resend.emails.send = original;
  };
}

function resendAlwaysSucceeds(): () => void {
  return mockResendSend((async () => ({
    data: { id: "mock-email-id" },
    error: null,
    headers: null,
  })) as ResendSendFn);
}

function resendAlwaysFails(message = "Simulated Resend failure"): () => void {
  return mockResendSend((async () => ({
    data: null,
    error: { message, name: "application_error", statusCode: 500 },
    headers: null,
  })) as ResendSendFn);
}

/** Fails the first `failCount` calls, then succeeds. */
function resendFailsThenSucceeds(
  failCount: number,
  message = "Simulated Resend failure",
): () => void {
  let calls = 0;
  return mockResendSend((async () => {
    calls++;
    if (calls <= failCount) {
      return {
        data: null,
        error: { message, name: "application_error", statusCode: 500 },
        headers: null,
      };
    }
    return { data: { id: "mock-email-id" }, error: null, headers: null };
  }) as ResendSendFn);
}

/**
 * Makes `setTimeout` invoke its callback synchronously, so the background
 * retry chain inside sendEmail() (which uses the real `sleep()`/`setTimeout`,
 * not an injectable one — only `runRetryAttempts` takes that directly)
 * settles in microtasks instead of real 1s/4s/16s delays.
 */
function patchSetTimeoutToBeInstant(): () => void {
  const original = global.setTimeout;
  global.setTimeout = ((
    cb: (...args: unknown[]) => void,
    _ms?: number,
    ...args: unknown[]
  ) => {
    cb(...args);
    return 0 as unknown as ReturnType<typeof setTimeout>;
  }) as typeof global.setTimeout;
  return () => {
    global.setTimeout = original;
  };
}

async function flushMicrotasks(times = 30): Promise<void> {
  for (let i = 0; i < times; i++) {
    await Promise.resolve();
  }
}

// `translate.getTranslations` (lib/translate.ts) wraps next-intl/server's
// getTranslations, which only works inside a React Server Components
// bundler — this standalone tsx script isn't one. Stub it for this whole
// test file so sendReceiptEmail's charge-description step doesn't throw on
// an unrelated environment gap; a plain key echo is enough since no test
// asserts on the translated text itself.
translate.getTranslations = (async () => (key: string) =>
  key) as typeof translate.getTranslations;

// ---------------------------------------------------------------------------
// Helper to create a mock payment
// ---------------------------------------------------------------------------

function makePayment(
  overrides: Partial<MockPayment> & { id: string; condominiumId: string },
): MockPayment {
  return {
    id: overrides.id,
    condominiumId: overrides.condominiumId,
    chargeId: overrides.chargeId ?? "charge-1",
    unitId: overrides.unitId ?? "unit-1",
    amount: overrides.amount ?? { toFixed: () => "450.00" },
    method: overrides.method ?? "TRANSFER",
    receiptNumber: overrides.receiptNumber ?? "REC-2026-0001",
    receiptSentAt: overrides.receiptSentAt ?? null,
    paymentDate: overrides.paymentDate ?? new Date("2026-04-11"),
    registeredById: overrides.registeredById ?? "user-1",
    unit: overrides.unit ?? {
      id: "unit-1",
      identifier: "A01",
      condominiumId: overrides.condominiumId,
      condominium: {
        id: overrides.condominiumId,
        name: "Test Condominium",
        address: "Test Address",
        nif: "123456789",
      },
      currentOwner: {
        id: "owner-1",
        name: "Owner Name",
        email: "owner@example.com",
        nif: "987654321",
      },
    },
    charge: overrides.charge ?? {
      id: "charge-1",
      kind: "BUDGET",
      quotaId: "quota-1",
      quota: {
        id: "quota-1",
        description: "March 2026 Fee",
        type: "ORDINARY",
        parentQuotaId: null,
      },
      dueDate: new Date("2026-03-08"),
      parentCharge: null,
    },
    registeredBy: overrides.registeredBy ?? {
      id: "user-1",
      name: "Admin User",
      email: "admin@example.com",
    },
  };
}

/**
 * Minimal valid `ReceiptEmailData` for tests that only care about
 * `sendEmail()`'s generic plumbing (retries, EmailLog, onSettled) and don't
 * assert on the rendered RECEIPT template's content.
 */
function dummyReceiptData(
  overrides: Partial<ReceiptEmailData> = {},
): ReceiptEmailData {
  return {
    recipientName: "Owner Name",
    condominiumName: "Test Condo",
    amount: "€ 10,00",
    paymentMethod: "TRANSFER",
    paymentDate: "01/01/2026",
    receiptNumber: "REC-1",
    lineItems: [],
    portalUrl: "https://app.condogest.pt/pt/financial/payments",
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

async function runTests() {
  console.log("\nRunning email.service tests...\n");

  // ── Happy path: email sent successfully, receiptSentAt updated ────────────

  await test("sendReceiptEmail: happy path — email sent, receiptSentAt updated", async () => {
    const restore = resendAlwaysSucceeds();
    try {
      const prisma = buildPrismaMock();
      const payment = makePayment({
        id: "payment-1",
        condominiumId: "condo-1",
      });
      prisma._payments().push(payment);

      const result = await sendReceiptEmail(prisma, "payment-1", "pt");

      assert(result.success, `expected success, got error: ${result.error}`);

      const updatedPayment = prisma._payments()[0]!;
      assert(
        updatedPayment.receiptSentAt !== null,
        "receiptSentAt should be set after a successful send",
      );

      const emailLogs = prisma._emailLogs();
      assert(
        emailLogs.length === 1,
        `expected 1 EmailLog entry, got ${emailLogs.length}`,
      );
      assert(
        emailLogs[0]!.type === "RECEIPT" && emailLogs[0]!.status === "SENT",
        `expected RECEIPT/SENT EmailLog, got ${emailLogs[0]!.type}/${emailLogs[0]!.status}`,
      );

      const auditLogs = prisma._auditLogs();
      assert(
        auditLogs.some((l) => l.action === "RECEIPT_EMAILED"),
        "expected a RECEIPT_EMAILED audit log entry",
      );
    } finally {
      restore();
    }
  });

  // ── No owner email: skip sending, log warning ────────────────────────────

  await test("sendReceiptEmail: no owner email — skip send, log warning", async () => {
    const prisma = buildPrismaMock();
    const payment = makePayment({
      id: "payment-1",
      condominiumId: "condo-1",
      unit: {
        id: "unit-1",
        identifier: "A01",
        condominiumId: "condo-1",
        condominium: {
          id: "condo-1",
          name: "Test Condominium",
          address: "Test Address",
        },
        currentOwner: null, // No owner
      } as unknown as MockUnit,
    });
    prisma._payments().push(payment);

    const result = await sendReceiptEmail(prisma, "payment-1", "pt");

    assert(!result.success, "should return success: false when no owner email");
    assert(
      result.error?.includes("No email found") ?? false,
      `error should mention missing email, got: ${result.error}`,
    );

    const auditLogs = prisma._auditLogs();
    assert(
      auditLogs.length === 1,
      `expected 1 audit log, got ${auditLogs.length}`,
    );
    assert(
      auditLogs[0]!.action === "RECEIPT_EMAIL_FAILED",
      `expected RECEIPT_EMAIL_FAILED, got ${auditLogs[0]!.action}`,
    );
    assert(
      Boolean(
        auditLogs[0]!.details &&
        typeof auditLogs[0]!.details === "object" &&
        (auditLogs[0]!.details as Record<string, unknown>)["reason"] ===
          "No email found for unit owner",
      ),
      "audit log should include reason",
    );
  });

  // ── Payment not found ────────────────────────────────────────────────────

  await test("sendReceiptEmail: payment not found — return error", async () => {
    const prisma = buildPrismaMock();

    const result = await sendReceiptEmail(
      prisma,
      "nonexistent-payment-id",
      "pt",
    );

    assert(
      !result.success,
      "should return success: false when payment not found",
    );
    assert(
      result.error?.includes("not found") ?? false,
      `error should mention payment not found, got: ${result.error}`,
    );
  });

  // ── Resend function uses same logic as send ──────────────────────────────

  await test("resendReceiptEmail: delegates to sendReceiptEmail", async () => {
    const restore = resendAlwaysSucceeds();
    try {
      const prisma = buildPrismaMock();
      const originalSentAt = new Date("2026-04-10");
      const payment = makePayment({
        id: "payment-1",
        condominiumId: "condo-1",
        receiptSentAt: originalSentAt, // Already sent once
      });
      prisma._payments().push(payment);

      const result = await resendReceiptEmail(prisma, "payment-1", "pt");

      assert(result.success, `expected success, got error: ${result.error}`);
      const updatedPayment = prisma._payments()[0]!;
      assert(
        updatedPayment.receiptSentAt !== null &&
          updatedPayment.receiptSentAt.getTime() !== originalSentAt.getTime(),
        "receiptSentAt should be refreshed on resend",
      );
    } finally {
      restore();
    }
  });

  // ── Bilingual support ────────────────────────────────────────────────────

  await test("sendReceiptEmail: accepts locale parameter (pt/en)", async () => {
    const restore = resendAlwaysSucceeds();
    try {
      const prisma = buildPrismaMock();
      const payment = makePayment({
        id: "payment-1",
        condominiumId: "condo-1",
      });
      prisma._payments().push(payment);

      // Should accept both locales
      const resultPt = await sendReceiptEmail(prisma, "payment-1", "pt");
      const resultEn = await sendReceiptEmail(prisma, "payment-1", "en");

      assert(
        resultPt.success,
        `should succeed with pt locale: ${resultPt.error}`,
      );
      assert(
        resultEn.success,
        `should succeed with en locale: ${resultEn.error}`,
      );
    } finally {
      restore();
    }
  });

  await test("sendReceiptEmail: non-blocking — returns on the first attempt's outcome, not the full retry chain", async () => {
    // sendReceiptEmail must return as fast as a single Resend call, even on
    // failure — the payment Server Action's latency must not depend on the
    // 1s/4s/16s retry backoff (that's the whole point of "non-blocking").
    const restoreResend = resendFailsThenSucceeds(1);
    const restoreTimers = patchSetTimeoutToBeInstant();
    try {
      const prisma = buildPrismaMock();
      const payment = makePayment({
        id: "payment-1",
        condominiumId: "condo-1",
      });
      prisma._payments().push(payment);

      const result = await sendReceiptEmail(prisma, "payment-1", "pt");

      // The first attempt fails in this scenario — sendReceiptEmail must
      // reflect that immediately, not wait for the retry that eventually
      // succeeds.
      assert(
        !result.success,
        "should reflect the first attempt's failure immediately, not the eventual retry success",
      );

      const updatedPayment = prisma._payments()[0]!;
      assert(
        updatedPayment.receiptSentAt === null,
        "receiptSentAt should not be set yet — the retry hasn't run at this point",
      );

      const auditLogsSoFar = prisma._auditLogs();
      assert(
        auditLogsSoFar.length === 1 &&
          auditLogsSoFar[0]!.action === "RECEIPT_EMAIL_FAILED",
        `expected a single RECEIPT_EMAIL_FAILED audit entry immediately, got ${JSON.stringify(auditLogsSoFar.map((l) => l.action))}`,
      );
    } finally {
      restoreTimers();
      restoreResend();
    }
  });

  await test("sendReceiptEmail: a background retry that later succeeds catches the audit trail up", async () => {
    // Regression test for the inconsistency the AI reviewer caught: a
    // background retry succeeding after the first attempt failed must not
    // leave AuditLog/receiptSentAt permanently disagreeing with EmailLog.
    // sendEmail()'s onSettled hook is how sendReceiptEmail catches this up
    // without blocking the original call on the retry chain.
    const restoreResend = resendFailsThenSucceeds(1);
    const restoreTimers = patchSetTimeoutToBeInstant();
    try {
      const prisma = buildPrismaMock();
      const payment = makePayment({
        id: "payment-1",
        condominiumId: "condo-1",
      });
      prisma._payments().push(payment);

      const result = await sendReceiptEmail(prisma, "payment-1", "pt");
      assert(!result.success, "first attempt should fail in this scenario");

      // Let the backgrounded retry (now instant, thanks to
      // patchSetTimeoutToBeInstant) settle and onSettled's catch-up run.
      await flushMicrotasks();

      const updatedPayment = prisma._payments()[0]!;
      assert(
        updatedPayment.receiptSentAt !== null,
        "receiptSentAt should be set once the background retry succeeds",
      );

      const emailLogs = prisma._emailLogs();
      assert(
        emailLogs[0]!.status === "SENT",
        `expected EmailLog SENT, got ${emailLogs[0]!.status}`,
      );

      const auditLogs = prisma._auditLogs();
      assert(
        auditLogs.length === 2,
        `expected the original RECEIPT_EMAIL_FAILED plus a follow-up RECEIPT_EMAILED, got ${auditLogs.length} entries`,
      );
      assert(
        auditLogs[0]!.action === "RECEIPT_EMAIL_FAILED" &&
          auditLogs[1]!.action === "RECEIPT_EMAILED",
        `expected [RECEIPT_EMAIL_FAILED, RECEIPT_EMAILED], got ${JSON.stringify(auditLogs.map((l) => l.action))}`,
      );
    } finally {
      restoreTimers();
      restoreResend();
    }
  });

  await test("sendReceiptEmail: a background retry that still fails does NOT write a redundant audit entry", async () => {
    const restoreResend = resendAlwaysFails("still down");
    const restoreTimers = patchSetTimeoutToBeInstant();
    try {
      const prisma = buildPrismaMock();
      const payment = makePayment({
        id: "payment-1",
        condominiumId: "condo-1",
      });
      prisma._payments().push(payment);

      const result = await sendReceiptEmail(prisma, "payment-1", "pt");
      assert(!result.success, "first attempt should fail");

      await flushMicrotasks();

      const updatedPayment = prisma._payments()[0]!;
      assert(
        updatedPayment.receiptSentAt === null,
        "receiptSentAt should stay null — no retry ever succeeded",
      );

      const auditLogs = prisma._auditLogs();
      assert(
        auditLogs.length === 1,
        `expected only the original RECEIPT_EMAIL_FAILED entry (no flip happened), got ${auditLogs.length}`,
      );
    } finally {
      restoreTimers();
      restoreResend();
    }
  });

  // ---------------------------------------------------------------------
  // runRetryAttempts — exponential backoff logic
  // ---------------------------------------------------------------------

  await test("runRetryAttempts: succeeds on first attempt — no delay", async () => {
    const delays: number[] = [];
    const result = await runRetryAttempts(async () => ({ success: true }), {
      sleepFn: async (ms) => {
        delays.push(ms);
      },
    });

    assert(result.success, "should succeed");
    assert(result.attempts === 1, `expected 1 attempt, got ${result.attempts}`);
    assert(
      delays.length === 0,
      "should not sleep when the first attempt succeeds",
    );
  });

  await test("runRetryAttempts: retries with 1s/4s/16s backoff, then succeeds", async () => {
    const delays: number[] = [];
    let calls = 0;
    const result = await runRetryAttempts(
      async () => {
        calls++;
        return calls < 3
          ? { success: false, error: "boom" }
          : { success: true };
      },
      {
        sleepFn: async (ms) => {
          delays.push(ms);
        },
      },
    );

    assert(result.success, "should eventually succeed");
    assert(
      result.attempts === 3,
      `expected 3 attempts, got ${result.attempts}`,
    );
    assert(
      JSON.stringify(delays) === JSON.stringify([1000, 4000]),
      `expected delays [1000, 4000], got ${JSON.stringify(delays)}`,
    );
  });

  await test("runRetryAttempts: exhausts all 4 attempts, reports last error", async () => {
    const delays: number[] = [];
    let calls = 0;
    const result = await runRetryAttempts(
      async () => {
        calls++;
        return { success: false, error: `attempt-${calls}-failed` };
      },
      {
        sleepFn: async (ms) => {
          delays.push(ms);
        },
      },
    );

    assert(!result.success, "should fail after exhausting retries");
    assert(
      result.attempts === 4,
      `expected 4 attempts, got ${result.attempts}`,
    );
    assert(calls === 4, `expected 4 attemptFn calls, got ${calls}`);
    assert(
      JSON.stringify(delays) === JSON.stringify(RETRY_DELAYS_MS),
      `expected delays ${JSON.stringify(RETRY_DELAYS_MS)}, got ${JSON.stringify(delays)}`,
    );
    assert(
      result.error === "attempt-4-failed",
      `expected last error, got: ${result.error}`,
    );
  });

  // ---------------------------------------------------------------------
  // sendEmail — generic template-driven send + EmailLog
  // ---------------------------------------------------------------------

  await test("sendEmail: template not implemented — logs FAILED EmailLog", async () => {
    const prisma = buildPrismaMock();

    const result = await sendEmail(prisma, {
      to: "owner@example.com",
      template: "ANNOUNCEMENT",
      locale: "pt",
      condominiumId: "condo-1",
      data: dummyReceiptData({ receiptNumber: "x" }),
    });

    assert(
      !result.success,
      "should fail — ANNOUNCEMENT template isn't implemented yet",
    );
    const emailLogs = prisma._emailLogs();
    assert(
      emailLogs.length === 1,
      `expected 1 EmailLog entry, got ${emailLogs.length}`,
    );
    assert(
      emailLogs[0]!.status === "FAILED",
      `expected FAILED, got ${emailLogs[0]!.status}`,
    );
    assert(
      emailLogs[0]!.subject === "(template not implemented: ANNOUNCEMENT)",
      `expected a readable placeholder subject, got: ${emailLogs[0]!.subject}`,
    );
  });

  await test("sendEmail: first attempt fails, background retry succeeds — EmailLog eventually SENT", async () => {
    const restoreResend = resendFailsThenSucceeds(1);
    const restoreTimers = patchSetTimeoutToBeInstant();
    try {
      const prisma = buildPrismaMock();
      const result = await sendEmail(prisma, {
        to: "owner@example.com",
        template: "RECEIPT",
        locale: "pt",
        condominiumId: "condo-1",
        data: dummyReceiptData({ receiptNumber: "REC-1" }),
      });

      assert(!result.success, "first attempt should fail");

      // The first attempt's outcome must be persisted immediately — not
      // left at PENDING until the whole (possibly frozen/killed) background
      // chain settles.
      const afterFirstAttempt = prisma._emailLogs();
      assert(
        afterFirstAttempt[0]!.status === "FAILED",
        `expected FAILED immediately after the first attempt, got ${afterFirstAttempt[0]!.status}`,
      );

      await flushMicrotasks();

      const emailLogs = prisma._emailLogs();
      assert(
        emailLogs.length === 1,
        `expected 1 EmailLog entry, got ${emailLogs.length}`,
      );
      assert(
        emailLogs[0]!.status === "SENT",
        `expected eventual SENT after background retry, got ${emailLogs[0]!.status}`,
      );
    } finally {
      restoreTimers();
      restoreResend();
    }
  });

  await test("sendEmail: all retries fail — EmailLog eventually FAILED", async () => {
    const restoreResend = resendAlwaysFails("persistent outage");
    const restoreTimers = patchSetTimeoutToBeInstant();
    try {
      const prisma = buildPrismaMock();
      const result = await sendEmail(prisma, {
        to: "owner@example.com",
        template: "RECEIPT",
        locale: "pt",
        condominiumId: "condo-1",
        data: dummyReceiptData({ receiptNumber: "REC-2" }),
      });

      assert(!result.success, "first attempt should fail");
      assert(
        result.error === "persistent outage",
        `expected first-attempt error, got: ${result.error}`,
      );

      await flushMicrotasks();

      const emailLogs = prisma._emailLogs();
      assert(
        emailLogs[0]!.status === "FAILED",
        `expected eventual FAILED after exhausting retries, got ${emailLogs[0]!.status}`,
      );
      assert(
        emailLogs[0]!.error === "persistent outage",
        `expected final error persisted, got: ${emailLogs[0]!.error}`,
      );
    } finally {
      restoreTimers();
      restoreResend();
    }
  });

  // ---------------------------------------------------------------------
  // sendEmail — onSettled hook
  // ---------------------------------------------------------------------

  await test("sendEmail: onSettled fires once the chain settles, even with no retry (attempts: 1)", async () => {
    // onSettled is a `.then()` continuation on the same backgrounded chain
    // used for retries — it's always asynchronous relative to sendEmail()'s
    // own return (which only awaits the first attempt directly), even when
    // no retry was actually needed. Callers must not assume it has already
    // fired by the time `await sendEmail(...)` resolves.
    const restore = resendAlwaysSucceeds();
    try {
      const prisma = buildPrismaMock();
      const settledCalls: unknown[] = [];

      const result = await sendEmail(
        prisma,
        {
          to: "owner@example.com",
          template: "RECEIPT",
          locale: "pt",
          condominiumId: "condo-1",
          data: dummyReceiptData({ receiptNumber: "REC-5" }),
        },
        {
          onSettled: (settled) => {
            settledCalls.push(settled);
          },
        },
      );

      assert(result.success, "first attempt should succeed");

      await flushMicrotasks();

      assert(
        settledCalls.length === 1,
        `expected onSettled to fire exactly once, got ${settledCalls.length}`,
      );
      const settled = settledCalls[0] as {
        status: string;
        attempts: number;
        emailLogId: string;
      };
      assert(
        settled.status === "SENT" && settled.attempts === 1,
        `expected {status: SENT, attempts: 1}, got ${JSON.stringify(settled)}`,
      );
      assert(
        settled.emailLogId === result.emailLogId,
        "onSettled's emailLogId should match the one sendEmail returned",
      );
    } finally {
      restore();
    }
  });

  await test("sendEmail: onSettled fires once the background retry settles (attempts > 1)", async () => {
    const restoreResend = resendFailsThenSucceeds(2);
    const restoreTimers = patchSetTimeoutToBeInstant();
    try {
      const prisma = buildPrismaMock();
      const settledCalls: unknown[] = [];

      const result = await sendEmail(
        prisma,
        {
          to: "owner@example.com",
          template: "RECEIPT",
          locale: "pt",
          condominiumId: "condo-1",
          data: dummyReceiptData({ receiptNumber: "REC-6" }),
        },
        {
          onSettled: (settled) => {
            settledCalls.push(settled);
          },
        },
      );

      assert(!result.success, "first attempt should fail in this scenario");
      assert(
        settledCalls.length < 1,
        "onSettled should not have fired yet — the retry hasn't run",
      );

      await flushMicrotasks();

      assert(
        settledCalls.length === 1,
        `expected onSettled to fire exactly once after the retries resolve, got ${settledCalls.length}`,
      );
      const settled = settledCalls[0] as { status: string; attempts: number };
      assert(
        settled.status === "SENT" && settled.attempts === 3,
        `expected {status: SENT, attempts: 3}, got ${JSON.stringify(settled)}`,
      );
    } finally {
      restoreTimers();
      restoreResend();
    }
  });

  await test("sendEmail: onSettled fires for a render failure too (attempts: 0)", async () => {
    const prisma = buildPrismaMock();
    const settledCalls: unknown[] = [];

    await sendEmail(
      prisma,
      {
        to: "owner@example.com",
        template: "ANNOUNCEMENT",
        locale: "pt",
        condominiumId: "condo-1",
        data: dummyReceiptData({ receiptNumber: "x" }),
      },
      {
        onSettled: (settled) => {
          settledCalls.push(settled);
        },
      },
    );

    await flushMicrotasks();

    assert(
      settledCalls.length === 1,
      `expected onSettled to fire once for a render failure, got ${settledCalls.length}`,
    );
    const settled = settledCalls[0] as { status: string; attempts: number };
    assert(
      settled.status === "FAILED" && settled.attempts === 0,
      `expected {status: FAILED, attempts: 0}, got ${JSON.stringify(settled)}`,
    );
  });

  await test("sendEmail: render-failure branch does not block its own return on onSettled (blocker fix)", async () => {
    // Regression test for the onSettled-contract blocker: the render-failure
    // branch used to `await options.onSettled?.(...)` inline, which fully
    // runs (and completes) onSettled's own promise BEFORE sendEmail()
    // returns — guaranteed ordering, not "asynchronous relative to this
    // function's own return" like every other path. Prove the fix by giving
    // onSettled a promise that only resolves once *we* release it after
    // observing sendEmail() has already returned: if sendEmail() still
    // awaited onSettled directly, this would deadlock and the race below
    // would resolve via the timeout branch, not the sendEmail branch.
    const prisma = buildPrismaMock();
    let releaseOnSettled!: () => void;
    const onSettledGate = new Promise<void>((resolve) => {
      releaseOnSettled = resolve;
    });
    let onSettledCalled = false;

    const resultPromise = sendEmail(
      prisma,
      {
        to: "owner@example.com",
        template: "ANNOUNCEMENT",
        locale: "pt",
        condominiumId: "condo-1",
        data: dummyReceiptData({ receiptNumber: "x" }),
      },
      {
        onSettled: async () => {
          onSettledCalled = true;
          await onSettledGate;
        },
      },
    );

    const outcome = await Promise.race([
      resultPromise.then((r) => ({ returned: true as const, r })),
      flushMicrotasks(10).then(() => ({ returned: false as const })),
    ]);

    assert(
      outcome.returned,
      "sendEmail() must resolve on its own without waiting for onSettled to finish " +
        "(it would deadlock forever here since onSettledGate is never released before the race)",
    );
    assert(
      outcome.returned && !outcome.r.success,
      "should still report the render failure",
    );

    // Release the gate so onSettled's own background promise chain doesn't
    // leak a dangling unresolved promise past this test.
    releaseOnSettled();
    await flushMicrotasks();
    assert(onSettledCalled, "onSettled should still have been invoked");
  });

  // ---------------------------------------------------------------------
  // getEmailLog — paginated, filterable query
  // ---------------------------------------------------------------------

  let seedIdCounter = 0;
  function seedEmailLogs(
    prisma: ReturnType<typeof buildPrismaMock>,
    count: number,
    overrides: Partial<MockEmailLog> = {},
  ): void {
    for (let i = 0; i < count; i++) {
      prisma._emailLogs().push({
        id: `seed-${++seedIdCounter}`,
        type: "REMINDER",
        recipientEmail: `owner-${i}@example.com`,
        recipientId: null,
        subject: `Subject ${i}`,
        status: "SENT",
        sentAt: new Date(),
        error: null,
        condominiumId: "condo-1",
        createdAt: new Date(2026, 0, i + 1),
        locale: "pt",
        payload: null,
        ...overrides,
      });
    }
  }

  await test("getEmailLog: paginates results ordered by createdAt desc", async () => {
    const prisma = buildPrismaMock();
    seedEmailLogs(prisma, 5, { condominiumId: "condo-1" });

    const page1 = await getEmailLog(prisma, "condo-1", {
      page: 1,
      pageSize: 2,
    });
    assert(page1.total === 5, `expected total 5, got ${page1.total}`);
    assert(page1.totalPages === 3, `expected 3 pages, got ${page1.totalPages}`);
    assert(
      page1.logs.length === 2,
      `expected 2 logs, got ${page1.logs.length}`,
    );
    assert(
      (page1.logs[0] as unknown as MockEmailLog).recipientEmail ===
        "owner-4@example.com",
      "most recently created log (createdAt = Jan 5th, i=4) should come first",
    );

    const page3 = await getEmailLog(prisma, "condo-1", {
      page: 3,
      pageSize: 2,
    });
    assert(
      page3.logs.length === 1,
      `expected 1 log on the last page, got ${page3.logs.length}`,
    );
  });

  await test("getEmailLog: filters by status and scopes to condominiumId", async () => {
    const prisma = buildPrismaMock();
    seedEmailLogs(prisma, 3, { condominiumId: "condo-1", status: "SENT" });
    seedEmailLogs(prisma, 2, {
      condominiumId: "condo-1",
      status: "FAILED",
    });
    // Different condominium — must never show up regardless of filters.
    prisma._emailLogs().push({
      id: "seed-condo-2-0",
      type: "REMINDER",
      recipientEmail: "other@example.com",
      recipientId: null,
      subject: "Other condo",
      status: "FAILED",
      sentAt: null,
      error: "x",
      condominiumId: "condo-2",
      createdAt: new Date(),
      locale: "pt",
      payload: null,
    });

    const failedOnly = await getEmailLog(prisma, "condo-1", {
      status: "FAILED",
    });
    assert(
      failedOnly.total === 2,
      `expected 2 FAILED logs for condo-1, got ${failedOnly.total}`,
    );
    assert(
      failedOnly.logs.every(
        (l) => (l as unknown as MockEmailLog).condominiumId === "condo-1",
      ),
      "should only return logs for the requested condominium",
    );
  });

  // ---------------------------------------------------------------------
  // resendEmail — retry a previously failed email from the log
  // ---------------------------------------------------------------------

  await test("resendEmail: not found — returns error", async () => {
    const prisma = buildPrismaMock();
    const result = await resendEmail(prisma, "missing-id");
    assert(!result.success, "should fail for a missing EmailLog");
  });

  await test("resendEmail: RECEIPT type — rejects, points to resendReceiptEmail", async () => {
    const prisma = buildPrismaMock();
    prisma._emailLogs().push({
      id: "log-receipt-1",
      type: "RECEIPT",
      recipientEmail: "owner@example.com",
      recipientId: null,
      subject: "Recibo",
      status: "FAILED",
      sentAt: null,
      error: "boom",
      condominiumId: "condo-1",
      createdAt: new Date(),
      locale: "pt",
      payload: { amount: "10.00" },
    });

    const result = await resendEmail(prisma, "log-receipt-1");
    assert(
      !result.success,
      "RECEIPT resend via resendEmail should be rejected",
    );
    assert(
      result.error?.includes("resendReceiptEmail") ?? false,
      `expected a pointer to resendReceiptEmail, got: ${result.error}`,
    );
  });

  await test("resendEmail: non-FAILED log — rejects (nothing to resend)", async () => {
    const prisma = buildPrismaMock();
    prisma._emailLogs().push({
      id: "log-already-sent",
      type: "REMINDER",
      recipientEmail: "owner@example.com",
      recipientId: null,
      subject: "Reminder",
      status: "SENT",
      sentAt: new Date(),
      error: null,
      condominiumId: "condo-1",
      createdAt: new Date(),
      locale: "pt",
      payload: { foo: "bar" },
    });

    const result = await resendEmail(prisma, "log-already-sent");
    assert(!result.success, "should refuse to resend a SENT log");
    assert(
      result.error?.includes("not FAILED") ?? false,
      `expected a reason mentioning the status, got: ${result.error}`,
    );
  });

  await test("resendEmail: missing payload/locale — returns error", async () => {
    const prisma = buildPrismaMock();
    prisma._emailLogs().push({
      id: "log-no-payload",
      type: "REMINDER",
      recipientEmail: "owner@example.com",
      recipientId: null,
      subject: "Reminder",
      status: "FAILED",
      sentAt: null,
      error: "boom",
      condominiumId: "condo-1",
      createdAt: new Date(),
      locale: null,
      payload: null,
    });

    const result = await resendEmail(prisma, "log-no-payload");
    assert(!result.success, "should fail without stored payload/locale");
  });

  await test("resendEmail: malformed payload (array, not an object) — returns a distinct error", async () => {
    const prisma = buildPrismaMock();
    prisma._emailLogs().push({
      id: "log-bad-payload",
      type: "REMINDER",
      recipientEmail: "owner@example.com",
      recipientId: null,
      subject: "Reminder",
      status: "FAILED",
      sentAt: null,
      error: "boom",
      condominiumId: "condo-1",
      createdAt: new Date(),
      locale: "pt",
      payload: ["not", "an", "object"],
    });

    const result = await resendEmail(prisma, "log-bad-payload");
    assert(!result.success, "should fail on a malformed payload");
    assert(
      result.error?.includes("not a valid template data object") ?? false,
      `expected a distinct malformed-payload error, got: ${result.error}`,
    );
  });

  await test("resendEmail: returns the new EmailLog id, original row untouched", async () => {
    // This seeded row's failure reason ("boom") is an arbitrary, unrelated
    // prior failure — NOT one tagged with TEMPLATE_NOT_IMPLEMENTED_ERROR_MARKER
    // — so the new render-failure guard below doesn't apply to it. ANNOUNCEMENT
    // still has no implemented template (see renderTemplate's default case
    // — that's #56's explicit scope, not a bug here), so the resend attempt
    // itself fails too, but resendEmail should still create a new log row
    // for that attempt and return its id, leaving the original untouched.
    // (The unbounded-duplicate-rows scenario this guards against is covered
    // by the next test, where the *original* row already carries the
    // marker.)
    const prisma = buildPrismaMock();
    prisma._emailLogs().push({
      id: "log-original-failed",
      type: "ANNOUNCEMENT",
      recipientEmail: "owner@example.com",
      recipientId: null,
      subject: "Announcement",
      status: "FAILED",
      sentAt: null,
      error: "boom",
      condominiumId: "condo-1",
      createdAt: new Date(),
      locale: "pt",
      payload: { foo: "bar" },
    });

    const result = await resendEmail(prisma, "log-original-failed");

    assert(!result.success, "ANNOUNCEMENT has no template yet, so this fails");
    assert(
      typeof result.emailLogId === "string" &&
        result.emailLogId !== "log-original-failed",
      "resendEmail should still return the id of the new EmailLog row it created for this attempt",
    );

    const logs = prisma._emailLogs();
    assert(logs.length === 2, `expected 2 EmailLog rows, got ${logs.length}`);
    const original = logs.find((l) => l.id === "log-original-failed")!;
    assert(
      original.status === "FAILED" && original.error === "boom",
      "the original row should be left as-is, not mutated in place",
    );
  });

  await test("resendEmail: rejects a template-not-implemented FAILED log instead of duplicating it (blocker fix)", async () => {
    // Blocker fix: before, resendEmail had no way to tell "this FAILED log
    // is from a template that isn't implemented yet" apart from any other
    // FAILED log, so calling it on one would retry, fail identically, and
    // create a brand new FAILED row — forever, with no cap. Seed the
    // *original* row the same way sendEmail()'s render-failure branch
    // actually produces one (tagged with the marker), via a real sendEmail()
    // call rather than hand-rolling the row, so this test tracks the real
    // production code path.
    const prisma = buildPrismaMock();
    const original = await sendEmail(prisma, {
      to: "owner@example.com",
      template: "ANNOUNCEMENT",
      locale: "pt",
      condominiumId: "condo-1",
      data: dummyReceiptData({ receiptNumber: "x" }),
    });
    assert(!original.success, "ANNOUNCEMENT has no template yet");

    const originalLog = prisma
      ._emailLogs()
      .find((l) => l.id === original.emailLogId)!;
    assert(
      originalLog.error?.startsWith(TEMPLATE_NOT_IMPLEMENTED_ERROR_MARKER) ??
        false,
      `expected the render-failure branch to tag the error, got: ${originalLog.error}`,
    );

    const result = await resendEmail(prisma, original.emailLogId);

    assert(
      !result.success,
      "resendEmail should reject a template-not-implemented FAILED log",
    );
    assert(
      result.emailLogId === undefined,
      "no new EmailLog row should have been created for the rejected attempt",
    );
    assert(
      result.error?.includes("not implemented") ?? false,
      `expected a clear reason in the error, got: ${result.error}`,
    );

    const logs = prisma._emailLogs();
    assert(
      logs.length === 1,
      `expected the original FAILED row to be the only one — no duplicate created, got ${logs.length}`,
    );
  });

  // ---------------------------------------------------------------------
  // warnIfApproachingDailyLimit — only counts SENT, account-wide
  // ---------------------------------------------------------------------

  await test("sendEmail: daily-limit warning ignores FAILED logs", async () => {
    const restore = resendAlwaysSucceeds();
    const originalWarn = console.warn;
    const warnings: string[] = [];
    console.warn = (...args: unknown[]) => {
      warnings.push(args.map(String).join(" "));
    };
    try {
      const prisma = buildPrismaMock();
      seedEmailLogs(prisma, 95, {
        condominiumId: "condo-1",
        status: "FAILED",
        createdAt: new Date(),
      });

      await sendEmail(prisma, {
        to: "owner@example.com",
        template: "RECEIPT",
        locale: "pt",
        condominiumId: "condo-1",
        data: dummyReceiptData({ receiptNumber: "REC-3" }),
      });

      assert(
        warnings.length === 0,
        "95 FAILED logs should not trigger the daily-limit warning",
      );
    } finally {
      console.warn = originalWarn;
      restore();
    }
  });

  await test("sendEmail: daily-limit warning fires once SENT logs cross the threshold", async () => {
    const restore = resendAlwaysSucceeds();
    const originalWarn = console.warn;
    const warnings: string[] = [];
    console.warn = (...args: unknown[]) => {
      warnings.push(args.map(String).join(" "));
    };
    try {
      const prisma = buildPrismaMock();
      seedEmailLogs(prisma, 95, {
        condominiumId: "condo-1",
        status: "SENT",
        createdAt: new Date(),
      });

      await sendEmail(prisma, {
        to: "owner@example.com",
        template: "RECEIPT",
        locale: "pt",
        condominiumId: "condo-1",
        data: dummyReceiptData({ receiptNumber: "REC-4" }),
      });

      assert(
        warnings.length === 1,
        `expected the daily-limit warning to fire, got ${warnings.length} warnings`,
      );
    } finally {
      console.warn = originalWarn;
      restore();
    }
  });

  // ── REMINDER / MONTHLY_SUMMARY dispatch (#64) ───────────────────────────
  // Covers renderTemplate's REMINDER/MONTHLY_SUMMARY cases through the real
  // sendEmail() dispatch — not just rendering the React component directly
  // (PaymentReminder.test.tsx does that), so a wiring mistake in
  // renderTemplate's switch (wrong case, wrong subject, wrong cast) would
  // actually fail here.

  await test("sendEmail: REMINDER dispatches through renderTemplate and sends", async () => {
    const restore = resendAlwaysSucceeds();
    try {
      const prisma = buildPrismaMock();
      const data: ReminderEmailData = {
        recipientName: "João Silva",
        condominiumName: "Edifício Central",
        condominiumAddress: "Rua das Flores, 12",
        overdueCharges: [
          {
            label: "Quota Ordinária — Março 2026",
            amount: "€ 450,00",
            daysOverdue: 12,
            penaltyEnabled: true,
          },
        ],
        totalOverdue: "€ 450,00",
        portalUrl: "https://app.condogest.pt/financial/payments",
      };

      const result = await sendEmail(prisma, {
        to: "joao@example.com",
        template: "REMINDER",
        locale: "pt",
        condominiumId: "condo-1",
        data,
      });

      assert(result.success, `expected success, got error: ${result.error}`);
      const logs = prisma._emailLogs();
      assert(logs.length === 1, `expected 1 EmailLog, got ${logs.length}`);
      assert(
        logs[0]!.type === "REMINDER",
        `expected type REMINDER, got ${logs[0]!.type}`,
      );
      assert(
        logs[0]!.status === "SENT",
        `expected SENT, got ${logs[0]!.status}`,
      );
    } finally {
      restore();
    }
  });

  await test("sendEmail: MONTHLY_SUMMARY dispatches through renderTemplate and sends", async () => {
    const restore = resendAlwaysSucceeds();
    try {
      const prisma = buildPrismaMock();
      const data: MonthlySummaryEmailData = {
        condominiumName: "Edifício Central",
        condominiumAddress: "Rua das Flores, 12",
        month: "Março",
        year: 2026,
        revenue: "€ 9.200,00",
        expenses: "€ 3.400,00",
        balance: "€ 5.800,00",
        collectionRate: 72,
        paidCount: 26,
        totalCount: 36,
        pendingCount: 5,
        pendingAmount: "€ 2.100,00",
        overdueCount: 5,
        overdueAmount: "€ 1.500,00",
        openTickets: 4,
        resolvedTickets: 2,
        reserveFund: "€ 8.450,00",
        reserveFundHealthy: true,
        dashboardUrl: "https://app.condogest.pt/admin/financial/reports",
      };

      const result = await sendEmail(prisma, {
        to: "admin@example.com",
        template: "MONTHLY_SUMMARY",
        locale: "pt",
        condominiumId: "condo-1",
        data,
      });

      assert(result.success, `expected success, got error: ${result.error}`);
      const logs = prisma._emailLogs();
      assert(logs.length === 1, `expected 1 EmailLog, got ${logs.length}`);
      assert(
        logs[0]!.type === "MONTHLY_SUMMARY",
        `expected type MONTHLY_SUMMARY, got ${logs[0]!.type}`,
      );
      assert(
        logs[0]!.status === "SENT",
        `expected SENT, got ${logs[0]!.status}`,
      );
    } finally {
      restore();
    }
  });

  // ── Welcome email: sent successfully with magic link ─────────────────────────

  await test("sendEmail: WELCOME email sent successfully", async () => {
    const restore = resendAlwaysSucceeds();
    try {
      const prisma = buildPrismaMock();

      const result = await sendEmail(prisma, {
        to: "newowner@example.com",
        template: "WELCOME",
        locale: "pt",
        condominiumId: "condo-1",
        recipientId: "user-1",
        data: {
          recipientName: "João Silva",
          unitIdentifier: "A01",
          condominiumName: "Edifício Central",
          condominiumAddress: "Rua das Flores, 12, Lisboa",
          magicLinkUrl:
            "https://app.condogest.pt/api/auth/callback/email?token=abc123&email=newowner@example.com",
          expiresIn: 24,
        },
      });

      assert(result.success, `expected success, got error: ${result.error}`);

      const logs = prisma._emailLogs();
      assert(logs.length === 1, `expected 1 email log, got ${logs.length}`);

      const log = logs[0]!;
      assert(log.type === "WELCOME", `expected type WELCOME, got ${log.type}`);
      assert(
        log.subject.includes("CondoGest"),
        `expected subject to include 'CondoGest', got: ${log.subject}`,
      );
      assert(log.status === "SENT", `expected status SENT, got ${log.status}`);
      assert(
        log.recipientEmail === "newowner@example.com",
        `expected recipient email newowner@example.com, got ${log.recipientEmail}`,
      );
    } finally {
      restore();
    }
  });

  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed > 0 ? 1 : 0);
}

runTests();
