/**
 * Integration tests for GET /api/cron/daily-financial-sweep's PenaltyApplied
 * email trigger (issue #326).
 *
 * The route uses the global `prisma` singleton from `@/lib/prisma` (not an
 * injected client), so these tests monkeypatch that singleton's delegate
 * methods directly — the same monkeypatch technique the codebase already
 * uses for `lib/resend.ts`'s shared client (see
 * services/__tests__/email.service.test.ts) — and call the route's real
 * `GET()` handler, rather than re-implementing its logic as a mirrored
 * pure function (see team profile's "Tests must exercise the real code").
 *
 * Penalty math / OVERDUE-sweep / idempotency / grace-period formulas already
 * have dedicated pure-logic coverage in daily-financial-sweep.test.ts — this
 * file only covers the new PenaltyApplied email trigger and its non-blocking
 * requirement.
 *
 * Run with: `npx tsx app/api/cron/daily-financial-sweep/__tests__/route.test.ts`
 */

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { resend } from "@/lib/resend";
import { translate } from "@/lib/translate";
import { GET } from "../route";

process.env.CRON_SECRET = "test-secret";

// `translate.getTranslations` (lib/translate.ts) wraps next-intl/server's
// getTranslations, which only works inside a React Server Components
// bundler — this standalone tsx script isn't one. Stub it for this whole
// test file so the PenaltyApplied trigger's charge-description step doesn't
// throw on an unrelated environment gap (same technique as
// services/__tests__/email.service.test.ts); every charge here has a quota,
// so describeCharge never actually needs a translated string.
translate.getTranslations = (async () => (key: string) =>
  key) as typeof translate.getTranslations;

// ---------------------------------------------------------------------------
// Mock types
// ---------------------------------------------------------------------------

type MockOwner = {
  id: string;
  name: string;
  email: string | null;
  locale: string;
};

type MockCondo = {
  id: string;
  name: string;
  address: string;
  penaltyGracePeriodDays: number;
  penaltyType: string | null;
  penaltyValue: Prisma.Decimal;
};

type MockCharge = {
  id: string;
  condominiumId: string;
  kind: string;
  status: string;
  amount: Prisma.Decimal;
  paidAmount: Prisma.Decimal;
  dueDate: Date;
  unitId: string;
  parentChargeId: string | null;
  quota: { penaltyEnabled: boolean; description: string } | null;
  currentOwner: MockOwner | null;
};

// ---------------------------------------------------------------------------
// In-memory state + delegate monkeypatches on the global `prisma` singleton.
//
// Installed ONCE for the whole file (via a mutable `state` box tests reset
// between runs) rather than per-test, and only reverted to the real
// PrismaClient delegates right before the process exits. sendEmail()'s
// failure path schedules unawaited background retries (real 1s/4s/16s
// backoff — see email.service.ts's RETRY_DELAYS_MS); if a test restored the
// real DB-backed delegates immediately after each run, those late-firing
// retries would hit the real (unconfigured) database and log scary-looking
// (but harmless — persistAttemptOutcome swallows its own errors) connection
// failures after the test that triggered them has already finished.
// ---------------------------------------------------------------------------

