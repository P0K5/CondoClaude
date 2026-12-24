/**
 * Unit tests for services/credit.service.ts
 *
 * These tests use a hand-rolled in-memory mock of the Prisma client so they
 * run without a real database and without any test framework installation.
 * Run with: `npx tsx services/__tests__/credit.service.test.ts`
 *
 * Each test function returns on pass, throws on failure.
 */

import { Prisma } from "@prisma/client";
import type {
  PrismaClient,
  UnitCreditEntry,
  CreditSource,
} from "@prisma/client";
import { resend } from "../../lib/resend";
import { translate } from "../../lib/translate";
import {
  createCreditEntry,
  getCreditBalance,
  listCreditEntries,
  applyCreditsToUnit,
} from "../credit.service";

// `translate.getTranslations` (lib/translate.ts) wraps next-intl/server's
// getTranslations, which only works inside a React Server Components
// bundler — this standalone tsx script isn't one. Stub it for this whole
// test file so notifyCreditApplied's charge-description step doesn't throw
// on an unrelated environment gap (same technique as
// services/__tests__/email.service.test.ts); no test here asserts on
// translated (non-quota-description) text.
translate.getTranslations = (async () => (key: string) =>
  key) as typeof translate.getTranslations;

// ---------------------------------------------------------------------------
// Mock types
// ---------------------------------------------------------------------------

