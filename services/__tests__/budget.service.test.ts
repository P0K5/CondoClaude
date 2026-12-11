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
import {
  computeMonthlyInstallment,
  lastDayOfMonth,
  clampDayToMonth,
  createBudgetDraft,
  getActiveBudget,
  listBudgets,
  deleteBudgetDraft,
  activateBudget,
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

type MockUnit = {
  id: string;
  condominiumId: string;
  isActive: boolean;
  permilage: Prisma.Decimal;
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
  } = {},
) {
  const budgets: MockBudget[] = opts.budgets ? [...opts.budgets] : [];
  const units: MockUnit[] = opts.units ? [...opts.units] : [];
  const quotas: MockQuota[] = [];
  const charges: MockCharge[] = [];
  const auditLogs: MockAuditLog[] = [];
  const rfPct = opts.condominiumReserveFundPct ?? new Prisma.Decimal(10);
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
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      return fn(mock);
    },
    // Expose internals for assertions
    _budgets: () => budgets,
    _quotas: () => quotas,
    _charges: () => charges,
    _auditLogs: () => auditLogs,
  };

  return mock as unknown as PrismaClient & {
    _budgets: () => MockBudget[];
    _quotas: () => MockQuota[];
    _charges: () => MockCharge[];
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

  // ── Summary ──────────────────────────────────────────────────────────────

  console.log(`\n${"─".repeat(50)}`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Unexpected test runner error:", err);
  process.exit(1);
});