function installPrismaMock() {
  let condos: MockCondo[] = [];
  let charges: MockCharge[] = [];
  const auditLogs: Record<string, unknown>[] = [];
  let emailLogs: Record<string, unknown>[] = [];
  let idCounter = 0;
  const nextId = (prefix: string) => `${prefix}-${++idCounter}`;

  let lastChargeFindManyWhere: Record<string, unknown> | undefined;

  const originals = {
    condominiumFindMany: prisma.condominium.findMany,
    chargeUpdateMany: prisma.charge.updateMany,
    chargeFindMany: prisma.charge.findMany,
    chargeFindUnique: prisma.charge.findUnique,
    chargeCreate: prisma.charge.create,
    auditLogCreate: prisma.auditLog.create,
    emailLogCreate: (prisma as unknown as Record<string, unknown>)["emailLog"],
  };

  function reset(opts: { condos: MockCondo[]; charges: MockCharge[] }) {
    condos = opts.condos;
    charges = [...opts.charges];
    emailLogs = [];
    lastChargeFindManyWhere = undefined;
  }

  (prisma.condominium as unknown as Record<string, unknown>)["findMany"] =
    async () => condos;

  (prisma.charge as unknown as Record<string, unknown>)["updateMany"] = async ({
    where,
    data,
  }: Record<string, unknown>) => {
    const w = where as Record<string, unknown>;
    const d = data as Record<string, unknown>;
    let count = 0;
    for (const c of charges) {
      const kindFilter = w["kind"] as Record<string, unknown> | undefined;
      const statusFilter = w["status"] as Record<string, unknown> | undefined;
      const dueDateFilter = w["dueDate"] as Record<string, unknown> | undefined;
      if (kindFilter?.["not"] !== undefined && c.kind === kindFilter["not"])
        continue;
      if (
        statusFilter?.["in"] !== undefined &&
        !(statusFilter["in"] as string[]).includes(c.status)
      )
        continue;
      if (
        dueDateFilter?.["lt"] !== undefined &&
        !(c.dueDate < (dueDateFilter["lt"] as Date))
      )
        continue;
      c.status = d["status"] as string;
      count++;
    }
    return { count };
  };

  (prisma.charge as unknown as Record<string, unknown>)["findMany"] = async ({
    where,
  }: Record<string, unknown>) => {
    const w = where as Record<string, unknown>;
    lastChargeFindManyWhere = w;
    const dueDateFilter = w["dueDate"] as Record<string, unknown>;
    // childCharges: { none: { kind: 'PENALTY' } } — idempotency guard. Read
    // the disqualifying kind FROM the real `where` clause the route passes,
    // rather than hardcoding 'PENALTY' here — if route.ts ever dropped or
    // changed this filter, `guardKind` would come back undefined and this
    // mock would stop excluding already-penalized charges too, so a test
    // exercising the idempotency path would catch the regression instead of
    // the mock silently re-deriving "correct" behavior on its own.
    const childGuard = w["childCharges"] as Record<string, unknown> | undefined;
    const noneClause = childGuard?.["none"] as
      | Record<string, unknown>
      | undefined;
    const guardKind = noneClause?.["kind"] as string | undefined;
    return charges
      .filter((c) => {
        if (c.condominiumId !== w["condominiumId"]) return false;
        if (!(w["kind"] as Record<string, unknown>)["in"]) return false;
        if (
          !((w["kind"] as Record<string, unknown>)["in"] as string[]).includes(
            c.kind,
          )
        )
          return false;
        if (c.status !== w["status"]) return false;
        if (!(c.dueDate < (dueDateFilter["lt"] as Date))) return false;
        if (guardKind) {
          const hasDisqualifyingChild = charges.some(
            (child) =>
              child.parentChargeId === c.id && child.kind === guardKind,
          );
          if (hasDisqualifyingChild) return false;
        }
        return true;
      })
      .map((c) => ({
        ...c,
        unit: { currentOwner: c.currentOwner },
      }));
  };

  (prisma.charge as unknown as Record<string, unknown>)["findUnique"] = async ({
    where,
  }: Record<string, unknown>) => {
    const w = where as Record<string, unknown>;
    const c = charges.find((ch) => ch.id === w["id"]);
    if (!c) return null;
    return { ...c, quota: c.quota };
  };

  (prisma.charge as unknown as Record<string, unknown>)["create"] = async ({
    data,
  }: Record<string, unknown>) => {
    const d = data as Record<string, unknown>;
    const created: MockCharge = {
      id: nextId("penalty-charge"),
      condominiumId: d["condominiumId"] as string,
      kind: d["kind"] as string,
      status: d["status"] as string,
      amount: d["amount"] as Prisma.Decimal,
      paidAmount: d["paidAmount"] as Prisma.Decimal,
      dueDate: d["dueDate"] as Date,
      unitId: d["unitId"] as string,
      parentChargeId: (d["parentChargeId"] as string | null) ?? null,
      quota: null,
      currentOwner: null,
    };
    charges.push(created);
    return created;
  };

  (prisma.auditLog as unknown as Record<string, unknown>)["create"] = async ({
    data,
  }: Record<string, unknown>) => {
    const log = { id: nextId("audit"), ...(data as Record<string, unknown>) };
    auditLogs.push(log);
    return log;
  };

  (prisma as unknown as Record<string, unknown>)["emailLog"] = {
    create: async ({ data }: Record<string, unknown>) => {
      const d = data as Record<string, unknown>;
      const log = {
        id: nextId("email"),
        type: d["type"],
        recipientEmail: d["recipientEmail"],
        recipientId: d["recipientId"] ?? null,
        subject: d["subject"],
        status: d["status"] ?? "PENDING",
        sentAt: d["sentAt"] ?? null,
        error: d["error"] ?? null,
        condominiumId: d["condominiumId"],
        createdAt: new Date(),
        locale: d["locale"] ?? null,
        payload: d["payload"] ?? null,
      };
      emailLogs.push(log);
      return log;
    },
    update: async ({ where, data }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const log = emailLogs.find((l) => l["id"] === w["id"]);
      if (!log) throw new Error(`EmailLog not found: ${w["id"]}`);
      Object.assign(log, data as Record<string, unknown>);
      return log;
    },
    count: async () => 0,
  };

  function restore() {
    (prisma.condominium as unknown as Record<string, unknown>)["findMany"] =
      originals.condominiumFindMany;
    (prisma.charge as unknown as Record<string, unknown>)["updateMany"] =
      originals.chargeUpdateMany;
    (prisma.charge as unknown as Record<string, unknown>)["findMany"] =
      originals.chargeFindMany;
    (prisma.charge as unknown as Record<string, unknown>)["findUnique"] =
      originals.chargeFindUnique;
    (prisma.charge as unknown as Record<string, unknown>)["create"] =
      originals.chargeCreate;
    (prisma.auditLog as unknown as Record<string, unknown>)["create"] =
      originals.auditLogCreate;
    (prisma as unknown as Record<string, unknown>)["emailLog"] =
      originals.emailLogCreate;
  }

  return {
    reset,
    getCharges: () => charges,
    getEmailLogs: () => emailLogs,
    getAuditLogs: () => auditLogs,
    getLastChargeFindManyWhere: () => lastChargeFindManyWhere,
    restore,
  };
}

