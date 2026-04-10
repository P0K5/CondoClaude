/**
 * Unit tests for services/reserve-fund.service.ts
 *
 * These tests use a hand-rolled in-memory mock of the Prisma client so they
 * run without a real database and without any test framework installation.
 * Run with: `npx tsx services/__tests__/reserve-fund.service.test.ts`
 *
 * Each test function returns on pass, throws on failure.
 */

import { Prisma } from '@prisma/client';
import { getReserveFundStatus } from '../reserve-fund.service';
import type { PrismaClient } from '@prisma/client';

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
  isRecurring: boolean;
  createdAt: Date;
  updatedAt: Date;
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
): Partial<PrismaClient> {
  const condominium = {
    findUniqueOrThrow: async ({ where }: { where: { id: string } }) => {
      const condo = condominiums.find((c) => c.id === where.id);
      if (!condo) throw new Error('Condominium not found');
      return condo;
    },
  };

  const quota = {
    aggregate: async (params: unknown) => {
      const p = params as any;
      const relevantQuotas = quotas.filter((q) => {
        const typeMatch = !p.where.type || q.type === p.where.type;
        const condoMatch = q.condominiumId === p.where.condominiumId;
        const dateMatch = !p.where.periodStart || (q.periodStart >= p.where.periodStart.gte && q.periodEnd <= p.where.periodEnd.lte);
        return typeMatch && condoMatch && dateMatch;
      });
      const sum = relevantQuotas.reduce((acc, q) => acc.add(q.totalAmount), new Prisma.Decimal(0));
      return { _sum: { totalAmount: sum.isZero() ? null : sum } };
    },
    findMany: async (params: unknown) => {
      const p = params as any;
      let filtered = quotas.filter((q) => q.condominiumId === p.where.condominiumId);
      if (p.where.type) filtered = filtered.filter((q) => q.type === p.where.type);
      if (p.where.periodStart) filtered = filtered.filter((q) => q.periodStart >= p.where.periodStart.gte);
      if (p.where.periodEnd) filtered = filtered.filter((q) => q.periodEnd < p.where.periodEnd.lt);
      if (p.orderBy) {
        const orderField = Object.keys(p.orderBy)[0];
        const orderDir = p.orderBy[orderField];
        filtered.sort((a, b) => {
          const aVal = (a as any)[orderField];
          const bVal = (b as any)[orderField];
          return orderDir === 'desc'
            ? aVal > bVal ? -1 : aVal < bVal ? 1 : 0
            : aVal < bVal ? -1 : aVal > bVal ? 1 : 0;
        });
      }
      return filtered.map((q) => ({
        totalAmount: q.totalAmount,
        periodEnd: q.periodEnd,
      }));
    },
    findFirst: async (params: unknown) => {
      const p = params as any;
      let filtered = quotas.filter((q) => q.condominiumId === p.where.condominiumId);
      if (p.where.type) filtered = filtered.filter((q) => q.type === p.where.type);
      if (p.orderBy) {
        const orderField = Object.keys(p.orderBy)[0];
        const orderDir = p.orderBy[orderField];
        filtered.sort((a, b) => {
          const aVal = (a as any)[orderField];
          const bVal = (b as any)[orderField];
          return orderDir === 'desc'
            ? aVal > bVal ? -1 : aVal < bVal ? 1 : 0
            : aVal < bVal ? -1 : aVal > bVal ? 1 : 0;
        });
      }
      return filtered.length > 0 ? { totalAmount: filtered[0].totalAmount } : null;
    },
  };

  const charge = {
    aggregate: async (params: unknown) => {
      const p = params as any;
      const relevantCharges = charges.filter((c) => {
        const condoMatch = c.condominiumId === p.where.condominiumId;
        const statusMatch = !p.where.status || c.status === p.where.status;
        const quotaTypeMatch =
          !p.where.quota?.type ||
          quotas.find((q) => q.id === c.quotaId)?.type === p.where.quota.type;
        return condoMatch && statusMatch && quotaTypeMatch;
      });
      const sum = relevantCharges.reduce((acc, c) => acc.add(c.paidAmount), new Prisma.Decimal(0));
      return { _sum: { paidAmount: sum.isZero() ? null : sum } };
    },
  };

  return {
    condominium,
    quota,
    charge,
  } as any;
}

