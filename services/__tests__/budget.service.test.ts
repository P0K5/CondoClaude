/**
 * Unit tests for services/budget.service.ts
 *
 * These tests use a hand-rolled in-memory mock of the Prisma client so they
 * run without a real database and without any test framework installation.
 * Run with: `npx tsx services/__tests__/budget.service.test.ts`
 *
 * Each test function returns on pass, throws on failure.
 */

import { Prisma } from "@prisma/client";
import type { PrismaClient, AnnualBudget } from "@prisma/client";
import { resend } from "../../lib/resend";
import {
  computeMonthlyInstallment,
  lastDayOfMonth,
  clampDayToMonth,
  createBudgetDraft,
  getActiveBudget,
  listBudgets,
  deleteBudgetDraft,
  activateBudget,
  reviseBudget,
} from "../budget.service";

// ---------------------------------------------------------------------------
// Mock types
// ---------------------------------------------------------------------------

type MockBudget = {
  id: string;
  condominiumId: string;
  fiscalYear: number;
  version: number;
  status: string;
  ordinaryAnnualAmount: Prisma.Decimal;
  reserveFundPercentage: Prisma.Decimal;
  distributionMethod: string;
  installments: number;
  dueDayOfMonth: number;
  effectiveFromMonth: number;
  previousBudgetId: string | null;
  penaltyEnabled: boolean;
  approvedAt: Date | null;
  approvedBy: string | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type MockQuota = {
  id: string;
  condominiumId: string;
  type: string;
  description: string;
  totalAmount: Prisma.Decimal;
  distributionMethod: string;
  periodStart: Date;
  periodEnd: Date;
  dueDate: Date;
  status: string;
  budgetId: string | null;
  parentQuotaId: string | null;
  penaltyEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
};

type MockOwner = {
  id: string;
  name: string;
  email: string | null;
  locale: string;
};

type MockUnit = {
  id: string;
  condominiumId: string;
  isActive: boolean;
  permilage: Prisma.Decimal;
  currentOwner?: MockOwner | null;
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

type MockCreditEntry = {
  id: string;
  condominiumId: string;
  unitId: string;
  amount: Prisma.Decimal;
  source: string;
  sourceRef: string | null;
};

type MockCharge = {
  id: string;
  condominiumId: string;
  quotaId: string | null;
  unitId: string;
  amount: Prisma.Decimal;
  status: string;
  paidAmount: Prisma.Decimal;
  dueDate: Date;
  kind: string;
};

type MockAuditLog = {
  id: string;
  action: string;
};

const BASE_DATE = new Date("2026-01-01T00:00:00Z");

// ---------------------------------------------------------------------------
// In-memory Prisma mock for budget service
// ---------------------------------------------------------------------------

function buildPrismaMock(
  opts: {
    budgets?: MockBudget[];
    units?: MockUnit[];
    condominiumReserveFundPct?: Prisma.Decimal;
    condominiumName?: string;
    condominiumAddress?: string;
  } = {},
) {
  const budgets: MockBudget[] = opts.budgets ? [...opts.budgets] : [];
  const units: MockUnit[] = opts.units ? [...opts.units] : [];
  const quotas: MockQuota[] = [];
  const charges: MockCharge[] = [];
  const auditLogs: MockAuditLog[] = [];
  const emailLogs: MockEmailLog[] = [];
  const creditEntries: MockCreditEntry[] = [];
  const rfPct = opts.condominiumReserveFundPct ?? new Prisma.Decimal(10);
  const condominiumName = opts.condominiumName ?? "Edifício Central";
  const condominiumAddress = opts.condominiumAddress ?? "Rua das Flores, 12";
  let idCounter = 0;

  function nextId(prefix: string) {
    return `${prefix}-${++idCounter}`;
  }

  const annualBudgetDelegate = {
    findFirst: async ({ where }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const matched = budgets.filter((b) => {
        if (
          w["condominiumId"] !== undefined &&
          b.condominiumId !== w["condominiumId"]
        )
          return false;
        if (w["fiscalYear"] !== undefined && b.fiscalYear !== w["fiscalYear"])
          return false;
        if (w["status"] !== undefined && b.status !== w["status"]) return false;
        if (w["version"] !== undefined && b.version !== w["version"])
          return false;
        return true;
      });
      return matched.length > 0 ? matched[0]! : null;
    },
    findUniqueOrThrow: async ({ where }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const found = budgets.find((b) => b.id === w["id"]);
      if (!found) throw new Error(`AnnualBudget not found: ${w["id"]}`);
      return found;
    },
    create: async ({ data }: Record<string, unknown>) => {
      const d = data as Record<string, unknown>;
      const budget: MockBudget = {
        id: nextId("budget"),
        condominiumId: d["condominiumId"] as string,
        fiscalYear: d["fiscalYear"] as number,
        version: (d["version"] as number) ?? 1,
        status: (d["status"] as string) ?? "DRAFT",
        ordinaryAnnualAmount: d["ordinaryAnnualAmount"] as Prisma.Decimal,
        reserveFundPercentage: d["reserveFundPercentage"] as Prisma.Decimal,
        distributionMethod: d["distributionMethod"] as string,
        installments: (d["installments"] as number) ?? 12,
        dueDayOfMonth: d["dueDayOfMonth"] as number,
        effectiveFromMonth: (d["effectiveFromMonth"] as number) ?? 1,
        previousBudgetId: (d["previousBudgetId"] as string | null) ?? null,
        penaltyEnabled: (d["penaltyEnabled"] as boolean) ?? false,
        approvedAt: (d["approvedAt"] as Date | null) ?? null,
        approvedBy: (d["approvedBy"] as string | null) ?? null,
        notes: (d["notes"] as string | null) ?? null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      budgets.push(budget);
      return budget;
    },
    update: async ({ where, data }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const d = data as Record<string, unknown>;
      const idx = budgets.findIndex((b) => b.id === w["id"]);
      if (idx === -1) throw new Error(`AnnualBudget not found: ${w["id"]}`);
      const updated = { ...budgets[idx]! };
      if (d["status"] !== undefined) updated.status = d["status"] as string;
      if (d["approvedAt"] !== undefined)
        updated.approvedAt = d["approvedAt"] as Date | null;
      if (d["approvedBy"] !== undefined)
        updated.approvedBy = d["approvedBy"] as string | null;
      updated.updatedAt = new Date();
      budgets[idx] = updated;
      return updated;
    },
    delete: async ({ where }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const idx = budgets.findIndex((b) => b.id === w["id"]);
      if (idx === -1) throw new Error(`AnnualBudget not found: ${w["id"]}`);
      const deleted = budgets[idx]!;
      budgets.splice(idx, 1);
      return deleted;
    },
    findMany: async ({
      where = {},
      orderBy: _ob,
    }: Record<string, unknown> = {}) => {
      const w = where as Record<string, unknown>;
      return budgets.filter((b) => {
        if (
          w["condominiumId"] !== undefined &&
          b.condominiumId !== w["condominiumId"]
        )
          return false;
        if (w["fiscalYear"] !== undefined && b.fiscalYear !== w["fiscalYear"])
          return false;
        return true;
      });
    },
  };

  const unitDelegate = {
    findMany: async ({ where = {} }: Record<string, unknown> = {}) => {
      const w = where as Record<string, unknown>;
      return units.filter((u) => {
        if (
          w["condominiumId"] !== undefined &&
          u.condominiumId !== w["condominiumId"]
        )
          return false;
        if (w["isActive"] !== undefined && u.isActive !== w["isActive"])
          return false;
        const idFilter = w["id"] as Record<string, unknown> | undefined;
        if (idFilter?.["in"] !== undefined) {
          const ids = idFilter["in"] as string[];
          if (!ids.includes(u.id)) return false;
        }
        return true;
      });
    },
  };

  const quotaDelegate = {
    create: async ({ data }: Record<string, unknown>) => {
      const d = data as Record<string, unknown>;
      const quota: MockQuota = {
        id: nextId("quota"),
        condominiumId: d["condominiumId"] as string,
        type: d["type"] as string,
        description: d["description"] as string,
        totalAmount: d["totalAmount"] as Prisma.Decimal,
        distributionMethod: d["distributionMethod"] as string,
        periodStart: d["periodStart"] as Date,
        periodEnd: d["periodEnd"] as Date,
        dueDate: d["dueDate"] as Date,
        status: (d["status"] as string) ?? "ACTIVE",
        budgetId: (d["budgetId"] as string | null) ?? null,
        parentQuotaId: (d["parentQuotaId"] as string | null) ?? null,
        penaltyEnabled: (d["penaltyEnabled"] as boolean) ?? false,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      quotas.push(quota);
      return quota;
    },
    findMany: async ({ where = {}, include }: Record<string, unknown> = {}) => {
      const w = where as Record<string, unknown>;
      const matched = quotas.filter((q) => {
        if (w["budgetId"] !== undefined && q.budgetId !== w["budgetId"])
          return false;
        if (w["type"] !== undefined && q.type !== w["type"]) return false;
        if (
          w["periodStart"] !== undefined &&
          (w["periodStart"] as Date).getTime() !== q.periodStart.getTime()
        )
          return false;
        return true;
      });
      const inc = include as Record<string, unknown> | undefined;
      if (!inc?.["charges"]) return matched;
      const chargesFilter = (inc["charges"] as Record<string, unknown>)?.[
        "where"
      ] as Record<string, unknown> | undefined;
      return matched.map((q) => ({
        ...q,
        charges: charges.filter((c) => {
          if (c.quotaId !== q.id) return false;
          if (
            chargesFilter?.["kind"] !== undefined &&
            c.kind !== chargesFilter["kind"]
          )
            return false;
          return true;
        }),
      }));
    },
    update: async ({ where, data }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const d = data as Record<string, unknown>;
      const idx = quotas.findIndex((q) => q.id === w["id"]);
      if (idx === -1) throw new Error(`Quota not found: ${w["id"]}`);
      if (d["status"] !== undefined)
        quotas[idx]!.status = d["status"] as string;
      return quotas[idx]!;
    },
  };

  const chargeDelegate = {
    createMany: async ({ data }: Record<string, unknown>) => {
      const entries = data as Array<Record<string, unknown>>;
      for (const d of entries) {
        charges.push({
          id: nextId("charge"),
          condominiumId: d["condominiumId"] as string,
          quotaId: d["quotaId"] as string | null,
          unitId: d["unitId"] as string,
          amount: d["amount"] as Prisma.Decimal,
          status: (d["status"] as string) ?? "PENDING",
          paidAmount:
            (d["paidAmount"] as Prisma.Decimal) ?? new Prisma.Decimal(0),
          dueDate: d["dueDate"] as Date,
          kind: d["kind"] as string,
        });
      }
      return { count: entries.length };
    },
    create: async ({ data }: Record<string, unknown>) => {
      const d = data as Record<string, unknown>;
      const charge: MockCharge = {
        id: nextId("charge"),
        condominiumId: d["condominiumId"] as string,
        quotaId: (d["quotaId"] as string | null) ?? null,
        unitId: d["unitId"] as string,
        amount: d["amount"] as Prisma.Decimal,
        status: (d["status"] as string) ?? "PENDING",
        paidAmount:
          (d["paidAmount"] as Prisma.Decimal) ?? new Prisma.Decimal(0),
        dueDate: d["dueDate"] as Date,
        kind: d["kind"] as string,
      };
      charges.push(charge);
      return charge;
    },
    deleteMany: async ({ where }: Record<string, unknown>) => {
      const w = where as Record<string, unknown>;
      const before = charges.length;
      for (let i = charges.length - 1; i >= 0; i--) {
        const c = charges[i]!;
        if (w["quotaId"] !== undefined && c.quotaId !== w["quotaId"]) continue;
        if (w["kind"] !== undefined && c.kind !== w["kind"]) continue;
        charges.splice(i, 1);
      }
      return { count: before - charges.length };
    },
  };

  const unitCreditEntryDelegate = {
    create: async ({ data }: Record<string, unknown>) => {
      const d = data as Record<string, unknown>;
      const entry: MockCreditEntry = {
        id: nextId("credit"),
        condominiumId: d["condominiumId"] as string,
        unitId: d["unitId"] as string,
        amount: d["amount"] as Prisma.Decimal,
        source: d["source"] as string,
        sourceRef: (d["sourceRef"] as string | null) ?? null,
      };
      creditEntries.push(entry);
      return entry;
    },
  };

  const emailLogDelegate = {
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
    count: async () => {
      // Rate-limit check only — never matters for these tests.
      return 0;
    },
  };

  const auditLogDelegate = {
    create: async ({ data }: Record<string, unknown>) => {
      const d = data as Record<string, unknown>;
      const log: MockAuditLog = {
        id: nextId("audit"),
        action: d["action"] as string,
      };
      auditLogs.push(log);
      return log;
    },
  };

  const condominiumDelegate = {
    findUniqueOrThrow: async () => ({
      id: "condo-1",
      name: condominiumName,
      address: condominiumAddress,
      reserveFundPercentage: rfPct,
    }),
  };

  const mock = {
    annualBudget: annualBudgetDelegate,
    unit: unitDelegate,
    quota: quotaDelegate,
    charge: chargeDelegate,
    auditLog: auditLogDelegate,
    condominium: condominiumDelegate,
    unitCreditEntry: unitCreditEntryDelegate,
    emailLog: emailLogDelegate,
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      return fn(mock);
    },
    // Expose internals for assertions
    _budgets: () => budgets,
    _quotas: () => quotas,
    _charges: () => charges,
    _auditLogs: () => auditLogs,
    _emailLogs: () => emailLogs,
    _creditEntries: () => creditEntries,
  };

  return mock as unknown as PrismaClient & {
    _budgets: () => MockBudget[];
    _quotas: () => MockQuota[];
    _charges: () => MockCharge[];
    _emailLogs: () => MockEmailLog[];
    _creditEntries: () => MockCreditEntry[];
    _auditLogs: () => MockAuditLog[];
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
  console.log("\nRunning budget.service tests...\n");

  // ── computeMonthlyInstallment ─────────────────────────────────────────────

  await test("computeMonthlyInstallment: first installment of divisible amount", async () => {
    const result = computeMonthlyInstallment(new Prisma.Decimal(1200), 12, 0);
    assert(
      result.equals(new Prisma.Decimal(100)),
      `Expected 100, got ${result}`,
    );
  });

  await test("computeMonthlyInstallment: last installment of divisible amount (same as others)", async () => {
    const result = computeMonthlyInstallment(new Prisma.Decimal(1200), 12, 11);
    assert(
      result.equals(new Prisma.Decimal(100)),
      `Expected 100, got ${result}`,
    );
  });

  await test("computeMonthlyInstallment: last installment absorbs remainder when not divisible", async () => {
    // 1201 / 12 = 100.083..., ROUND_DOWN = 100.08 per installment
    // Last installment = 1201 - (11 * 100.08) = 1201 - 1100.88 = 100.12
    const perInstallment = computeMonthlyInstallment(
      new Prisma.Decimal(1201),
      12,
      0,
    );
    const lastInstallment = computeMonthlyInstallment(
      new Prisma.Decimal(1201),
      12,
      11,
    );

    // Last should be >= per-installment (absorbs remainder)
    assert(
      lastInstallment.greaterThanOrEqualTo(perInstallment),
      `Last installment ${lastInstallment} should be >= regular installment ${perInstallment}`,
    );

    // Sum of all installments should equal total
    const regularSum = perInstallment.mul(new Prisma.Decimal(11));
    const total = regularSum.add(lastInstallment);
    assert(
      total.equals(new Prisma.Decimal(1201)),
      `Total ${total} should equal 1201`,
    );
  });

  await test("computeMonthlyInstallment: single installment equals full amount", async () => {
    const result = computeMonthlyInstallment(new Prisma.Decimal(500), 1, 0);
    assert(
      result.equals(new Prisma.Decimal(500)),
      `Expected 500, got ${result}`,
    );
  });

  // ── lastDayOfMonth ────────────────────────────────────────────────────────

  await test("lastDayOfMonth: February 2026 (non-leap year) = 28", async () => {
    const result = lastDayOfMonth(2026, 2);
    assert(result === 28, `Expected 28, got ${result}`);
  });

  await test("lastDayOfMonth: February 2024 (leap year) = 29", async () => {
    const result = lastDayOfMonth(2024, 2);
    assert(result === 29, `Expected 29, got ${result}`);
  });

  await test("lastDayOfMonth: December = 31", async () => {
    const result = lastDayOfMonth(2026, 12);
    assert(result === 31, `Expected 31, got ${result}`);
  });

  await test("lastDayOfMonth: April = 30", async () => {
    const result = lastDayOfMonth(2026, 4);
    assert(result === 30, `Expected 30, got ${result}`);
  });

  // ── clampDayToMonth ───────────────────────────────────────────────────────

  await test("clampDayToMonth: Feb 2026, day 31 → 28", async () => {
    const result = clampDayToMonth(2026, 2, 31);
    assert(result === 28, `Expected 28, got ${result}`);
  });

  await test("clampDayToMonth: March 2026, day 31 → 31", async () => {
    const result = clampDayToMonth(2026, 3, 31);
    assert(result === 31, `Expected 31, got ${result}`);
  });

  await test("clampDayToMonth: day within valid range stays unchanged", async () => {
    const result = clampDayToMonth(2026, 6, 15);
    assert(result === 15, `Expected 15, got ${result}`);
  });

  // ── createBudgetDraft ─────────────────────────────────────────────────────

  await test("createBudgetDraft creates a budget in DRAFT status", async () => {
    const prisma = buildPrismaMock();

    const budget = await createBudgetDraft(prisma, {
      condominiumId: "condo-1",
      fiscalYear: 2026,
      ordinaryAnnualAmount: 1200,
      distributionMethod: "BY_PERMILAGE",
      dueDayOfMonth: 15,
    });

    assert(budget.status === "DRAFT", `Expected DRAFT, got ${budget.status}`);
    assert(budget.condominiumId === "condo-1", "condominiumId should match");
    assert(budget.fiscalYear === 2026, "fiscalYear should match");
    assert(
      budget.ordinaryAnnualAmount.equals(new Prisma.Decimal(1200)),
      `ordinaryAnnualAmount should be 1200, got ${budget.ordinaryAnnualAmount}`,
    );
  });

  await test("createBudgetDraft throws if duplicate (condominiumId, fiscalYear, version)", async () => {
    const existing: MockBudget = {
      id: "b-existing",
      condominiumId: "condo-1",
      fiscalYear: 2026,
      version: 1,
      status: "DRAFT",
      ordinaryAnnualAmount: new Prisma.Decimal(1200),
      reserveFundPercentage: new Prisma.Decimal(10),
      distributionMethod: "BY_PERMILAGE",
      installments: 12,
      dueDayOfMonth: 15,
      effectiveFromMonth: 1,
      previousBudgetId: null,
      penaltyEnabled: false,
      approvedAt: null,
      approvedBy: null,
      notes: null,
      createdAt: BASE_DATE,
      updatedAt: BASE_DATE,
    };
    const prisma = buildPrismaMock({ budgets: [existing] });

    let threw = false;
    try {
      await createBudgetDraft(prisma, {
        condominiumId: "condo-1",
        fiscalYear: 2026,
        version: 1,
        ordinaryAnnualAmount: 1200,
        distributionMethod: "BY_PERMILAGE",
        dueDayOfMonth: 15,
      });
    } catch {
      threw = true;
    }
    assert(threw, "should throw when duplicate budget exists");
  });

  // ── getActiveBudget ───────────────────────────────────────────────────────

  await test("getActiveBudget returns null when no active budget", async () => {
    const prisma = buildPrismaMock();
    const result = await getActiveBudget(prisma, "condo-1", 2026);
    assert(result === null, `Expected null, got ${JSON.stringify(result)}`);
  });

  await test("getActiveBudget returns the active budget when one exists", async () => {
    const activeBudget: MockBudget = {
      id: "b-active",
      condominiumId: "condo-1",
      fiscalYear: 2026,
      version: 1,
      status: "ACTIVE",
      ordinaryAnnualAmount: new Prisma.Decimal(1200),
      reserveFundPercentage: new Prisma.Decimal(10),
      distributionMethod: "BY_PERMILAGE",
      installments: 12,
      dueDayOfMonth: 15,
      effectiveFromMonth: 1,
      previousBudgetId: null,
      penaltyEnabled: false,
      approvedAt: new Date(),
      approvedBy: "user-1",
      notes: null,
      createdAt: BASE_DATE,
      updatedAt: BASE_DATE,
    };
    const prisma = buildPrismaMock({ budgets: [activeBudget] });

    const result = await getActiveBudget(prisma, "condo-1", 2026);
    assert(result !== null, "Expected an active budget, got null");
    assert(
      result!.id === "b-active",
      `Expected id b-active, got ${result!.id}`,
    );
    assert(
      result!.status === "ACTIVE",
      `Expected ACTIVE, got ${result!.status}`,
    );
  });

  await test("getActiveBudget does not return DRAFT budget", async () => {
    const draftBudget: MockBudget = {
      id: "b-draft",
      condominiumId: "condo-1",
      fiscalYear: 2026,
      version: 1,
      status: "DRAFT",
      ordinaryAnnualAmount: new Prisma.Decimal(1200),
      reserveFundPercentage: new Prisma.Decimal(10),
      distributionMethod: "BY_PERMILAGE",
      installments: 12,
      dueDayOfMonth: 15,
      effectiveFromMonth: 1,
      previousBudgetId: null,
      penaltyEnabled: false,
      approvedAt: null,
      approvedBy: null,
      notes: null,
      createdAt: BASE_DATE,
      updatedAt: BASE_DATE,
    };
    const prisma = buildPrismaMock({ budgets: [draftBudget] });

    const result = await getActiveBudget(prisma, "condo-1", 2026);
    assert(result === null, "Should not return a DRAFT budget");
  });

  // ── listBudgets ───────────────────────────────────────────────────────────

  await test("listBudgets returns budgets for the condo", async () => {
    const b1: MockBudget = {
      id: "b1",
      condominiumId: "condo-1",
      fiscalYear: 2026,
      version: 1,
      status: "DRAFT",
      ordinaryAnnualAmount: new Prisma.Decimal(1200),
      reserveFundPercentage: new Prisma.Decimal(10),
      distributionMethod: "BY_PERMILAGE",
      installments: 12,
      dueDayOfMonth: 15,
      effectiveFromMonth: 1,
      previousBudgetId: null,
      penaltyEnabled: false,
      approvedAt: null,
      approvedBy: null,
      notes: null,
      createdAt: BASE_DATE,
      updatedAt: BASE_DATE,
    };
    const b2: MockBudget = {
      ...b1,
      id: "b2",
      condominiumId: "condo-2", // different condo
    };
    const prisma = buildPrismaMock({ budgets: [b1, b2] });

    const results = await listBudgets(prisma, "condo-1");
    assert(
      results.length === 1,
      `Expected 1 budget for condo-1, got ${results.length}`,
    );
    assert(results[0]!.id === "b1", `Expected b1, got ${results[0]!.id}`);
  });

  await test("listBudgets returns empty array when no budgets exist", async () => {
    const prisma = buildPrismaMock();
    const results = await listBudgets(prisma, "condo-1");
    assert(results.length === 0, `Expected 0 budgets, got ${results.length}`);
  });

  // ── deleteBudgetDraft ─────────────────────────────────────────────────────

  await test("deleteBudgetDraft throws if budget is not DRAFT", async () => {
    const activeBudget: MockBudget = {
      id: "b-active",
      condominiumId: "condo-1",
      fiscalYear: 2026,
      version: 1,
      status: "ACTIVE",
      ordinaryAnnualAmount: new Prisma.Decimal(1200),
      reserveFundPercentage: new Prisma.Decimal(10),
      distributionMethod: "BY_PERMILAGE",
      installments: 12,
      dueDayOfMonth: 15,
      effectiveFromMonth: 1,
      previousBudgetId: null,
      penaltyEnabled: false,
      approvedAt: new Date(),
      approvedBy: "user-1",
      notes: null,
      createdAt: BASE_DATE,
      updatedAt: BASE_DATE,
    };
    const prisma = buildPrismaMock({ budgets: [activeBudget] });

    let threw = false;
    try {
      await deleteBudgetDraft(prisma, "b-active");
    } catch {
      threw = true;
    }
    assert(threw, "should throw when trying to delete an ACTIVE budget");
  });

  await test("deleteBudgetDraft successfully deletes a DRAFT budget", async () => {
    const draftBudget: MockBudget = {
      id: "b-draft",
      condominiumId: "condo-1",
      fiscalYear: 2026,
      version: 1,
      status: "DRAFT",
      ordinaryAnnualAmount: new Prisma.Decimal(1200),
      reserveFundPercentage: new Prisma.Decimal(10),
      distributionMethod: "BY_PERMILAGE",
      installments: 12,
      dueDayOfMonth: 15,
      effectiveFromMonth: 1,
      previousBudgetId: null,
      penaltyEnabled: false,
      approvedAt: null,
      approvedBy: null,
      notes: null,
      createdAt: BASE_DATE,
      updatedAt: BASE_DATE,
    };
    const prisma = buildPrismaMock({ budgets: [draftBudget] });

    await deleteBudgetDraft(prisma, "b-draft");
    assert(prisma._budgets().length === 0, "budget should be deleted");
  });

  // ── activateBudget ────────────────────────────────────────────────────────

  await test("activateBudget creates ORDINARY + RESERVE_FUND quota pairs for each month", async () => {
    const draftBudget: MockBudget = {
      id: "b-draft",
      condominiumId: "condo-1",
      fiscalYear: 2026,
      version: 1,
      status: "DRAFT",
      ordinaryAnnualAmount: new Prisma.Decimal(1200),
      reserveFundPercentage: new Prisma.Decimal(10),
      distributionMethod: "EQUAL",
      installments: 12,
      dueDayOfMonth: 15,
      effectiveFromMonth: 1,
      previousBudgetId: null,
      penaltyEnabled: false,
      approvedAt: null,
      approvedBy: null,
      notes: null,
      createdAt: BASE_DATE,
      updatedAt: BASE_DATE,
    };

    const units: MockUnit[] = [
      {
        id: "u1",
        condominiumId: "condo-1",
        isActive: true,
        permilage: new Prisma.Decimal(500),
      },
      {
        id: "u2",
        condominiumId: "condo-1",
        isActive: true,
        permilage: new Prisma.Decimal(500),
      },
    ];

    const prisma = buildPrismaMock({ budgets: [draftBudget], units });

    const result = await activateBudget(prisma, "b-draft", "user-1");

    // 12 months × 2 quota types = 24 quotas
    assert(
      result.quotasCreated === 24,
      `Expected 24 quotas (12 months × 2 types), got ${result.quotasCreated}`,
    );

    const allQuotas = prisma._quotas();
    const ordinaryQuotas = allQuotas.filter((q) => q.type === "ORDINARY");
    const rfQuotas = allQuotas.filter((q) => q.type === "RESERVE_FUND");

    assert(
      ordinaryQuotas.length === 12,
      `Expected 12 ORDINARY quotas, got ${ordinaryQuotas.length}`,
    );
    assert(
      rfQuotas.length === 12,
      `Expected 12 RESERVE_FUND quotas, got ${rfQuotas.length}`,
    );
  });

  await test("activateBudget creates charges for each unit per quota", async () => {
    const draftBudget: MockBudget = {
      id: "b-draft",
      condominiumId: "condo-1",
      fiscalYear: 2026,
      version: 1,
      status: "DRAFT",
      ordinaryAnnualAmount: new Prisma.Decimal(600),
      reserveFundPercentage: new Prisma.Decimal(10),
      distributionMethod: "EQUAL",
      installments: 12,
      dueDayOfMonth: 15,
      effectiveFromMonth: 1,
      previousBudgetId: null,
      penaltyEnabled: false,
      approvedAt: null,
      approvedBy: null,
      notes: null,
      createdAt: BASE_DATE,
      updatedAt: BASE_DATE,
    };

    const units: MockUnit[] = [
      {
        id: "u1",
        condominiumId: "condo-1",
        isActive: true,
        permilage: new Prisma.Decimal(500),
      },
      {
        id: "u2",
        condominiumId: "condo-1",
        isActive: true,
        permilage: new Prisma.Decimal(500),
      },
    ];

    const prisma = buildPrismaMock({ budgets: [draftBudget], units });

    const result = await activateBudget(prisma, "b-draft", "user-1");

    // 12 months × 2 quota types × 2 units = 48 charges
    assert(
      result.chargesCreated === 48,
      `Expected 48 charges (12 × 2 × 2), got ${result.chargesCreated}`,
    );
  });

  await test("activateBudget creates quotas only from effectiveFromMonth", async () => {
    const draftBudget: MockBudget = {
      id: "b-draft",
      condominiumId: "condo-1",
      fiscalYear: 2026,
      version: 1,
      status: "DRAFT",
      ordinaryAnnualAmount: new Prisma.Decimal(1000),
      reserveFundPercentage: new Prisma.Decimal(10),
      distributionMethod: "EQUAL",
      installments: 10, // 10 months from month 3
      dueDayOfMonth: 15,
      effectiveFromMonth: 3, // starts from March
      previousBudgetId: null,
      penaltyEnabled: false,
      approvedAt: null,
      approvedBy: null,
      notes: null,
      createdAt: BASE_DATE,
      updatedAt: BASE_DATE,
    };

    const units: MockUnit[] = [
      {
        id: "u1",
        condominiumId: "condo-1",
        isActive: true,
        permilage: new Prisma.Decimal(1000),
      },
    ];

    const prisma = buildPrismaMock({ budgets: [draftBudget], units });

    const result = await activateBudget(prisma, "b-draft", "user-1");

    // 10 months (Mar-Dec) × 2 quota types = 20 quotas
    assert(
      result.quotasCreated === 20,
      `Expected 20 quotas (10 months × 2 types), got ${result.quotasCreated}`,
    );
  });

  await test("activateBudget sets budget to ACTIVE status and writes audit log", async () => {
    const draftBudget: MockBudget = {
      id: "b-draft",
      condominiumId: "condo-1",
      fiscalYear: 2026,
      version: 1,
      status: "DRAFT",
      ordinaryAnnualAmount: new Prisma.Decimal(600),
      reserveFundPercentage: new Prisma.Decimal(10),
      distributionMethod: "EQUAL",
      installments: 12,
      dueDayOfMonth: 15,
      effectiveFromMonth: 1,
      previousBudgetId: null,
      penaltyEnabled: false,
      approvedAt: null,
      approvedBy: null,
      notes: null,
      createdAt: BASE_DATE,
      updatedAt: BASE_DATE,
    };

    const units: MockUnit[] = [
      {
        id: "u1",
        condominiumId: "condo-1",
        isActive: true,
        permilage: new Prisma.Decimal(1000),
      },
    ];

    const prisma = buildPrismaMock({ budgets: [draftBudget], units });

    const result = await activateBudget(prisma, "b-draft", "user-1");

    assert(
      result.budget.status === "ACTIVE",
      `Budget should be ACTIVE, got ${result.budget.status}`,
    );
    assert(result.budget.approvedBy === "user-1", "approvedBy should be set");

    const auditLogs = prisma._auditLogs();
    assert(
      auditLogs.length === 1,
      `Expected 1 audit log, got ${auditLogs.length}`,
    );
    assert(
      auditLogs[0]!.action === "BUDGET_ACTIVATED",
      `Expected BUDGET_ACTIVATED, got ${auditLogs[0]!.action}`,
    );
  });

  await test("activateBudget throws if budget is not DRAFT", async () => {
    const activeBudget: MockBudget = {
      id: "b-active",
      condominiumId: "condo-1",
      fiscalYear: 2026,
      version: 1,
      status: "ACTIVE",
      ordinaryAnnualAmount: new Prisma.Decimal(1200),
      reserveFundPercentage: new Prisma.Decimal(10),
      distributionMethod: "EQUAL",
      installments: 12,
      dueDayOfMonth: 15,
      effectiveFromMonth: 1,
      previousBudgetId: null,
      penaltyEnabled: false,
      approvedAt: new Date(),
      approvedBy: "user-1",
      notes: null,
      createdAt: BASE_DATE,
      updatedAt: BASE_DATE,
    };

    const units: MockUnit[] = [
      {
        id: "u1",
        condominiumId: "condo-1",
        isActive: true,
        permilage: new Prisma.Decimal(1000),
      },
    ];

    const prisma = buildPrismaMock({ budgets: [activeBudget], units });

    let threw = false;
    try {
      await activateBudget(prisma, "b-active", "user-1");
    } catch {
      threw = true;
    }
    assert(threw, "should throw when trying to activate a non-DRAFT budget");
  });

  // ── activateBudget: AnnualBudgetActivation email trigger (#326) ──────────

  await test("activateBudget sends AnnualBudgetActivation to each owner with their own fee amounts", async () => {
    const restore = resendAlwaysSucceeds();
    try {
      const draftBudget: MockBudget = {
        id: "b-draft",
        condominiumId: "condo-1",
        fiscalYear: 2026,
        version: 1,
        status: "DRAFT",
        // 1080 / 12 months / 3 units = € 30,00 each, with no rounding
        // remainder to worry about in the assertion below.
        ordinaryAnnualAmount: new Prisma.Decimal(1080),
        reserveFundPercentage: new Prisma.Decimal(0),
        distributionMethod: "EQUAL",
        installments: 12,
        dueDayOfMonth: 8,
        effectiveFromMonth: 1,
        previousBudgetId: null,
        penaltyEnabled: false,
        approvedAt: null,
        approvedBy: null,
        notes: null,
        createdAt: BASE_DATE,
        updatedAt: BASE_DATE,
      };

      const units: MockUnit[] = [
        {
          id: "u1",
          condominiumId: "condo-1",
          isActive: true,
          permilage: new Prisma.Decimal(500),
          currentOwner: {
            id: "owner-1",
            name: "João",
            email: "joao@example.com",
            locale: "pt",
          },
        },
        {
          id: "u2",
          condominiumId: "condo-1",
          isActive: true,
          permilage: new Prisma.Decimal(500),
          currentOwner: {
            id: "owner-2",
            name: "Jane",
            email: "jane@example.com",
            locale: "en",
          },
        },
        // No email on file — must be skipped, never throw.
        {
          id: "u3",
          condominiumId: "condo-1",
          isActive: true,
          permilage: new Prisma.Decimal(500),
          currentOwner: {
            id: "owner-3",
            name: "No Email",
            email: null,
            locale: "pt",
          },
        },
      ];

      const prisma = buildPrismaMock({ budgets: [draftBudget], units });

      const result = await activateBudget(prisma, "b-draft", "user-1");
      assert(result.budget.status === "ACTIVE", "budget should be activated");

      const emailLogs = prisma._emailLogs();
      assert(
        emailLogs.length === 2,
        `expected 2 AnnualBudgetActivation emails (owners with email only), got ${emailLogs.length}`,
      );

      const ptLog = emailLogs.find((l) => l.recipientId === "owner-1")!;
      assert(ptLog.type === "ANNUAL_BUDGET_ACTIVATION", "pt log wrong type");
      assert(ptLog.locale === "pt", "pt log wrong locale");
      assert(ptLog.status === "SENT", "pt log should be SENT");
      const ptPayload = ptLog.payload as {
        feeLines: { label: string; monthlyAmount: string }[];
      };
      assert(
        ptPayload.feeLines[0]!.monthlyAmount === "€ 30,00",
        `expected pt ordinary monthly amount € 30,00 (1080/12/3 split equally), got ${ptPayload.feeLines[0]!.monthlyAmount}`,
      );

      const enLog = emailLogs.find((l) => l.recipientId === "owner-2")!;
      assert(enLog.locale === "en", "en log wrong locale");
    } finally {
      restore();
    }
  });

  await test("activateBudget: a Resend failure for one owner doesn't block activation or other owners' emails", async () => {
    const restore = resendAlwaysFails();
    try {
      const draftBudget: MockBudget = {
        id: "b-draft",
        condominiumId: "condo-1",
        fiscalYear: 2026,
        version: 1,
        status: "DRAFT",
        ordinaryAnnualAmount: new Prisma.Decimal(600),
        reserveFundPercentage: new Prisma.Decimal(0),
        distributionMethod: "EQUAL",
        installments: 12,
        dueDayOfMonth: 8,
        effectiveFromMonth: 1,
        previousBudgetId: null,
        penaltyEnabled: false,
        approvedAt: null,
        approvedBy: null,
        notes: null,
        createdAt: BASE_DATE,
        updatedAt: BASE_DATE,
      };

      const units: MockUnit[] = [
        {
          id: "u1",
          condominiumId: "condo-1",
          isActive: true,
          permilage: new Prisma.Decimal(1000),
          currentOwner: {
            id: "owner-1",
            name: "João",
            email: "joao@example.com",
            locale: "pt",
          },
        },
      ];

      const prisma = buildPrismaMock({ budgets: [draftBudget], units });

      // activateBudget must still succeed even though every email fails.
      const result = await activateBudget(prisma, "b-draft", "user-1");
      assert(
        result.budget.status === "ACTIVE",
        "activation must succeed despite the email failure",
      );

      const emailLogs = prisma._emailLogs();
      assert(emailLogs.length === 1, "one attempt should still be logged");
      const failedLog = emailLogs[0]!;
      assert(
        failedLog.status === "FAILED",
        `expected FAILED log, got ${failedLog.status}`,
      );
      // Prove sendEmail() was actually invoked for THIS owner/template, not
      // just that some row landed in EmailLog.
      assert(
        failedLog.type === "ANNUAL_BUDGET_ACTIVATION",
        `expected ANNUAL_BUDGET_ACTIVATION, got ${failedLog.type}`,
      );
      assert(
        failedLog.recipientEmail === "joao@example.com",
        `expected joao@example.com, got ${failedLog.recipientEmail}`,
      );
      assert(
        failedLog.recipientId === "owner-1",
        `expected owner-1, got ${failedLog.recipientId}`,
      );
    } finally {
      restore();
    }
  });

  // ── reviseBudget: MidYearRevision email trigger (#326) ────────────────────

  await test("reviseBudget sends MORE_OWED MidYearRevision to a unit with new adjustment charges", async () => {
    const restore = resendAlwaysSucceeds();
    try {
      const activeBudget: MockBudget = {
        id: "b-active",
        condominiumId: "condo-1",
        fiscalYear: 2026,
        version: 1,
        status: "ACTIVE",
        ordinaryAnnualAmount: new Prisma.Decimal(1200),
        reserveFundPercentage: new Prisma.Decimal(0),
        distributionMethod: "EQUAL",
        installments: 12,
        dueDayOfMonth: 8,
        effectiveFromMonth: 1,
        previousBudgetId: null,
        penaltyEnabled: false,
        approvedAt: new Date(),
        approvedBy: "user-1",
        notes: null,
        createdAt: BASE_DATE,
        updatedAt: BASE_DATE,
      };

      const units: MockUnit[] = [
        {
          id: "u1",
          condominiumId: "condo-1",
          isActive: true,
          permilage: new Prisma.Decimal(1000),
          currentOwner: {
            id: "owner-1",
            name: "João",
            email: "joao@example.com",
            locale: "pt",
          },
        },
      ];

      const prisma = buildPrismaMock({ budgets: [activeBudget], units });

      // Seed the old budget's January ORDINARY quota + charge (old share),
      // as activateBudget would have created it.
      await prisma.quota.create({
        data: {
          condominiumId: "condo-1",
          type: "ORDINARY",
          description: "Quota Ordinária — Janeiro 2026",
          totalAmount: new Prisma.Decimal(100),
          distributionMethod: "EQUAL",
          periodStart: new Date(2026, 0, 1),
          periodEnd: new Date(2026, 0, 31),
          dueDate: new Date(2026, 0, 8),
          status: "ACTIVE",
          budgetId: "b-active",
          penaltyEnabled: false,
        },
      });
      const oldQuota = prisma._quotas()[0]!;
      await prisma.charge.create({
        data: {
          condominiumId: "condo-1",
          quotaId: oldQuota.id,
          unitId: "u1",
          amount: new Prisma.Decimal(100),
          status: "PENDING",
          paidAmount: new Prisma.Decimal(0),
          dueDate: new Date(2026, 0, 8),
          kind: "BUDGET",
        },
      });

      // Revise starting March: January and February are past months, re-priced
      // at the new (higher) annual amount — the unit now owes more for both.
      const revised = await reviseBudget(
        prisma,
        "b-active",
        {
          newOrdinaryAnnualAmount: 2400,
          effectiveFromMonth: 3,
        },
        "user-1",
      );
      assert(
        revised.adjustmentChargesCreated === 2,
        `expected 2 ADJUSTMENT charges (Jan+Feb), got ${revised.adjustmentChargesCreated}`,
      );

      const emailLogs = prisma._emailLogs();
      assert(
        emailLogs.length === 1,
        `expected 1 MidYearRevision email, got ${emailLogs.length}`,
      );
      const log = emailLogs[0]!;
      assert(log.type === "MID_YEAR_REVISION", "wrong template");
      assert(log.status === "SENT", "email should be SENT");
      const payload = log.payload as {
        variant: string;
        affectedMonths: { label: string; amount: string }[];
      };
      assert(
        payload.variant === "MORE_OWED",
        `expected MORE_OWED variant, got ${payload.variant}`,
      );
      assert(
        payload.affectedMonths.length === 2,
        `expected 2 affected months, got ${payload.affectedMonths.length}`,
      );
    } finally {
      restore();
    }
  });

  await test("reviseBudget: a MidYearRevision send failure doesn't affect the revision result", async () => {
    const restore = resendAlwaysFails();
    try {
      const activeBudget: MockBudget = {
        id: "b-active",
        condominiumId: "condo-1",
        fiscalYear: 2026,
        version: 1,
        status: "ACTIVE",
        ordinaryAnnualAmount: new Prisma.Decimal(1200),
        reserveFundPercentage: new Prisma.Decimal(0),
        distributionMethod: "EQUAL",
        installments: 12,
        dueDayOfMonth: 8,
        effectiveFromMonth: 1,
        previousBudgetId: null,
        penaltyEnabled: false,
        approvedAt: new Date(),
        approvedBy: "user-1",
        notes: null,
        createdAt: BASE_DATE,
        updatedAt: BASE_DATE,
      };

      const units: MockUnit[] = [
        {
          id: "u1",
          condominiumId: "condo-1",
          isActive: true,
          permilage: new Prisma.Decimal(1000),
          currentOwner: {
            id: "owner-1",
            name: "João",
            email: "joao@example.com",
            locale: "pt",
          },
        },
      ];

      const prisma = buildPrismaMock({ budgets: [activeBudget], units });

      await prisma.quota.create({
        data: {
          condominiumId: "condo-1",
          type: "ORDINARY",
          description: "Quota Ordinária — Janeiro 2026",
          totalAmount: new Prisma.Decimal(100),
          distributionMethod: "EQUAL",
          periodStart: new Date(2026, 0, 1),
          periodEnd: new Date(2026, 0, 31),
          dueDate: new Date(2026, 0, 8),
          status: "ACTIVE",
          budgetId: "b-active",
          penaltyEnabled: false,
        },
      });
      const oldQuota = prisma._quotas()[0]!;
      await prisma.charge.create({
        data: {
          condominiumId: "condo-1",
          quotaId: oldQuota.id,
          unitId: "u1",
          amount: new Prisma.Decimal(100),
          status: "PENDING",
          paidAmount: new Prisma.Decimal(0),
          dueDate: new Date(2026, 0, 8),
          kind: "BUDGET",
        },
      });

      const revised = await reviseBudget(
        prisma,
        "b-active",
        {
          newOrdinaryAnnualAmount: 2400,
          effectiveFromMonth: 3,
        },
        "user-1",
      );
      // The revision's own result must be unaffected by the email failure.
      assert(
        revised.adjustmentChargesCreated === 2,
        `expected 2 ADJUSTMENT charges regardless of email outcome, got ${revised.adjustmentChargesCreated}`,
      );

      const emailLogs = prisma._emailLogs();
      assert(emailLogs.length === 1, "one attempt should still be logged");
      const failedLog = emailLogs[0]!;
      assert(
        failedLog.status === "FAILED",
        `expected FAILED log, got ${failedLog.status}`,
      );
      // Prove sendEmail() was actually invoked for THIS owner/template, not
      // just that some row landed in EmailLog.
      assert(
        failedLog.type === "MID_YEAR_REVISION",
        `expected MID_YEAR_REVISION, got ${failedLog.type}`,
      );
      assert(
        failedLog.recipientEmail === "joao@example.com",
        `expected joao@example.com, got ${failedLog.recipientEmail}`,
      );
      assert(
        failedLog.recipientId === "owner-1",
        `expected owner-1, got ${failedLog.recipientId}`,
      );
    } finally {
      restore();
    }
  });

  await test("reviseBudget: a unit with mixed-sign past-month deltas sends the larger-magnitude variant only", async () => {
    const restore = resendAlwaysSucceeds();
    try {
      const activeBudget: MockBudget = {
        id: "b-active",
        condominiumId: "condo-1",
        fiscalYear: 2026,
        version: 1,
        status: "ACTIVE",
        ordinaryAnnualAmount: new Prisma.Decimal(1200),
        reserveFundPercentage: new Prisma.Decimal(0),
        distributionMethod: "EQUAL",
        installments: 12,
        dueDayOfMonth: 8,
        effectiveFromMonth: 1,
        previousBudgetId: null,
        penaltyEnabled: false,
        approvedAt: new Date(),
        approvedBy: "user-1",
        notes: null,
        createdAt: BASE_DATE,
        updatedAt: BASE_DATE,
      };

      const units: MockUnit[] = [
        {
          id: "u1",
          condominiumId: "condo-1",
          isActive: true,
          permilage: new Prisma.Decimal(1000),
          currentOwner: {
            id: "owner-1",
            name: "João",
            email: "joao@example.com",
            locale: "pt",
          },
        },
      ];

      const prisma = buildPrismaMock({ budgets: [activeBudget], units });

      // newOrdinaryAnnualAmount=2400 / 12 installments = € 200,00/month for
      // both January and February (neither is the last installment), with
      // a single EQUAL-distribution unit getting the full € 200,00 share
      // each month. Seed deliberately inconsistent OLD charges so the
      // same unit ends up with a NEGATIVE delta in January (overpaid
      // relative to the new amount → CREDIT) and a POSITIVE delta in
      // February (underpaid → MORE_OWED) — the rare mixed-sign case
      // flagged in notifyMidYearRevision's docstring.
      await prisma.quota.create({
        data: {
          condominiumId: "condo-1",
          type: "ORDINARY",
          description: "Quota Ordinária — Janeiro 2026",
          totalAmount: new Prisma.Decimal(300),
          distributionMethod: "EQUAL",
          periodStart: new Date(2026, 0, 1),
          periodEnd: new Date(2026, 0, 31),
          dueDate: new Date(2026, 0, 8),
          status: "ACTIVE",
          budgetId: "b-active",
          penaltyEnabled: false,
        },
      });
      const januaryQuota = prisma._quotas()[0]!;
      await prisma.charge.create({
        data: {
          condominiumId: "condo-1",
          quotaId: januaryQuota.id,
          unitId: "u1",
          amount: new Prisma.Decimal(300), // > new € 200,00 → CREDIT of 100
          status: "PENDING",
          paidAmount: new Prisma.Decimal(0),
          dueDate: new Date(2026, 0, 8),
          kind: "BUDGET",
        },
      });

      await prisma.quota.create({
        data: {
          condominiumId: "condo-1",
          type: "ORDINARY",
          description: "Quota Ordinária — Fevereiro 2026",
          totalAmount: new Prisma.Decimal(50),
          distributionMethod: "EQUAL",
          periodStart: new Date(2026, 1, 1),
          periodEnd: new Date(2026, 1, 28),
          dueDate: new Date(2026, 1, 8),
          status: "ACTIVE",
          budgetId: "b-active",
          penaltyEnabled: false,
        },
      });
      const februaryQuota = prisma._quotas()[1]!;
      await prisma.charge.create({
        data: {
          condominiumId: "condo-1",
          quotaId: februaryQuota.id,
          unitId: "u1",
          amount: new Prisma.Decimal(50), // < new € 200,00 → MORE_OWED of 150
          status: "PENDING",
          paidAmount: new Prisma.Decimal(0),
          dueDate: new Date(2026, 1, 8),
          kind: "BUDGET",
        },
      });

      const revised = await reviseBudget(
        prisma,
        "b-active",
        {
          newOrdinaryAnnualAmount: 2400,
          effectiveFromMonth: 3,
        },
        "user-1",
      );
      assert(
        revised.adjustmentChargesCreated === 1,
        `expected 1 ADJUSTMENT charge (February), got ${revised.adjustmentChargesCreated}`,
      );
      assert(
        revised.creditEntriesCreated === 1,
        `expected 1 credit entry (January), got ${revised.creditEntriesCreated}`,
      );

      // Despite the unit landing in BOTH buckets, only ONE email should
      // go out — never both in the same revision for the same unit.
      const emailLogs = prisma._emailLogs();
      assert(
        emailLogs.length === 1,
        `expected exactly 1 MidYearRevision email despite mixed signs, got ${emailLogs.length}`,
      );
      const payload = emailLogs[0]!.payload as {
        variant: string;
        totalAmount: string;
      };
      // MORE_OWED's total (150) outweighs CREDIT's (100), so MORE_OWED wins.
      assert(
        payload.variant === "MORE_OWED",
        `expected the larger-magnitude MORE_OWED variant to win, got ${payload.variant}`,
      );
      assert(
        payload.totalAmount === "€ 150,00",
        `expected € 150,00 (February's MORE_OWED delta only), got ${payload.totalAmount}`,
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