type ResendSendFn = typeof resend.emails.send;

function mockResendSend(impl: ResendSendFn): () => void {
  const original = resend.emails.send;
  resend.emails.send = impl;
  return () => {
    resend.emails.send = original;
  };
}

function callGet(): Promise<Response> {
  return GET(
    new Request("https://example.com/api/cron/daily-financial-sweep", {
      headers: { authorization: "Bearer test-secret" },
    }),
  );
}

function makeOwner(overrides: Partial<MockOwner> = {}): MockOwner {
  return {
    id: "owner-1",
    name: "João",
    email: "joao@example.com",
    locale: "pt",
    ...overrides,
  };
}

function makeCondo(overrides: Partial<MockCondo> = {}): MockCondo {
  return {
    id: "condo-1",
    name: "Edifício Central",
    address: "Rua das Flores, 12",
    penaltyGracePeriodDays: 0,
    penaltyType: "FLAT",
    penaltyValue: new Prisma.Decimal(20),
    ...overrides,
  };
}

function makeOverdueCharge(overrides: Partial<MockCharge> = {}): MockCharge {
  return {
    id: "charge-1",
    condominiumId: "condo-1",
    kind: "BUDGET",
    status: "PENDING",
    amount: new Prisma.Decimal("100.00"),
    paidAmount: new Prisma.Decimal("0.00"),
    dueDate: new Date("2026-01-01T00:00:00Z"), // well in the past
    unitId: "unit-1",
    parentChargeId: null,
    quota: {
      penaltyEnabled: true,
      description: "Quota Ordinária — Janeiro 2026",
    },
    currentOwner: makeOwner(),
    ...overrides,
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

async function runTests() {
  console.log(
    "\nRunning daily-financial-sweep route (PenaltyApplied) tests...\n",
  );

  const mock = installPrismaMock();

  await test("sends PenaltyApplied to the overdue charge's unit owner", async () => {
    const restoreResend = mockResendSend((async () => ({
      data: { id: "mock-email-id" },
      error: null,
      headers: null,
    })) as ResendSendFn);
    mock.reset({ condos: [makeCondo()], charges: [makeOverdueCharge()] });
    try {
      const res = await callGet();
      const body = await res.json();
      assert(
        body.penaltiesCreated === 1,
        `expected 1 penalty, got ${body.penaltiesCreated}`,
      );

      const emailLogs = mock.getEmailLogs();
      assert(
        emailLogs.length === 1,
        `expected 1 PenaltyApplied email, got ${emailLogs.length}`,
      );
      const log = emailLogs[0]!;
      assert(log["type"] === "PENALTY_APPLIED", "wrong template");
      assert(log["status"] === "SENT", "email should be SENT");
      const payload = log["payload"] as {
        originalCharge: { label: string; amount: string };
        penaltyAmount: string;
        totalNowDue: string;
      };
      assert(
        payload.originalCharge.label === "Quota Ordinária — Janeiro 2026",
        `unexpected label: ${payload.originalCharge.label}`,
      );
      assert(
        payload.penaltyAmount === "€ 20,00",
        `expected flat € 20,00 penalty, got ${payload.penaltyAmount}`,
      );
      assert(
        payload.totalNowDue === "€ 120,00",
        `expected € 120,00 total (100 + 20), got ${payload.totalNowDue}`,
      );

      // Guard against the idempotency filter silently disappearing from the
      // route's real query (see installPrismaMock's childCharges comment):
      // this asserts on the actual `where` object route.ts passed in, not
      // on this mock's own re-derived logic.
      const lastWhere = mock.getLastChargeFindManyWhere() as {
        childCharges?: { none?: { kind?: string } };
      };
      assert(
        lastWhere.childCharges?.none?.kind === "PENALTY",
        `expected charge.findMany's where to guard on childCharges.none.kind === "PENALTY", got ${JSON.stringify(lastWhere.childCharges)}`,
      );
    } finally {
      restoreResend();
    }
  });

  await test("a PenaltyApplied send failure for one unit doesn't stop the sweep from processing the rest", async () => {
    const restoreResend = mockResendSend((async (opts: { to: string[] }) => {
      if (opts.to[0] === "fails@example.com") {
        return {
          data: null,
          error: {
            message: "boom",
            name: "application_error",
            statusCode: 500,
          },
          headers: null,
        };
      }
      return { data: { id: "mock-email-id" }, error: null, headers: null };
    }) as ResendSendFn);

    mock.reset({
      condos: [makeCondo()],
      charges: [
        makeOverdueCharge({
          id: "charge-fail",
          unitId: "unit-fail",
          currentOwner: makeOwner({
            id: "owner-fail",
            email: "fails@example.com",
          }),
        }),
        makeOverdueCharge({
          id: "charge-ok",
          unitId: "unit-ok",
          currentOwner: makeOwner({ id: "owner-ok", email: "ok@example.com" }),
        }),
      ],
    });
    try {
      const res = await callGet();
      const body = await res.json();
      // Both penalty charges must still be created — the sweep must not
      // abort partway through the loop because one unit's email failed.
      assert(
        body.penaltiesCreated === 2,
        `expected 2 penalties created regardless of the email failure, got ${body.penaltiesCreated}`,
      );
      assert(
        Array.isArray(body.errors) && body.errors.length === 0,
        `email failures must not surface as sweep errors, got ${JSON.stringify(body.errors)}`,
      );

      const penaltyCharges = mock
        .getCharges()
        .filter((c) => c.kind === "PENALTY");
      assert(
        penaltyCharges.length === 2,
        `expected 2 PENALTY charges materialized, got ${penaltyCharges.length}`,
      );

      const emailLogs = mock.getEmailLogs();
      assert(
        emailLogs.length === 2,
        `expected 2 email attempts logged, got ${emailLogs.length}`,
      );
      const failedLog = emailLogs.find(
        (l) => l["recipientEmail"] === "fails@example.com",
      )!;
      const okLog = emailLogs.find(
        (l) => l["recipientEmail"] === "ok@example.com",
      )!;
      assert(
        failedLog["status"] === "FAILED",
        "expected FAILED log for the failing recipient",
      );
      assert(
        okLog["status"] === "SENT",
        "expected SENT log for the other recipient",
      );
    } finally {
      restoreResend();
    }
  });

  await test("skips the email (but still creates the penalty charge) when the owner has no email", async () => {
    const restoreResend = mockResendSend((async () => ({
      data: { id: "mock-email-id" },
      error: null,
      headers: null,
    })) as ResendSendFn);
    mock.reset({
      condos: [makeCondo()],
      charges: [makeOverdueCharge({ currentOwner: null })],
    });
    try {
      const res = await callGet();
      const body = await res.json();
      assert(
        body.penaltiesCreated === 1,
        "penalty charge should still be created",
      );
      assert(
        mock.getCharges().some((c) => c.kind === "PENALTY"),
        "PENALTY charge should have been materialized",
      );
      assert(
        mock.getEmailLogs().length === 0,
        "no email should be attempted without a recipient address",
      );
    } finally {
      restoreResend();
    }
  });

  mock.restore();

  console.log(`\n${"─".repeat(50)}`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  // Force-exit rather than letting Node drain the event loop naturally:
  // a FAILED send above schedules unawaited real-timer background retries
  // (see installPrismaMock's docstring) that would otherwise keep this
  // process alive for ~21s (1s+4s+16s backoff) after results are already
  // printed, for retries whose outcome nothing here is waiting on.
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error("Unexpected test runner error:", err);
  process.exit(1);
});
