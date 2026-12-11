/**
 * Unit tests for services/reserve-fund.service.ts
 *
 * These tests use a hand-rolled in-memory mock of the Prisma client so they
 * run without a real database and without any test framework installation.
 * Run with: `npx tsx services/__tests__/reserve-fund.service.test.ts`
 *
 * Each test function returns on pass, throws on failure.
 */

import { Prisma } from "@prisma/client";
import { getReserveFundStatus } from "../reserve-fund.service";
import type { PrismaClient } from "@prisma/client";

// ---------------------------------------------------------------------------
// Minimal in-memory mock types
// ---------------------------------------------------------------------------

type MockCondominium = {
  id: string;
  name: string;
  address: string;
  nif: string;
  iban: string | null;
  fiscalYear: number;
  reserveFundPercentage: Prisma.Decimal;
  settings: unknown;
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
  createdAt: Date;
  updatedAt: Date;
};

type MockAnnualBudget = {
  id: string;
  condominiumId: string;
  fiscalYear: number;
  status: string;
  reserveFundPercentage: Prisma.Decimal;
};

type MockCharge = {
  id: string;
  condominiumId: string;
  quotaId: string;
  unitId: string;
  amount: Prisma.Decimal;
  status: string;
  paidAmount: Prisma.Decimal;
  paidAt: Date | null;
  dueDate: Date;
  createdAt: Date;
  updatedAt: Date;
};

// ---------------------------------------------------------------------------
// In-memory Prisma mock for reserve fund service
// ---------------------------------------------------------------------------

function createMockPrisma(
  condominiums: MockCondominium[],
  quotas: MockQuota[],
  charges: MockCharge[],
  annualBudgets: MockAnnualBudget[] = [],
): Partial<PrismaClient> {
  const condominium = {
    findUniqueOrThrow: async ({ where }: { where: { id: string } }) => {
      const condo = condominiums.find((c) => c.id === where.id);
      if (!condo) throw new Error("Condominium not found");
      return condo;
    },
  };

  const quota = {
    aggregate: async (params: unknown) => {
      const p = params as Record<string, unknown>;
      const w = (p.where ?? {}) as Record<string, unknown>;
      const relevantQuotas = quotas.filter((q) => {
        const typeMatch = !w["type"] || q.type === w["type"];
        const condoMatch = q.condominiumId === w["condominiumId"];
        const periodStart = w["periodStart"] as Record<string, unknown>;
        const periodEnd = w["periodEnd"] as Record<string, unknown>;
        const dateMatch =
          !w["periodStart"] ||
          (q.periodStart >= (periodStart["gte"] as Date) &&
            q.periodEnd <= (periodEnd["lte"] as Date));
        return typeMatch && condoMatch && dateMatch;
      });
      const sum = relevantQuotas.reduce(
        (acc, q) => acc.add(q.totalAmount),
        new Prisma.Decimal(0),
      );
      return { _sum: { totalAmount: sum.isZero() ? null : sum } };
    },
    findMany: async (params: unknown) => {
      const p = params as Record<string, unknown>;
      const w = (p.where ?? {}) as Record<string, unknown>;
      let filtered = quotas.filter(
        (q) => q.condominiumId === w["condominiumId"],
      );
      if (w["type"]) filtered = filtered.filter((q) => q.type === w["type"]);
      const periodStart = w["periodStart"] as Record<string, unknown>;
      const periodEnd = w["periodEnd"] as Record<string, unknown>;
      if (w["periodStart"])
        filtered = filtered.filter(
          (q) => q.periodStart >= (periodStart["gte"] as Date),
        );
      if (w["periodEnd"])
        filtered = filtered.filter(
          (q) => q.periodEnd < (periodEnd["lt"] as Date),
        );
      if (p.orderBy) {
        const orderByObj = p.orderBy as Record<string, unknown>;
        const orderField = Object.keys(orderByObj)[0];
        if (!orderField) throw new Error("orderField is required");
        const orderDir = orderByObj[orderField];
        filtered.sort((a, b) => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const aVal = (a as Record<string, unknown>)[orderField] as any;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const bVal = (b as Record<string, unknown>)[orderField] as any;
          return orderDir === "desc"
            ? aVal > bVal
              ? -1
              : aVal < bVal
                ? 1
                : 0
            : aVal < bVal
              ? -1
              : aVal > bVal
                ? 1
                : 0;
        });
      }
      return filtered.map((q) => ({
        totalAmount: q.totalAmount,
        periodEnd: q.periodEnd,
      }));
    },
    findFirst: async (params: unknown) => {
      const p = params as Record<string, unknown>;
      const w = (p.where ?? {}) as Record<string, unknown>;
      let filtered = quotas.filter(
        (q) => q.condominiumId === w["condominiumId"],
      );
      if (w["type"]) filtered = filtered.filter((q) => q.type === w["type"]);
      if (p.orderBy) {
        const orderByObj = p.orderBy as Record<string, unknown>;
        const orderField = Object.keys(orderByObj)[0];
        if (!orderField) throw new Error("orderField is required");
        const orderDir = orderByObj[orderField];
        filtered.sort((a, b) => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const aVal = (a as Record<string, unknown>)[orderField] as any;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const bVal = (b as Record<string, unknown>)[orderField] as any;
          return orderDir === "desc"
            ? aVal > bVal
              ? -1
              : aVal < bVal
                ? 1
                : 0
            : aVal < bVal
              ? -1
              : aVal > bVal
                ? 1
                : 0;
        });
      }
      return filtered.length > 0
        ? { totalAmount: filtered[0]!.totalAmount }
        : null;
    },
  };

  const charge = {
    aggregate: async (params: unknown) => {
      const p = params as Record<string, unknown>;
      const w = (p.where ?? {}) as Record<string, unknown>;
      const relevantCharges = charges.filter((c) => {
        const condoMatch = c.condominiumId === w["condominiumId"];
        const statusMatch = !w["status"] || c.status === w["status"];
        const quotaObj = w["quota"] as Record<string, unknown>;
        const quotaTypeMatch =
          !w["quota"] ||
          !quotaObj["type"] ||
          quotas.find((q) => q.id === c.quotaId)?.type === quotaObj["type"];
        return condoMatch && statusMatch && quotaTypeMatch;
      });
      const sum = relevantCharges.reduce(
        (acc, c) => acc.add(c.paidAmount),
        new Prisma.Decimal(0),
      );
      return { _sum: { paidAmount: sum.isZero() ? null : sum } };
    },
  };

  const annualBudget = {
    findFirst: async (params: unknown) => {
      const p = params as Record<string, unknown>;
      const w = (p.where ?? {}) as Record<string, unknown>;
      const matched = annualBudgets.filter((b) => {
        if (w["condominiumId"] && b.condominiumId !== w["condominiumId"])
          return false;
        if (w["fiscalYear"] && b.fiscalYear !== w["fiscalYear"]) return false;
        if (w["status"] && b.status !== w["status"]) return false;
        return true;
      });
      return matched.length > 0 ? matched[0]! : null;
    },
  };

  return {
    condominium,
    quota,
    charge,
    annualBudget,
  } as unknown as Partial<PrismaClient>;
}