// ---------------------------------------------------------------------------
// Helper to create test data
// ---------------------------------------------------------------------------

const BASE_DATE = new Date('2026-01-01');
const CONDO_ID = 'condo-1';

function makeCondo(overrides: Partial<MockCondominium> = {}): MockCondominium {
  return {
    id: CONDO_ID,
    name: 'Test Condo',
    address: '123 Main St',
    nif: '123456789',
    iban: null,
    fiscalYear: 2026,
    reserveFundPercentage: new Prisma.Decimal(10),
    settings: {},
    createdAt: BASE_DATE,
    updatedAt: BASE_DATE,
    ...overrides,
  };
}

function makeQuota(
  overrides: Partial<MockQuota> & { id: string },
): MockQuota {
  return {
    condominiumId: CONDO_ID,
    type: 'ORDINARY',
    description: 'Test Quota',
    totalAmount: new Prisma.Decimal(1000),
    distributionMethod: 'BY_PERMILAGE',
    periodStart: new Date('2026-01-01'),
    periodEnd: new Date('2026-01-31'),
    dueDate: new Date('2026-02-15'),
    isRecurring: false,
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
    quotaId: 'quota-1',
    unitId: 'unit-1',
    amount: new Prisma.Decimal(100),
    status: 'PENDING',
    paidAmount: new Prisma.Decimal(0),
    paidAt: null,
    dueDate: new Date('2026-02-15'),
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
  const reserve1 = makeQuota({ id: 'rf-1', type: 'RESERVE_FUND', totalAmount: new Prisma.Decimal(500) });
  const charge1 = makeCharge({ id: 'charge-1', quotaId: 'rf-1', status: 'PAID', paidAmount: new Prisma.Decimal(500) });
  const charge2 = makeCharge({ id: 'charge-2', quotaId: 'rf-1', status: 'PENDING', paidAmount: new Prisma.Decimal(0) });

  const prisma = createMockPrisma([condo], [reserve1], [charge1, charge2]);
  const status = await getReserveFundStatus(prisma as PrismaClient, CONDO_ID);

  if (!status.currentBalance.equals(new Prisma.Decimal(500))) {
    throw new Error(
      `Expected currentBalance 500, got ${status.currentBalance}`,
    );
  }

  console.log('✓ testBalanceCalculation passed');
}

async function testMinimumRequired() {
  const condo = makeCondo();
  const ordinary1 = makeQuota({ id: 'ord-1', type: 'ORDINARY', totalAmount: new Prisma.Decimal(1000) });
  const ordinary2 = makeQuota({ id: 'ord-2', type: 'ORDINARY', totalAmount: new Prisma.Decimal(2000) });
  const reserve1 = makeQuota({ id: 'rf-1', type: 'RESERVE_FUND', totalAmount: new Prisma.Decimal(100) });

  const prisma = createMockPrisma([condo], [ordinary1, ordinary2, reserve1], []);
  const status = await getReserveFundStatus(prisma as PrismaClient, CONDO_ID);

  // 10% of (1000 + 2000) = 300
  const expected = new Prisma.Decimal(300);
  if (!status.minimumRequired.equals(expected)) {
    throw new Error(
      `Expected minimumRequired ${expected}, got ${status.minimumRequired}`,
    );
  }

  console.log('✓ testMinimumRequired passed');
}

async function testCompliance() {
  const condo = makeCondo();
  const ordinary = makeQuota({ id: 'ord-1', type: 'ORDINARY', totalAmount: new Prisma.Decimal(1000) });
  const reserve = makeQuota({ id: 'rf-1', type: 'RESERVE_FUND', totalAmount: new Prisma.Decimal(150) });
  const charge = makeCharge({ id: 'c1', quotaId: 'rf-1', status: 'PAID', paidAmount: new Prisma.Decimal(150) });

  const prisma = createMockPrisma([condo], [ordinary, reserve], [charge]);
  const status = await getReserveFundStatus(prisma as PrismaClient, CONDO_ID);

  // Balance: 150, Minimum: 100 (10% of 1000) -> Compliant
  if (!status.isCompliant) {
    throw new Error('Expected isCompliant true');
  }

  console.log('✓ testCompliance passed');
}

async function testNonCompliance() {
  const condo = makeCondo();
  const ordinary = makeQuota({ id: 'ord-1', type: 'ORDINARY', totalAmount: new Prisma.Decimal(1000) });
  const reserve = makeQuota({ id: 'rf-1', type: 'RESERVE_FUND', totalAmount: new Prisma.Decimal(50) });
  const charge = makeCharge({ id: 'c1', quotaId: 'rf-1', status: 'PAID', paidAmount: new Prisma.Decimal(50) });

  const prisma = createMockPrisma([condo], [ordinary, reserve], [charge]);
  const status = await getReserveFundStatus(prisma as PrismaClient, CONDO_ID);

  // Balance: 50, Minimum: 100 (10% of 1000) -> Not compliant
  if (status.isCompliant) {
    throw new Error('Expected isCompliant false');
  }

  console.log('✓ testNonCompliance passed');
}

async function testMonthlyContribution() {
  const condo = makeCondo();
  const reserve = makeQuota({
    id: 'rf-1',
    type: 'RESERVE_FUND',
    totalAmount: new Prisma.Decimal(500),
    periodEnd: new Date('2026-01-31'),
  });

  const prisma = createMockPrisma([condo], [reserve], []);
  const status = await getReserveFundStatus(prisma as PrismaClient, CONDO_ID);

  if (!status.monthlyContribution.equals(new Prisma.Decimal(500))) {
    throw new Error(
      `Expected monthlyContribution 500, got ${status.monthlyContribution}`,
    );
  }

  console.log('✓ testMonthlyContribution passed');
}

async function testMonthlyHistory() {
  const condo = makeCondo();
  const reserve1 = makeQuota({
    id: 'rf-1',
    type: 'RESERVE_FUND',
    totalAmount: new Prisma.Decimal(100),
    periodStart: new Date('2025-12-01'),
    periodEnd: new Date('2025-12-31'),
  });
  const reserve2 = makeQuota({
    id: 'rf-2',
    type: 'RESERVE_FUND',
    totalAmount: new Prisma.Decimal(200),
    periodStart: new Date('2026-01-01'),
    periodEnd: new Date('2026-01-31'),
  });

  const prisma = createMockPrisma([condo], [reserve1, reserve2], []);
  const status = await getReserveFundStatus(prisma as PrismaClient, CONDO_ID);

  // Should have 12 months of history
  if (status.monthlyHistory.length !== 12) {
    throw new Error(`Expected 12 months, got ${status.monthlyHistory.length}`);
  }

  // Most recent month should have 200
  const lastEntry = status.monthlyHistory[status.monthlyHistory.length - 1];
  if (!lastEntry.amount.equals(new Prisma.Decimal(200))) {
    throw new Error(
      `Expected last month to be 200, got ${lastEntry.amount}`,
    );
  }

  console.log('✓ testMonthlyHistory passed');
}

// ---------------------------------------------------------------------------
// Run all tests
// ---------------------------------------------------------------------------

async function runAllTests() {
  try {
    await testBalanceCalculation();
    await testMinimumRequired();
    await testCompliance();
    await testNonCompliance();
    await testMonthlyContribution();
    await testMonthlyHistory();

    console.log('\n✅ All reserve fund tests passed!');
    process.exit(0);
  } catch (error) {
    console.error('\n❌ Test failed:', error);
    process.exit(1);
  }
}

runAllTests();