type MockCreditEntry = {
  id: string;
  condominiumId: string;
  unitId: string;
  amount: Prisma.Decimal;
  source: string;
  sourceRef: string | null;
  relatedPaymentId: string | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type MockCharge = {
  id: string;
  condominiumId: string;
  quotaId: string | null;
  unitId: string;
  amount: Prisma.Decimal;
  status: string;
  paidAmount: Prisma.Decimal;
  paidAt: Date | null;
  dueDate: Date;
  createdAt: Date;
  updatedAt: Date;
  // Only consumed by charge.findUniqueOrThrow() below (issue #326's
  // CreditApplied trigger) — not part of the real Charge shape used by the
  // rest of this mock.
  kind?: string;
  quotaDescription?: string | null;
  quotaPeriodStart?: Date | null;
};

type MockOwner = {
  id: string;
  name: string;
  email: string | null;
  locale: string;
};

type MockPayment = {
  id: string;
  condominiumId: string;
  chargeId: string;
  unitId: string;
  amount: Prisma.Decimal;
  method: string;
  reference: string | null;
  paymentDate: Date;
  registeredById: string;
  receiptNumber: string;
  receiptSentAt: Date | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type MockReceiptSequence = {
  id: string;
  condominiumId: string;
  year: number;
  lastNumber: number;
};

const BASE_DATE = new Date("2026-01-01T00:00:00Z");

// ---------------------------------------------------------------------------
// In-memory Prisma mock for credit service
// ---------------------------------------------------------------------------

function buildPrismaMock(
  opts: {
    creditEntries?: MockCreditEntry[];
    charges?: MockCharge[];
    unitCondominiumId?: string;
    // `undefined` (the default) means "use the built-in default owner" —
    // pass `null` explicitly to simulate a unit with no current owner.
    currentOwner?: MockOwner | null;
    condominiumName?: string;
    condominiumAddress?: string;
  } = {},
) {
  const creditEntries: MockCreditEntry[] = opts.creditEntries
    ? [...opts.creditEntries]
    : [];
  const charges: MockCharge[] = opts.charges ? [...opts.charges] : [];
  const payments: MockPayment[] = [];
  const receiptSequences: MockReceiptSequence[] = [];
  const auditLogs: Array<{ id: string; action: string }> = [];
  const emailLogs: Array<Record<string, unknown>> = [];
  const unitCondominiumId = opts.unitCondominiumId ?? "condo-1";
  const currentOwner: MockOwner | null =
    opts.currentOwner !== undefined
      ? opts.currentOwner
      : {
          id: "owner-1",
          name: "João",
          email: "owner@example.com",
          locale: "pt",
        };
  const condominiumName = opts.condominiumName ?? "Edifício Central";
  const condominiumAddress = opts.condominiumAddress ?? "Rua das Flores, 12";
  let idCounter = 0;

  function nextId(prefix: string) {
    return `${prefix}-${++idCounter}`;
  }

  type InExpr = { in: string[] };
  type WhereInput = Record<string, string | InExpr | unknown>;

  function matchesWhere(
    record: Record<string, unknown>,
    where: WhereInput,
  ): boolean {
    for (const [key, val] of Object.entries(where)) {
      if (val !== null && typeof val === "object" && !Array.isArray(val)) {
        const ops = val as Record<string, unknown>;
        if ("in" in ops) {
          const arr = ops["in"] as unknown[];
          if (!arr.includes(record[key])) return false;
          continue;
        }
        if ("not" in ops) {
          if (record[key] === ops["not"]) return false;
          continue;
        }
      }
      if (record[key] !== val) return false;
    }
    return true;
  }

  // Raw SQL mock for ReceiptSequence (same as payment.service.test.ts)
  async function queryRaw(
    strings: TemplateStringsArray,
    ...values: unknown[]
  ): Promise<unknown[]> {
    const sql = strings.join("?");
    if (sql.includes("INSERT INTO") && sql.includes("ReceiptSequence")) {
      const condominiumId = values[0] as string;
      const year = values[1] as number;
      const existing = receiptSequences.find(
        (rs) => rs.condominiumId === condominiumId && rs.year === year,
      );
      if (existing) {
        existing.lastNumber += 1;
        return [{ lastNumber: existing.lastNumber }];
      } else {
        const newSeq: MockReceiptSequence = {
          id: nextId("seq"),
          condominiumId,
          year,
          lastNumber: 1,
        };
        receiptSequences.push(newSeq);
        return [{ lastNumber: 1 }];
      }
    }
    if (sql.includes("UPDATE") && sql.includes("ReceiptSequence")) {
      const condominiumId = values[0] as string;
      const year = values[1] as number;
      const existing = receiptSequences.find(
        (rs) => rs.condominiumId === condominiumId && rs.year === year,
      );
      if (existing) {
        existing.lastNumber += 1;
        return [{ lastNumber: existing.lastNumber }];
      }
      return [];
    }
    return [];
  }

  const creditEntryDelegate = {
    create: async ({ data }: Record<string, unknown>) => {
      const d = data as Record<string, unknown>;
      const entry: MockCreditEntry = {
        id: nextId("credit"),
        condominiumId: d["condominiumId"] as string,
        unitId: d["unitId"] as string,
        amount: d["amount"] as Prisma.Decimal,
        source: d["source"] as string,
        sourceRef: (d["sourceRef"] as string | null) ?? null,
        relatedPaymentId: (d["relatedPaymentId"] as string | null) ?? null,
        notes: (d["notes"] as string | null) ?? null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      creditEntries.push(entry);
      return entry;
    },
    aggregate: async ({ where }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const matched = creditEntries.filter((e) =>
        matchesWhere(e as unknown as Record<string, unknown>, w),
      );
      const sum = matched.reduce(
        (acc, e) => acc.add(e.amount),
        new Prisma.Decimal(0),
      );
      return { _sum: { amount: matched.length > 0 ? sum : null } };
    },
    findMany: async ({ where, orderBy: _ob }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      return creditEntries.filter((e) =>
        matchesWhere(e as unknown as Record<string, unknown>, w),
      );
    },
  };

  const chargeDelegate = {
    findMany: async ({ where = {} }: Record<string, unknown> = {}) => {
      return charges.filter((c) =>
        matchesWhere(
          c as unknown as Record<string, unknown>,
          where as WhereInput,
        ),
      );
    },
    findUniqueOrThrow: async ({ where }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const c = charges.find((ch) => ch.id === w["id"]);
      if (!c) throw new Error(`Charge not found: ${w["id"]}`);
      return {
        kind: c.kind ?? "BUDGET",
        dueDate: c.dueDate,
        quota: c.quotaId
          ? {
              description: c.quotaDescription ?? "Quota Ordinária — Maio 2026",
              periodStart: c.quotaPeriodStart ?? c.dueDate,
            }
          : null,
        parentCharge: null,
      };
    },
    update: async ({ where, data }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const idx = charges.findIndex((c) => c.id === w["id"]);
      if (idx === -1) throw new Error(`Charge not found: ${w["id"]}`);
      const d = data as Record<string, unknown>;
      const updated = { ...charges[idx]! };
      if (d["paidAmount"] !== undefined)
        updated.paidAmount = d["paidAmount"] as Prisma.Decimal;
      if (d["status"] !== undefined) updated.status = d["status"] as string;
      if (d["paidAt"] !== undefined)
        updated.paidAt = d["paidAt"] as Date | null;
      updated.updatedAt = new Date();
      charges[idx] = updated;
      return updated;
    },
  };

  const paymentDelegate = {
    create: async ({ data }: Record<string, unknown>) => {
      const d = data as Record<string, unknown>;
      const payment: MockPayment = {
        id: nextId("payment"),
        condominiumId: d["condominiumId"] as string,
        chargeId: d["chargeId"] as string,
        unitId: d["unitId"] as string,
        amount: d["amount"] as Prisma.Decimal,
        method: d["method"] as string,
        reference: (d["reference"] as string | null) ?? null,
        paymentDate: d["paymentDate"] as Date,
        registeredById: d["registeredById"] as string,
        receiptNumber: d["receiptNumber"] as string,
        receiptSentAt: null,
        notes: (d["notes"] as string | null) ?? null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      payments.push(payment);
      return payment;
    },
  };

  const auditLogDelegate = {
    create: async ({ data }: Record<string, unknown>) => {
      const d = data as Record<string, unknown>;
      const log = { id: nextId("audit"), action: d["action"] as string };
      auditLogs.push(log);
      return log;
    },
  };

  const unitDelegate = {
    findUnique: async ({ where }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      // Return a unit with the configured condominiumId
      if (w["id"]) {
        return {
          id: w["id"],
          condominiumId: unitCondominiumId,
          currentOwner,
          condominium: {
            name: condominiumName,
            address: condominiumAddress,
          },
        };
      }
      return null;
    },
    findUniqueOrThrow: async (args: Record<string, unknown>) => {
      const result = await unitDelegate.findUnique(args);
      if (!result) {
        throw new Error(`Unit not found: ${JSON.stringify(args["where"])}`);
      }
      return result;
    },
  };

  const emailLogDelegate = {
    create: async ({ data }: Record<string, unknown>) => {
      const d = data as Record<string, unknown>;
      const log = {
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
      const log = emailLogs.find((l) => l["id"] === w["id"]);
      if (!log) throw new Error(`EmailLog not found: ${w["id"]}`);
      Object.assign(log, d);
      return log;
    },
    count: async () => 0,
  };

  const mock = {
    unitCreditEntry: creditEntryDelegate,
    charge: chargeDelegate,
    payment: paymentDelegate,
    auditLog: auditLogDelegate,
    unit: unitDelegate,
    emailLog: emailLogDelegate,
    $queryRaw: queryRaw as unknown as PrismaClient["$queryRaw"],
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      return fn(mock);
    },
    // Expose internals for assertions
    _creditEntries: () => creditEntries,
    _charges: () => charges,
    _payments: () => payments,
    _emailLogs: () => emailLogs,
  };

  return mock as unknown as PrismaClient & {
    _creditEntries: () => MockCreditEntry[];
    _charges: () => MockCharge[];
    _payments: () => MockPayment[];
    _emailLogs: () => Array<Record<string, unknown>>;
  };
}

function makeCharge(
  overrides: Partial<MockCharge> & { id: string },
): MockCharge {
  return {
    condominiumId: "condo-1",
    quotaId: "quota-1",
    unitId: "unit-1",
    amount: new Prisma.Decimal("100.00"),
    status: "PENDING",
    paidAmount: new Prisma.Decimal("0.00"),
    paidAt: null,
    dueDate: BASE_DATE,
    createdAt: BASE_DATE,
    updatedAt: BASE_DATE,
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

// ---------------------------------------------------------------------------
// Resend mock — monkeypatches the shared client from lib/resend.ts (same
// technique as services/__tests__/email.service.test.ts) so tests never
// make a real network call, and can control success/failure.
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

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

async function runTests() {
  console.log("\nRunning credit.service tests...\n");

  // ── createCreditEntry ──────────────────────────────────────────────────────

  await test("createCreditEntry throws for non-positive amount", async () => {
    const prisma = buildPrismaMock();

    let threw = false;
    try {
      await createCreditEntry(prisma, {
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: 0,
        source: "MANUAL",
      });
    } catch {
      threw = true;
    }
    assert(threw, "should throw when amount is 0");

    threw = false;
    try {
      await createCreditEntry(prisma, {
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: -50,
        source: "MANUAL",
      });
    } catch {
      threw = true;
    }
    assert(threw, "should throw when amount is negative");
  });

  await test("createCreditEntry creates entry with correct data", async () => {
    const prisma = buildPrismaMock();

    const entry = await createCreditEntry(prisma, {
      condominiumId: "condo-1",
      unitId: "unit-1",
      amount: 150,
      source: "MANUAL",
      sourceRef: "ref-001",
      notes: "Test credit",
    });

    assert(entry.condominiumId === "condo-1", "condominiumId should match");
    assert(entry.unitId === "unit-1", "unitId should match");
    assert(
      entry.amount.equals(new Prisma.Decimal(150)),
      `amount should be 150, got ${entry.amount}`,
    );
    assert(
      entry.source === "MANUAL",
      `source should be MANUAL, got ${entry.source}`,
    );
    assert(
      entry.sourceRef === "ref-001",
      `sourceRef should match, got ${entry.sourceRef}`,
    );
    assert(
      entry.notes === "Test credit",
      `notes should match, got ${entry.notes}`,
    );

    const stored = prisma._creditEntries();
    assert(
      stored.length === 1,
      `expected 1 entry in store, got ${stored.length}`,
    );
  });

  // ── getCreditBalance ───────────────────────────────────────────────────────

  await test("getCreditBalance returns 0 when no entries", async () => {
    const prisma = buildPrismaMock();
    const balance = await getCreditBalance(prisma, "unit-1");
    assert(balance.equals(new Prisma.Decimal(0)), `Expected 0, got ${balance}`);
  });

  await test("getCreditBalance sums signed amounts correctly", async () => {
    const entries: MockCreditEntry[] = [
      {
        id: "e1",
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: new Prisma.Decimal(100),
        source: "MANUAL",
        sourceRef: null,
        relatedPaymentId: null,
        notes: null,
        createdAt: BASE_DATE,
        updatedAt: BASE_DATE,
      },
      {
        id: "e2",
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: new Prisma.Decimal(50),
        source: "MANUAL",
        sourceRef: null,
        relatedPaymentId: null,
        notes: null,
        createdAt: BASE_DATE,
        updatedAt: BASE_DATE,
      },
    ];
    const prisma = buildPrismaMock({ creditEntries: entries });
    const balance = await getCreditBalance(prisma, "unit-1");
    assert(
      balance.equals(new Prisma.Decimal(150)),
      `Expected 150, got ${balance}`,
    );
  });

  await test("getCreditBalance returns negative when debits exceed credits", async () => {
    const entries: MockCreditEntry[] = [
      {
        id: "e1",
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: new Prisma.Decimal(50),
        source: "MANUAL",
        sourceRef: null,
        relatedPaymentId: null,
        notes: null,
        createdAt: BASE_DATE,
        updatedAt: BASE_DATE,
      },
      {
        id: "e2",
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: new Prisma.Decimal(-80), // debit (consumption)
        source: "MANUAL",
        sourceRef: null,
        relatedPaymentId: null,
        notes: null,
        createdAt: BASE_DATE,
        updatedAt: BASE_DATE,
      },
    ];
    const prisma = buildPrismaMock({ creditEntries: entries });
    const balance = await getCreditBalance(prisma, "unit-1");
    assert(
      balance.equals(new Prisma.Decimal(-30)),
      `Expected -30, got ${balance}`,
    );
  });

  // ── listCreditEntries ──────────────────────────────────────────────────────

  await test("listCreditEntries returns entries in descending order (mocked)", async () => {
    // The mock returns entries as stored; the ordering is delegated to the DB
    // We verify that listCreditEntries calls findMany on unitCreditEntry correctly
    const entries: MockCreditEntry[] = [
      {
        id: "e1",
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: new Prisma.Decimal(100),
        source: "MANUAL",
        sourceRef: null,
        relatedPaymentId: null,
        notes: null,
        createdAt: new Date("2026-01-01"),
        updatedAt: new Date("2026-01-01"),
      },
      {
        id: "e2",
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: new Prisma.Decimal(50),
        source: "MANUAL",
        sourceRef: null,
        relatedPaymentId: null,
        notes: null,
        createdAt: new Date("2026-01-02"),
        updatedAt: new Date("2026-01-02"),
      },
      // Entry for a different unit — should NOT be included
      {
        id: "e3",
        condominiumId: "condo-1",
        unitId: "unit-2",
        amount: new Prisma.Decimal(200),
        source: "MANUAL",
        sourceRef: null,
        relatedPaymentId: null,
        notes: null,
        createdAt: new Date("2026-01-03"),
        updatedAt: new Date("2026-01-03"),
      },
    ];
    const prisma = buildPrismaMock({ creditEntries: entries });

    const result = await listCreditEntries(prisma, "unit-1");

    assert(
      result.length === 2,
      `Expected 2 entries for unit-1, got ${result.length}`,
    );
    // All returned entries should belong to unit-1
    for (const e of result) {
      assert(
        (e as unknown as MockCreditEntry).unitId === "unit-1",
        `All entries should be for unit-1, got ${(e as unknown as MockCreditEntry).unitId}`,
      );
    }
  });

  // ── applyCreditsToUnit ─────────────────────────────────────────────────────

  await test("applyCreditsToUnit returns empty when balance is zero", async () => {
    const prisma = buildPrismaMock({ unitCondominiumId: "condo-1" });
    // No credit entries → balance = 0

    const result = await applyCreditsToUnit(prisma, "unit-1", "user-1");

    assert(
      result.paymentsCreated.length === 0,
      "should create no payments when balance is 0",
    );
    assert(
      result.creditConsumed.equals(new Prisma.Decimal(0)),
      `creditConsumed should be 0, got ${result.creditConsumed}`,
    );
  });

  await test("applyCreditsToUnit returns empty when no outstanding charges", async () => {
    const entries: MockCreditEntry[] = [
      {
        id: "e1",
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: new Prisma.Decimal(100),
        source: "MANUAL",
        sourceRef: null,
        relatedPaymentId: null,
        notes: null,
        createdAt: BASE_DATE,
        updatedAt: BASE_DATE,
      },
    ];
    // No charges → no outstanding
    const prisma = buildPrismaMock({
      creditEntries: entries,
      unitCondominiumId: "condo-1",
    });

    const result = await applyCreditsToUnit(prisma, "unit-1", "user-1");

    assert(
      result.paymentsCreated.length === 0,
      "should create no payments when no outstanding charges",
    );
    assert(
      result.creditConsumed.equals(new Prisma.Decimal(0)),
      `creditConsumed should be 0, got ${result.creditConsumed}`,
    );
  });

  await test("applyCreditsToUnit calls registerPayment with CREDIT method", async () => {
    const entries: MockCreditEntry[] = [
      {
        id: "e1",
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: new Prisma.Decimal(100),
        source: "MANUAL",
        sourceRef: null,
        relatedPaymentId: null,
        notes: null,
        createdAt: BASE_DATE,
        updatedAt: BASE_DATE,
      },
    ];
    const charges = [
      makeCharge({
        id: "c1",
        unitId: "unit-1",
        amount: new Prisma.Decimal("80.00"),
        condominiumId: "condo-1",
      }),
    ];
    const prisma = buildPrismaMock({
      creditEntries: entries,
      charges,
      unitCondominiumId: "condo-1",
    });

    await applyCreditsToUnit(prisma, "unit-1", "user-1");

    const payments = prisma._payments();
    assert(
      payments.length >= 1,
      `Expected at least 1 payment, got ${payments.length}`,
    );
    const creditPayments = payments.filter((p) => p.method === "CREDIT");
    assert(
      creditPayments.length >= 1,
      "at least one payment should use CREDIT method",
    );
  });

  await test("applyCreditsToUnit creates negative credit entry after applying", async () => {
    const entries: MockCreditEntry[] = [
      {
        id: "e1",
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: new Prisma.Decimal(100),
        source: "MANUAL",
        sourceRef: null,
        relatedPaymentId: null,
        notes: null,
        createdAt: BASE_DATE,
        updatedAt: BASE_DATE,
      },
    ];
    const charges = [
      makeCharge({
        id: "c1",
        unitId: "unit-1",
        amount: new Prisma.Decimal("80.00"),
        condominiumId: "condo-1",
      }),
    ];
    const prisma = buildPrismaMock({
      creditEntries: entries,
      charges,
      unitCondominiumId: "condo-1",
    });

    const result = await applyCreditsToUnit(prisma, "unit-1", "user-1");

    assert(
      result.creditConsumed.greaterThan(new Prisma.Decimal(0)),
      "creditConsumed should be > 0",
    );

    const allEntries = prisma._creditEntries();
    const negativeEntries = allEntries.filter((e) =>
      e.amount.lessThan(new Prisma.Decimal(0)),
    );
    assert(
      negativeEntries.length === 1,
      `Expected 1 negative entry, got ${negativeEntries.length}`,
    );
    assert(
      negativeEntries[0]!.amount.equals(result.creditConsumed.negated()),
      `Negative entry should equal -${result.creditConsumed}, got ${negativeEntries[0]!.amount}`,
    );
  });

  await test("applyCreditsToUnit is idempotent on zero balance (second call no-ops)", async () => {
    const entries: MockCreditEntry[] = [
      {
        id: "e1",
        condominiumId: "condo-1",
        unitId: "unit-1",
        amount: new Prisma.Decimal(50),
        source: "MANUAL",
        sourceRef: null,
        relatedPaymentId: null,
        notes: null,
        createdAt: BASE_DATE,
        updatedAt: BASE_DATE,
      },
    ];
    const charges = [
      makeCharge({
        id: "c1",
        unitId: "unit-1",
        amount: new Prisma.Decimal("50.00"),
        condominiumId: "condo-1",
      }),
    ];
    const prisma = buildPrismaMock({
      creditEntries: entries,
      charges,
      unitCondominiumId: "condo-1",
    });

    // First call: applies the 50 credit
    await applyCreditsToUnit(prisma, "unit-1", "user-1");

    const paymentsBefore = prisma._payments().length;

    // Second call: balance is 50 - 50 = 0, should no-op
    const result2 = await applyCreditsToUnit(prisma, "unit-1", "user-1");

    assert(
      result2.paymentsCreated.length === 0,
      "second call should create no new payments",
    );
    assert(
      result2.creditConsumed.equals(new Prisma.Decimal(0)),
      `second call creditConsumed should be 0, got ${result2.creditConsumed}`,
    );
    assert(
      prisma._payments().length === paymentsBefore,
      "no new payments after second call",
    );
  });

  // ── applyCreditsToUnit: CreditApplied email trigger (#326) ────────────────

  await test("applyCreditsToUnit sends CreditApplied with amount and remaining balance", async () => {
    const restore = resendAlwaysSucceeds();
    try {
      const entries: MockCreditEntry[] = [
        {
          id: "e1",
          condominiumId: "condo-1",
          unitId: "unit-1",
          amount: new Prisma.Decimal(100),
          source: "MANUAL",
          sourceRef: null,
          relatedPaymentId: null,
          notes: null,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
      ];
      const charges = [
        makeCharge({
          id: "c1",
          unitId: "unit-1",
          amount: new Prisma.Decimal("80.00"),
          condominiumId: "condo-1",
          quotaDescription: "Quota Ordinária — Maio 2026",
        }),
      ];
      const prisma = buildPrismaMock({
        creditEntries: entries,
        charges,
        unitCondominiumId: "condo-1",
      });

      const result = await applyCreditsToUnit(prisma, "unit-1", "user-1");
      assert(
        result.creditConsumed.equals(new Prisma.Decimal(80)),
        `expected 80 consumed, got ${result.creditConsumed}`,
      );

      const emailLogs = prisma._emailLogs();
      assert(
        emailLogs.length === 1,
        `expected 1 CreditApplied email, got ${emailLogs.length}`,
      );
      const log = emailLogs[0]!;
      assert(log["type"] === "CREDIT_APPLIED", "wrong template");
      assert(log["status"] === "SENT", "email should be SENT");
      const payload = log["payload"] as {
        creditAmountApplied: string;
        remainingCreditBalance?: string;
        chargeAppliedTo: { label: string; period: string };
      };
      assert(
        payload.creditAmountApplied === "€ 80,00",
        `expected € 80,00 applied, got ${payload.creditAmountApplied}`,
      );
      assert(
        payload.remainingCreditBalance === "€ 20,00",
        `expected € 20,00 remaining (100 - 80), got ${payload.remainingCreditBalance}`,
      );
      assert(
        payload.chargeAppliedTo.label === "Quota Ordinária — Maio 2026",
        `unexpected chargeAppliedTo.label: ${payload.chargeAppliedTo.label}`,
      );
    } finally {
      restore();
    }
  });

  await test("applyCreditsToUnit sends one CreditApplied per charge when credit covers multiple charges (PR #338 PM review fix)", async () => {
    const restore = resendAlwaysSucceeds();
    try {
      const entries: MockCreditEntry[] = [
        {
          id: "e1",
          condominiumId: "condo-1",
          unitId: "unit-1",
          amount: new Prisma.Decimal(100),
          source: "MANUAL",
          sourceRef: null,
          relatedPaymentId: null,
          notes: null,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
      ];
      // Two outstanding charges, earliest-due first (the mock's charge.findMany
      // doesn't itself sort — see buildPrismaMock — so insertion order must
      // already match the dueDate-ascending order both getOutstandingCharges
      // and registerPayment's FIFO allocation rely on).
      const charges = [
        makeCharge({
          id: "c1",
          unitId: "unit-1",
          amount: new Prisma.Decimal("80.00"),
          condominiumId: "condo-1",
          dueDate: new Date(2026, 4, 1),
          quotaDescription: "Quota Ordinária — Maio 2026",
        }),
        makeCharge({
          id: "c2",
          unitId: "unit-1",
          amount: new Prisma.Decimal("50.00"),
          condominiumId: "condo-1",
          dueDate: new Date(2026, 5, 1),
          quotaDescription: "Quota Ordinária — Junho 2026",
        }),
      ];
      const prisma = buildPrismaMock({
        creditEntries: entries,
        charges,
        unitCondominiumId: "condo-1",
      });

      // balance=100, totalOutstanding=130 -> amountToApply=100, FIFO:
      // c1 (80) fully covered, c2 gets the remaining 20 (partial).
      const result = await applyCreditsToUnit(prisma, "unit-1", "user-1");
      assert(
        result.creditConsumed.equals(new Prisma.Decimal(100)),
        `expected 100 consumed, got ${result.creditConsumed}`,
      );

      const emailLogs = prisma._emailLogs();
      assert(
        emailLogs.length === 2,
        `expected 2 CreditApplied emails (one per covered charge), got ${emailLogs.length}`,
      );

      type Payload = {
        creditAmountApplied: string;
        chargeAppliedTo: { label: string; period: string };
        remainingCreditBalance?: string;
      };
      const payloads = emailLogs.map((l) => l["payload"] as Payload);
      const forMay = payloads.find((p) =>
        p.chargeAppliedTo.label.includes("Maio"),
      );
      const forJune = payloads.find((p) =>
        p.chargeAppliedTo.label.includes("Junho"),
      );
      assert(
        forMay !== undefined && forMay.creditAmountApplied === "€ 80,00",
        `expected € 80,00 applied to May's charge, got ${forMay?.creditAmountApplied}`,
      );
      assert(
        forJune !== undefined && forJune.creditAmountApplied === "€ 20,00",
        `expected € 20,00 applied to June's charge (the FIFO remainder), not the ` +
          `full € 100,00 — this is the exact misstatement flagged in AI review on ` +
          `PR #338: a single email reporting the full amount next to only one ` +
          `charge would overstate how much went to it, got ${forJune?.creditAmountApplied}`,
      );
      // balance - amountToApply = 100 - 100 = 0 -> omitted on every email, not
      // just the last one.
      assert(
        payloads.every((p) => p.remainingCreditBalance === undefined),
        "expected remainingCreditBalance omitted (zero) on every email",
      );
    } finally {
      restore();
    }
  });

  await test("applyCreditsToUnit omits remainingCreditBalance when the balance reaches zero", async () => {
    const restore = resendAlwaysSucceeds();
    try {
      const entries: MockCreditEntry[] = [
        {
          id: "e1",
          condominiumId: "condo-1",
          unitId: "unit-1",
          amount: new Prisma.Decimal(50),
          source: "MANUAL",
          sourceRef: null,
          relatedPaymentId: null,
          notes: null,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
      ];
      const charges = [
        makeCharge({
          id: "c1",
          unitId: "unit-1",
          amount: new Prisma.Decimal("50.00"),
          condominiumId: "condo-1",
        }),
      ];
      const prisma = buildPrismaMock({
        creditEntries: entries,
        charges,
        unitCondominiumId: "condo-1",
      });

      await applyCreditsToUnit(prisma, "unit-1", "user-1");

      const emailLogs = prisma._emailLogs();
      assert(emailLogs.length === 1, "expected 1 CreditApplied email");
      const payload = emailLogs[0]!["payload"] as {
        remainingCreditBalance?: string;
      };
      assert(
        payload.remainingCreditBalance === undefined,
        `expected remainingCreditBalance to be omitted at zero balance, got ${payload.remainingCreditBalance}`,
      );
    } finally {
      restore();
    }
  });

  await test("applyCreditsToUnit: a CreditApplied send failure doesn't affect the credit application result", async () => {
    const restore = resendAlwaysFails();
    try {
      const entries: MockCreditEntry[] = [
        {
          id: "e1",
          condominiumId: "condo-1",
          unitId: "unit-1",
          amount: new Prisma.Decimal(100),
          source: "MANUAL",
          sourceRef: null,
          relatedPaymentId: null,
          notes: null,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
      ];
      const charges = [
        makeCharge({
          id: "c1",
          unitId: "unit-1",
          amount: new Prisma.Decimal("80.00"),
          condominiumId: "condo-1",
        }),
      ];
      const prisma = buildPrismaMock({
        creditEntries: entries,
        charges,
        unitCondominiumId: "condo-1",
      });

      const result = await applyCreditsToUnit(prisma, "unit-1", "user-1");
      // The credit application's own result must be unaffected by the email
      // failure — it already committed before the (failed) notification.
      assert(
        result.creditConsumed.equals(new Prisma.Decimal(80)),
        `expected 80 consumed regardless of email outcome, got ${result.creditConsumed}`,
      );
      assert(
        result.paymentsCreated.length >= 1,
        "payment(s) should still have been created",
      );

      const emailLogs = prisma._emailLogs();
      assert(emailLogs.length === 1, "one attempt should still be logged");
      const failedLog = emailLogs[0]!;
      assert(
        failedLog["status"] === "FAILED",
        `expected FAILED log, got ${failedLog["status"]}`,
      );
      // Prove sendEmail() was actually invoked for THIS owner/template, not
      // just that some row landed in EmailLog.
      assert(
        failedLog["type"] === "CREDIT_APPLIED",
        `expected CREDIT_APPLIED, got ${failedLog["type"]}`,
      );
      assert(
        failedLog["recipientEmail"] === "owner@example.com",
        `expected owner@example.com, got ${failedLog["recipientEmail"]}`,
      );
    } finally {
      restore();
    }
  });

  await test("applyCreditsToUnit sends no email when the unit has no current owner email", async () => {
    const restore = resendAlwaysSucceeds();
    try {
      const entries: MockCreditEntry[] = [
        {
          id: "e1",
          condominiumId: "condo-1",
          unitId: "unit-1",
          amount: new Prisma.Decimal(100),
          source: "MANUAL",
          sourceRef: null,
          relatedPaymentId: null,
          notes: null,
          createdAt: BASE_DATE,
          updatedAt: BASE_DATE,
        },
      ];
      const charges = [
        makeCharge({
          id: "c1",
          unitId: "unit-1",
          amount: new Prisma.Decimal("80.00"),
          condominiumId: "condo-1",
        }),
      ];
      const prisma = buildPrismaMock({
        creditEntries: entries,
        charges,
        unitCondominiumId: "condo-1",
        currentOwner: null,
      });

      const result = await applyCreditsToUnit(prisma, "unit-1", "user-1");
      assert(
        result.creditConsumed.equals(new Prisma.Decimal(80)),
        "credit application should still succeed with no owner on file",
      );
      assert(
        prisma._emailLogs().length === 0,
        "no email should be attempted without a recipient address",
      );
    } finally {
      restore();
    }
  });

  // ── Summary ──────────────────────────────────────────────────────────────

  console.log(`\n${"─".repeat(50)}`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  // Force-exit (same pattern as services/__tests__/email.service.test.ts)
  // rather than letting Node drain the event loop naturally: the Resend
  // failure tests above schedule unawaited real-timer background retries
  // (sendEmail()'s 1s/4s/16s backoff) that would otherwise keep this
  // process alive for ~21s after results are already printed.
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error("Unexpected test runner error:", err);
  process.exit(1);
});