// ---------------------------------------------------------------------------
// Helper to create test data
// ---------------------------------------------------------------------------

const BASE_DATE = new Date("2026-01-01");
const CONDO_ID = "condo-1";

function makeCondo(overrides: Partial<MockCondominium> = {}): MockCondominium {
  return {
    id: CONDO_ID,
    name: "Test Condo",
    address: "123 Main St",
    nif: "123456789",
    iban: null,
    fiscalYear: 2026,
    reserveFundPercentage: new Prisma.Decimal(10),
    settings: {},
    createdAt: BASE_DATE,
    updatedAt: BASE_DATE,
    ...overrides,
  };
}

function makeQuota(overrides: Partial<MockQuota> & { id: string }): MockQuota {
  return {
    condominiumId: CONDO_ID,
    type: "ORDINARY",
    description: "Test Quota",
    totalAmount: new Prisma.Decimal(1000),
    distributionMethod: "BY_PERMILAGE",
    periodStart: new Date("2026-01-01"),
    periodEnd: new Date("2026-01-31"),
    dueDate: new Date("2026-02-15"),
    createdAt: BASE_DATE,
    updatedAt: BASE_DATE,
    ...overrides,
  };
}

function makeCharge(
  overrides: Partial<MockCharge> & { id: string },
): MockCharge {
  return {
    condominiumId: CONDO_ID,
    quotaId: "quota-1",
    unitId: "unit-1",
    amount: new Prisma.Decimal(100),
    status: "PENDING",
    paidAmount: new Prisma.Decimal(0),
    paidAt: null,
    dueDate: new Date("2026-02-15"),
    createdAt: BASE_DATE,
    updatedAt: BASE_DATE,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

async function testBalanceCalculation() {
  const condo = makeCondo();
  const reserve1 = makeQuota({
    id: "rf-1",
    type: "RESERVE_FUND",
    totalAmount: new Prisma.Decimal(500),
  });
  const charge1 = makeCharge({
    id: "charge-1",
    quotaId: "rf-1",
    status: "PAID",
    paidAmount: new Prisma.Decimal(500),
  });
  const charge2 = makeCharge({
    id: "charge-2",
    quotaId: "rf-1",
    status: "PENDING",
    paidAmount: new Prisma.Decimal(0),
  });

  const prisma = createMockPrisma([condo], [reserve1], [charge1, charge2]);
  const status = await getReserveFundStatus(prisma as PrismaClient, CONDO_ID);

  if (!status.currentBalance.equals(new Prisma.Decimal(500))) {
    throw new Error(
      `Expected currentBalance 500, got ${status.currentBalance}`,
    );
  }

  console.log("✓ testBalanceCalculation passed");
}

async function testMinimumRequired() {
  const condo = makeCondo();
  const ordinary1 = makeQuota({
    id: "ord-1",
    type: "ORDINARY",
    totalAmount: new Prisma.Decimal(1000),
  });
  const ordinary2 = makeQuota({
    id: "ord-2",
    type: "ORDINARY",
    totalAmount: new Prisma.Decimal(2000),
  });
  const reserve1 = makeQuota({
    id: "rf-1",
    type: "RESERVE_FUND",
    totalAmount: new Prisma.Decimal(100),
  });

  const prisma = createMockPrisma(
    [condo],
    [ordinary1, ordinary2, reserve1],
    [],
  );
  const status = await getReserveFundStatus(prisma as PrismaClient, CONDO_ID);

  // 10% of (1000 + 2000) = 300
  const expected = new Prisma.Decimal(300);
  if (!status.minimumRequired.equals(expected)) {
    throw new Error(
      `Expected minimumRequired ${expected}, got ${status.minimumRequired}`,
    );
  }

  console.log("✓ testMinimumRequired passed");
}

async function testCompliance() {
  const condo = makeCondo();
  const ordinary = makeQuota({
    id: "ord-1",
    type: "ORDINARY",
    totalAmount: new Prisma.Decimal(1000),
  });
  const reserve = makeQuota({
    id: "rf-1",
    type: "RESERVE_FUND",
    totalAmount: new Prisma.Decimal(150),
  });
  const charge = makeCharge({
    id: "c1",
    quotaId: "rf-1",
    status: "PAID",
    paidAmount: new Prisma.Decimal(150),
  });

  const prisma = createMockPrisma([condo], [ordinary, reserve], [charge]);
  const status = await getReserveFundStatus(prisma as PrismaClient, CONDO_ID);

  // Balance: 150, Minimum: 100 (10% of 1000) -> Compliant
  if (!status.isCompliant) {
    throw new Error("Expected isCompliant true");
  }

  console.log("✓ testCompliance passed");
}

async function testNonCompliance() {
  const condo = makeCondo();
  const ordinary = makeQuota({
    id: "ord-1",
    type: "ORDINARY",
    totalAmount: new Prisma.Decimal(1000),
  });
  const reserve = makeQuota({
    id: "rf-1",
    type: "RESERVE_FUND",
    totalAmount: new Prisma.Decimal(50),
  });
  const charge = makeCharge({
    id: "c1",
    quotaId: "rf-1",
    status: "PAID",
    paidAmount: new Prisma.Decimal(50),
  });

  const prisma = createMockPrisma([condo], [ordinary, reserve], [charge]);
  const status = await getReserveFundStatus(prisma as PrismaClient, CONDO_ID);

  // Balance: 50, Minimum: 100 (10% of 1000) -> Not compliant
  if (status.isCompliant) {
    throw new Error("Expected isCompliant false");
  }

  console.log("✓ testNonCompliance passed");
}

async function testMonthlyContribution() {
  const condo = makeCondo();
  const reserve = makeQuota({
    id: "rf-1",
    type: "RESERVE_FUND",
    totalAmount: new Prisma.Decimal(500),
    periodEnd: new Date("2026-01-31"),
  });

  const prisma = createMockPrisma([condo], [reserve], []);
  const status = await getReserveFundStatus(prisma as PrismaClient, CONDO_ID);

  if (!status.monthlyContribution.equals(new Prisma.Decimal(500))) {
    throw new Error(
      `Expected monthlyContribution 500, got ${status.monthlyContribution}`,
    );
  }

  console.log("✓ testMonthlyContribution passed");
}

async function testMonthlyHistory() {
  const condo = makeCondo();
  const reserve1 = makeQuota({
    id: "rf-1",
    type: "RESERVE_FUND",
    totalAmount: new Prisma.Decimal(100),
    periodStart: new Date("2025-12-01"),
    periodEnd: new Date("2025-12-31"),
  });
  const reserve2 = makeQuota({
    id: "rf-2",
    type: "RESERVE_FUND",
    totalAmount: new Prisma.Decimal(200),
    periodStart: new Date("2026-01-01"),
    periodEnd: new Date("2026-01-31"),
  });

  const prisma = createMockPrisma([condo], [reserve1, reserve2], []);
  const status = await getReserveFundStatus(prisma as PrismaClient, CONDO_ID);

  // Should have 12 months of history
  if (status.monthlyHistory.length !== 12) {
    throw new Error(`Expected 12 months, got ${status.monthlyHistory.length}`);
  }

  // Most recent month should have 200
  const lastEntry = status.monthlyHistory[status.monthlyHistory.length - 1];
  if (!lastEntry) throw new Error("monthlyHistory is empty");
  if (!lastEntry.amount.equals(new Prisma.Decimal(200))) {
    throw new Error(`Expected last month to be 200, got ${lastEntry.amount}`);
  }

  console.log("✓ testMonthlyHistory passed");
}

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
// Run all tests
// ---------------------------------------------------------------------------

async function runAllTests() {
  console.log("\nRunning reserve-fund.service tests...\n");

  // Wrap legacy tests in the standard runner
  await test("balance calculation", () => testBalanceCalculation());
  await test("minimum required", () => testMinimumRequired());
  await test("compliance check (compliant)", () => testCompliance());
  await test("non-compliance check", () => testNonCompliance());
  await test("monthly contribution", () => testMonthlyContribution());
  await test("monthly history (12 months)", () => testMonthlyHistory());

  // ── new tests: budget integration ─────────────────────────────────────────

  await test("getReserveFundStatus uses active budget reserveFundPercentage when budget exists", async () => {
    const condo = makeCondo({ reserveFundPercentage: new Prisma.Decimal(5) });
    const ordinary = makeQuota({
      id: "ord-1",
      type: "ORDINARY",
      totalAmount: new Prisma.Decimal(1000),
    });
    // Active budget overrides condo's 5% with 20%
    const budget: MockAnnualBudget = {
      id: "budget-1",
      condominiumId: CONDO_ID,
      fiscalYear: 2026,
      status: "ACTIVE",
      reserveFundPercentage: new Prisma.Decimal(20),
    };

    const prisma = createMockPrisma([condo], [ordinary], [], [budget]);
    const status = await getReserveFundStatus(prisma as PrismaClient, CONDO_ID);

    // Should use budget's 20% of 1000 = 200
    const expected = new Prisma.Decimal(200);
    assert(
      status.minimumRequired.equals(expected),
      `Expected minimumRequired ${expected}, got ${status.minimumRequired} (should use budget's 20%, not condo's 5%)`,
    );
  });

  await test("getReserveFundStatus falls back to condo.reserveFundPercentage when no active budget", async () => {
    const condo = makeCondo({ reserveFundPercentage: new Prisma.Decimal(15) });
    const ordinary = makeQuota({
      id: "ord-1",
      type: "ORDINARY",
      totalAmount: new Prisma.Decimal(1000),
    });

    // No budgets
    const prisma = createMockPrisma([condo], [ordinary], [], []);
    const status = await getReserveFundStatus(prisma as PrismaClient, CONDO_ID);

    // Should use condo's 15% of 1000 = 150
    const expected = new Prisma.Decimal(150);
    assert(
      status.minimumRequired.equals(expected),
      `Expected minimumRequired ${expected}, got ${status.minimumRequired} (should use condo's 15%)`,
    );
  });

  await test("getReserveFundStatus returns reserveFundPercentage field", async () => {
    const condo = makeCondo({ reserveFundPercentage: new Prisma.Decimal(10) });
    const budget: MockAnnualBudget = {
      id: "budget-1",
      condominiumId: CONDO_ID,
      fiscalYear: 2026,
      status: "ACTIVE",
      reserveFundPercentage: new Prisma.Decimal(12),
    };

    const prisma = createMockPrisma([condo], [], [], [budget]);
    const status = await getReserveFundStatus(prisma as PrismaClient, CONDO_ID);

    // The returned reserveFundPercentage should match the active budget's value
    assert(
      status.reserveFundPercentage.equals(new Prisma.Decimal(12)),
      `Expected reserveFundPercentage 12, got ${status.reserveFundPercentage}`,
    );
  });

  console.log(`\n${"─".repeat(50)}`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

runAllTests();
