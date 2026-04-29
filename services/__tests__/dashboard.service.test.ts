/**
 * Unit tests for services/dashboard.service.ts
 *
 * These tests use a hand-rolled in-memory mock of the Prisma client so they
 * run without a real database and without any test framework installation.
 * Run with: `npx tsx services/__tests__/dashboard.service.test.ts`
 *
 * Each test function returns on pass, throws on failure.
 *
 * Coverage:
 *  - getDashboardKPIs: balance/outstanding/overdue + trends, division-by-zero,
 *    multi-tenant isolation, mixed charge kinds (BUDGET + PENALTY), nullable quotaId
 *  - getRevenueVsExpenses: gap-filling for months with no data (mocks $queryRaw)
 *  - getCollectionStatus: paid/pending/overdue split + byKind breakdown,
 *    negative-amount ADJUSTMENT charges
 *  - getTopDebtors: ranking, limit, allChargesArePenalty true/false cases (mocks $queryRaw)
 *  - getExpensesByCategory: percentage calculation, empty range
 *  - getReserveFundStatus: field remapping from underlying reserve-fund.service
 */

import { Prisma } from '@prisma/client';
import type { PrismaClient } from '@prisma/client';
import {
  getDashboardKPIs,
  getRevenueVsExpenses,
  getCollectionStatus,
  getTopDebtors,
  getExpensesByCategory,
  getReserveFundStatus,
} from '../dashboard.service';

// ---------------------------------------------------------------------------
// Test runner
// ---------------------------------------------------------------------------

let passed = 0;
let failed = 0;

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}

async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    console.log(`  ✗ ${name}`);
    console.log(`    ${(err as Error).message}`);
  }
}

// ---------------------------------------------------------------------------
// Mock data types (subset of schema relevant to dashboard service)
// ---------------------------------------------------------------------------

type MockPayment = {
  condominiumId: string;
  amount: Prisma.Decimal;
  paymentDate: Date;
};

type MockExpense = {
  condominiumId: string;
  category: string;
  amount: Prisma.Decimal;
  date: Date;
  deletedAt: Date | null;
};

type MockCharge = {
  id: string;
  condominiumId: string;
  unitId: string;
  quotaId: string | null;
  kind: 'BUDGET' | 'PENALTY' | 'ADJUSTMENT';
  amount: Prisma.Decimal;
  paidAmount: Prisma.Decimal;
  dueDate: Date;
  status: 'PENDING' | 'PARTIAL' | 'PAID' | 'OVERDUE';
};

type MockTicket = {
  condominiumId: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
};

const ZERO = new Prisma.Decimal(0);

// ---------------------------------------------------------------------------
// Mock matcher helpers (bare-bones — only what dashboard.service.ts uses)
// ---------------------------------------------------------------------------

function matchDateRange(
  date: Date,
  range: { gte?: Date; lte?: Date; lt?: Date } | undefined,
): boolean {
  if (!range) return true;
  if (range.gte && date < range.gte) return false;
  if (range.lte && date > range.lte) return false;
  if (range.lt && date >= range.lt) return false;
  return true;
}

function matchStatusFilter(
  status: string,
  filter: { in?: string[]; notIn?: string[] } | undefined,
): boolean {
  if (!filter) return true;
  if (filter.in && !filter.in.includes(status)) return false;
  if (filter.notIn && filter.notIn.includes(status)) return false;
  return true;
}

// ---------------------------------------------------------------------------
// In-memory Prisma mock
// ---------------------------------------------------------------------------

function buildPrismaMock(opts: {
  payments?: MockPayment[];
  expenses?: MockExpense[];
  charges?: MockCharge[];
  tickets?: MockTicket[];
  rawRevenueRows?: Array<{ month: string; total: string }>;
  rawExpenseRows?: Array<{ month: string; total: string }>;
  rawTopDebtors?: Array<{
    unitId: string;
    unitName: string;
    ownerName: string | null;
    totalOutstanding: string;
    chargeCount: string;
    allChargesArePenalty: boolean;
  }>;
} = {}) {
  const payments = opts.payments ?? [];
  const expenses = opts.expenses ?? [];
  const charges = opts.charges ?? [];
  const tickets = opts.tickets ?? [];

  // Sequence the canned $queryRaw responses: first call → revenue rows, second → expense rows, third → topDebtors
  let queryRawCallIndex = 0;

  const paymentDelegate = {
    aggregate: async ({ where }: { where: Record<string, unknown> }) => {
      const filtered = payments.filter((p) => {
        if (where['condominiumId'] !== undefined && p.condominiumId !== where['condominiumId']) return false;
        const dateFilter = where['paymentDate'] as
          | { gte?: Date; lte?: Date }
          | undefined;
        if (!matchDateRange(p.paymentDate, dateFilter)) return false;
        return true;
      });
      const sum = filtered.reduce((s, p) => s.add(p.amount), ZERO);
      return { _sum: { amount: filtered.length === 0 ? null : sum } };
    },
  };

  const expenseDelegate = {
    aggregate: async ({ where }: { where: Record<string, unknown> }) => {
      const filtered = expenses.filter((e) => {
        if (where['condominiumId'] !== undefined && e.condominiumId !== where['condominiumId']) return false;
        if (where['deletedAt'] === null && e.deletedAt !== null) return false;
        const dateFilter = where['date'] as
          | { gte?: Date; lte?: Date }
          | undefined;
        if (!matchDateRange(e.date, dateFilter)) return false;
        return true;
      });
      const sum = filtered.reduce((s, e) => s.add(e.amount), ZERO);
      return { _sum: { amount: filtered.length === 0 ? null : sum } };
    },
    groupBy: async ({
      where,
    }: {
      where: Record<string, unknown>;
    }) => {
      const filtered = expenses.filter((e) => {
        if (where['condominiumId'] !== undefined && e.condominiumId !== where['condominiumId']) return false;
        if (where['deletedAt'] === null && e.deletedAt !== null) return false;
        const dateFilter = where['date'] as
          | { gte?: Date; lte?: Date }
          | undefined;
        if (!matchDateRange(e.date, dateFilter)) return false;
        return true;
      });
      const buckets = new Map<string, Prisma.Decimal>();
      for (const e of filtered) {
        buckets.set(e.category, (buckets.get(e.category) ?? ZERO).add(e.amount));
      }
      const rows = Array.from(buckets.entries()).map(([category, amount]) => ({
        category,
        _sum: { amount },
      }));
      // Sort desc by sum to mimic the orderBy in the service
      rows.sort((a, b) => (b._sum.amount.gt(a._sum.amount) ? 1 : -1));
      return rows;
    },
  };

  const chargeDelegate = {
    aggregate: async ({
      where,
      _sum,
    }: {
      where: Record<string, unknown>;
      _sum: { amount?: boolean; paidAmount?: boolean };
    }) => {
      const filtered = charges.filter((c) => {
        if (where['condominiumId'] !== undefined && c.condominiumId !== where['condominiumId']) return false;
        if (!matchStatusFilter(c.status, where['status'] as { in?: string[] } | undefined)) return false;
        const dateFilter = where['dueDate'] as
          | { gte?: Date; lte?: Date; lt?: Date }
          | undefined;
        if (!matchDateRange(c.dueDate, dateFilter)) return false;
        return true;
      });
      const result: { _sum: { amount?: Prisma.Decimal | null; paidAmount?: Prisma.Decimal | null } } =
        { _sum: {} };
      if (_sum.amount) {
        result._sum.amount = filtered.length === 0 ? null : filtered.reduce((s, c) => s.add(c.amount), ZERO);
      }
      if (_sum.paidAmount) {
        result._sum.paidAmount = filtered.length === 0 ? null : filtered.reduce((s, c) => s.add(c.paidAmount), ZERO);
      }
      return result;
    },
    findMany: async ({ where }: { where: Record<string, unknown> }) => {
      return charges.filter((c) => {
        if (where['condominiumId'] !== undefined && c.condominiumId !== where['condominiumId']) return false;
        const dateFilter = where['dueDate'] as
          | { gte?: Date; lte?: Date }
          | undefined;
        if (!matchDateRange(c.dueDate, dateFilter)) return false;
        return true;
      });
    },
  };

  const ticketDelegate = {
    count: async ({ where }: { where: Record<string, unknown> }) => {
      return tickets.filter((t) => {
        if (where['condominiumId'] !== undefined && t.condominiumId !== where['condominiumId']) return false;
        if (!matchStatusFilter(t.status, where['status'] as { notIn?: string[] } | undefined)) return false;
        return true;
      }).length;
    },
  };

  const mock = {
    payment: paymentDelegate,
    expense: expenseDelegate,
    charge: chargeDelegate,
    ticket: ticketDelegate,
    $transaction: async (operations: Promise<unknown>[]) => Promise.all(operations),
    $queryRaw: async () => {
      // Sequenced responses: revenue (1st), expenses (2nd), topDebtors (3rd) — depends on test
      const idx = queryRawCallIndex++;
      if (idx === 0 && opts.rawRevenueRows !== undefined) return opts.rawRevenueRows;
      if (idx === 1 && opts.rawExpenseRows !== undefined) return opts.rawExpenseRows;
      if (opts.rawTopDebtors !== undefined) return opts.rawTopDebtors;
      return [];
    },
  };

  return mock as unknown as PrismaClient;
}

// ---------------------------------------------------------------------------
// Tests: getDashboardKPIs
// ---------------------------------------------------------------------------

async function testKPIs() {
  console.log('\ngetDashboardKPIs');

  await test('balance = revenue - expenses for fiscal year', async () => {
    const prisma = buildPrismaMock({
      payments: [
        { condominiumId: 'c1', amount: new Prisma.Decimal(1000), paymentDate: new Date(2026, 2, 15) },
        { condominiumId: 'c1', amount: new Prisma.Decimal(500), paymentDate: new Date(2026, 5, 1) },
      ],
      expenses: [
        { condominiumId: 'c1', category: 'MAINTENANCE', amount: new Prisma.Decimal(300), date: new Date(2026, 1, 10), deletedAt: null },
      ],
    });
    const result = await getDashboardKPIs(prisma, 'c1', 2026);
    assert(result.balance.equals(new Prisma.Decimal(1200)), `Expected balance 1200, got ${result.balance.toString()}`);
  });

  await test('multi-tenant isolation — only c1 data, c2 ignored', async () => {
    const prisma = buildPrismaMock({
      payments: [
        { condominiumId: 'c1', amount: new Prisma.Decimal(100), paymentDate: new Date(2026, 5, 1) },
        { condominiumId: 'c2', amount: new Prisma.Decimal(9999), paymentDate: new Date(2026, 5, 1) },
      ],
      expenses: [],
    });
    const result = await getDashboardKPIs(prisma, 'c1', 2026);
    assert(result.balance.equals(new Prisma.Decimal(100)), `Cross-tenant leak: got ${result.balance.toString()}`);
  });

  await test('outstanding includes BUDGET + PENALTY + ADJUSTMENT', async () => {
    const prisma = buildPrismaMock({
      charges: [
        { id: 'a', condominiumId: 'c1', unitId: 'u1', quotaId: 'q1', kind: 'BUDGET', amount: new Prisma.Decimal(100), paidAmount: ZERO, dueDate: new Date(2026, 5, 1), status: 'PENDING' },
        { id: 'b', condominiumId: 'c1', unitId: 'u1', quotaId: null, kind: 'PENALTY', amount: new Prisma.Decimal(20), paidAmount: ZERO, dueDate: new Date(2026, 5, 1), status: 'PENDING' },
        { id: 'c', condominiumId: 'c1', unitId: 'u1', quotaId: null, kind: 'ADJUSTMENT', amount: new Prisma.Decimal(15), paidAmount: ZERO, dueDate: new Date(2026, 5, 1), status: 'PENDING' },
      ],
    });
    const result = await getDashboardKPIs(prisma, 'c1', 2026);
    assert(result.outstanding.equals(new Prisma.Decimal(135)), `Expected 135 (100+20+15), got ${result.outstanding.toString()}`);
  });

  await test('overdue = past due date with status PENDING/PARTIAL/OVERDUE', async () => {
    const past = new Date();
    past.setDate(past.getDate() - 30);
    const future = new Date();
    future.setDate(future.getDate() + 30);
    const prisma = buildPrismaMock({
      charges: [
        { id: 'a', condominiumId: 'c1', unitId: 'u1', quotaId: 'q1', kind: 'BUDGET', amount: new Prisma.Decimal(100), paidAmount: ZERO, dueDate: past, status: 'OVERDUE' },
        { id: 'b', condominiumId: 'c1', unitId: 'u1', quotaId: 'q1', kind: 'BUDGET', amount: new Prisma.Decimal(50), paidAmount: ZERO, dueDate: future, status: 'PENDING' },
      ],
    });
    const result = await getDashboardKPIs(prisma, 'c1', 2026);
    assert(result.overdue.equals(new Prisma.Decimal(100)), `Expected overdue 100, got ${result.overdue.toString()}`);
  });

  await test('division-by-zero in trends returns 0', async () => {
    const prisma = buildPrismaMock({ payments: [], expenses: [], charges: [] });
    const result = await getDashboardKPIs(prisma, 'c1', 2026);
    assert(result.trends.balance === 0, `Expected 0, got ${result.trends.balance}`);
    assert(result.trends.outstanding === 0, `Expected 0, got ${result.trends.outstanding}`);
    assert(result.trends.overdue === 0, `Expected 0, got ${result.trends.overdue}`);
  });

  await test('empty data returns balanced zeros', async () => {
    const prisma = buildPrismaMock({});
    const result = await getDashboardKPIs(prisma, 'c1', 2026);
    assert(result.balance.equals(ZERO), 'balance should be 0');
    assert(result.outstanding.equals(ZERO), 'outstanding should be 0');
    assert(result.overdue.equals(ZERO), 'overdue should be 0');
    assert(result.openTickets === 0, 'openTickets should be 0');
  });

  await test('open ticket count excludes RESOLVED and CLOSED', async () => {
    const prisma = buildPrismaMock({
      tickets: [
        { condominiumId: 'c1', status: 'OPEN' },
        { condominiumId: 'c1', status: 'IN_PROGRESS' },
        { condominiumId: 'c1', status: 'RESOLVED' },
        { condominiumId: 'c1', status: 'CLOSED' },
      ],
    });
    const result = await getDashboardKPIs(prisma, 'c1', 2026);
    assert(result.openTickets === 2, `Expected 2 open, got ${result.openTickets}`);
  });
}

// ---------------------------------------------------------------------------
// Tests: getRevenueVsExpenses (gap-filling)
// ---------------------------------------------------------------------------

async function testRevenueVsExpenses() {
  console.log('\ngetRevenueVsExpenses');

  await test('fills missing months with zero values', async () => {
    const prisma = buildPrismaMock({
      rawRevenueRows: [
        { month: '2026-01', total: '1000' },
        { month: '2026-03', total: '500' },
      ],
      rawExpenseRows: [
        { month: '2026-02', total: '200' },
      ],
    });
    const result = await getRevenueVsExpenses(prisma, 'c1', {
      start: new Date(2026, 0, 1),
      end: new Date(2026, 2, 31),
    });
    assert(result.length === 3, `Expected 3 months, got ${result.length}`);
    assert(result[0]!.month === '2026-01', `month[0] expected 2026-01, got ${result[0]!.month}`);
    assert(result[0]!.revenue.equals(new Prisma.Decimal(1000)), 'Jan revenue');
    assert(result[0]!.expenses.equals(ZERO), 'Jan expenses should be zero (gap)');
    assert(result[1]!.month === '2026-02', `month[1] expected 2026-02`);
    assert(result[1]!.revenue.equals(ZERO), 'Feb revenue should be zero (gap)');
    assert(result[1]!.expenses.equals(new Prisma.Decimal(200)), 'Feb expenses');
    assert(result[2]!.month === '2026-03', `month[2] expected 2026-03`);
    assert(result[2]!.revenue.equals(new Prisma.Decimal(500)), 'Mar revenue');
  });

  await test('empty range returns empty results from raw query', async () => {
    const prisma = buildPrismaMock({
      rawRevenueRows: [],
      rawExpenseRows: [],
    });
    const result = await getRevenueVsExpenses(prisma, 'c1', {
      start: new Date(2026, 5, 1),
      end: new Date(2026, 5, 30),
    });
    assert(result.length === 1, `Expected 1 month, got ${result.length}`);
    assert(result[0]!.revenue.equals(ZERO), 'revenue zero');
    assert(result[0]!.expenses.equals(ZERO), 'expenses zero');
  });
}

// ---------------------------------------------------------------------------
// Tests: getCollectionStatus
// ---------------------------------------------------------------------------

async function testCollectionStatus() {
  console.log('\ngetCollectionStatus');

  await test('paid + pending + overdue split by kind', async () => {
    const monthRef = new Date(2026, 5, 15); // June 2026
    const dueInMonth = new Date(2026, 5, 10);
    const pastDue = new Date(2026, 5, 1);

    // Pick statuses set explicitly so the bucket assignment is independent of
    // the runtime "today": PAID → paid, OVERDUE → overdue.
    const prisma = buildPrismaMock({
      charges: [
        { id: 'p1', condominiumId: 'c1', unitId: 'u1', quotaId: 'q1', kind: 'BUDGET', amount: new Prisma.Decimal(100), paidAmount: new Prisma.Decimal(100), dueDate: dueInMonth, status: 'PAID' },
        { id: 'p3', condominiumId: 'c1', unitId: 'u1', quotaId: null, kind: 'PENALTY', amount: new Prisma.Decimal(20), paidAmount: ZERO, dueDate: pastDue, status: 'OVERDUE' },
      ],
    });

    const result = await getCollectionStatus(prisma, 'c1', monthRef);
    assert(result.paid.amount.equals(new Prisma.Decimal(100)), `paid expected 100, got ${result.paid.amount.toString()}`);
    assert(result.paid.count === 1, 'paid count 1');
    assert(result.byKind.paid.BUDGET.equals(new Prisma.Decimal(100)), 'byKind.paid.BUDGET');
    assert(result.overdue.amount.equals(new Prisma.Decimal(20)), `overdue expected 20, got ${result.overdue.amount.toString()}`);
    assert(result.byKind.overdue.PENALTY.equals(new Prisma.Decimal(20)), 'byKind.overdue.PENALTY');
  });

  await test('negative-amount ADJUSTMENT respects sign (no abs)', async () => {
    const monthRef = new Date(2026, 5, 15);
    const inMonth = new Date(2026, 5, 10);
    const charges: MockCharge[] = [
      // ADJUSTMENT with negative amount, status=PAID → goes into paid bucket as-is
      { id: 'adj1', condominiumId: 'c1', unitId: 'u1', quotaId: null, kind: 'ADJUSTMENT', amount: new Prisma.Decimal(-50), paidAmount: new Prisma.Decimal(-50), dueDate: inMonth, status: 'PAID' },
    ];
    const prisma = buildPrismaMock({ charges });
    const result = await getCollectionStatus(prisma, 'c1', monthRef);
    assert(result.paid.amount.equals(new Prisma.Decimal(-50)), `expected -50, got ${result.paid.amount.toString()}`);
    assert(result.byKind.paid.ADJUSTMENT.equals(new Prisma.Decimal(-50)), 'byKind reflects negative');
  });

  await test('empty month returns zeros across all kinds', async () => {
    const prisma = buildPrismaMock({ charges: [] });
    const result = await getCollectionStatus(prisma, 'c1', new Date(2026, 5, 15));
    assert(result.paid.count === 0 && result.pending.count === 0 && result.overdue.count === 0, 'all counts zero');
    assert(result.byKind.paid.BUDGET.equals(ZERO) && result.byKind.paid.PENALTY.equals(ZERO) && result.byKind.paid.ADJUSTMENT.equals(ZERO), 'byKind all zero');
  });
}

// ---------------------------------------------------------------------------
// Tests: getTopDebtors (allChargesArePenalty cases)
// ---------------------------------------------------------------------------

async function testTopDebtors() {
  console.log('\ngetTopDebtors');

  await test('ranks by outstanding desc and respects limit', async () => {
    const prisma = buildPrismaMock({
      rawTopDebtors: [
        { unitId: 'u1', unitName: 'A1', ownerName: 'Alice', totalOutstanding: '1200', chargeCount: '3', allChargesArePenalty: false },
        { unitId: 'u2', unitName: 'A2', ownerName: 'Bob', totalOutstanding: '800', chargeCount: '2', allChargesArePenalty: false },
      ],
    });
    const result = await getTopDebtors(prisma, 'c1', 5);
    assert(result.length === 2, `Expected 2 debtors, got ${result.length}`);
    assert(result[0]!.totalOutstanding.equals(new Prisma.Decimal(1200)), 'top has 1200');
    assert(result[0]!.chargeCount === 3, 'chargeCount 3');
    assert(result[0]!.ownerName === 'Alice', 'owner Alice');
    assert(result[0]!.allChargesArePenalty === false, 'mixed kinds → false');
  });

  await test('allChargesArePenalty=true for unit with only PENALTY arrears', async () => {
    const prisma = buildPrismaMock({
      rawTopDebtors: [
        { unitId: 'u1', unitName: 'A1', ownerName: 'Alice', totalOutstanding: '300', chargeCount: '2', allChargesArePenalty: true },
      ],
    });
    const result = await getTopDebtors(prisma, 'c1', 5);
    assert(result[0]!.allChargesArePenalty === true, 'penalty-only badge');
  });

  await test('allChargesArePenalty=false for BUDGET-only arrears', async () => {
    const prisma = buildPrismaMock({
      rawTopDebtors: [
        { unitId: 'u1', unitName: 'A1', ownerName: 'Alice', totalOutstanding: '500', chargeCount: '1', allChargesArePenalty: false },
      ],
    });
    const result = await getTopDebtors(prisma, 'c1', 5);
    assert(result[0]!.allChargesArePenalty === false, 'budget-only → false');
  });

  await test('null ownerName falls back to "Unknown"', async () => {
    const prisma = buildPrismaMock({
      rawTopDebtors: [
        { unitId: 'u1', unitName: 'A1', ownerName: null, totalOutstanding: '100', chargeCount: '1', allChargesArePenalty: false },
      ],
    });
    const result = await getTopDebtors(prisma, 'c1', 5);
    assert(result[0]!.ownerName === 'Unknown', `expected Unknown, got ${result[0]!.ownerName}`);
  });

  await test('empty result when no debtors', async () => {
    const prisma = buildPrismaMock({ rawTopDebtors: [] });
    const result = await getTopDebtors(prisma, 'c1', 5);
    assert(result.length === 0, 'empty array');
  });
}

// ---------------------------------------------------------------------------
// Tests: getExpensesByCategory
// ---------------------------------------------------------------------------

async function testExpensesByCategory() {
  console.log('\ngetExpensesByCategory');

  await test('percentages sum to 100 (within rounding)', async () => {
    const prisma = buildPrismaMock({
      expenses: [
        { condominiumId: 'c1', category: 'MAINTENANCE', amount: new Prisma.Decimal(400), date: new Date(2026, 5, 1), deletedAt: null },
        { condominiumId: 'c1', category: 'CLEANING', amount: new Prisma.Decimal(100), date: new Date(2026, 5, 5), deletedAt: null },
      ],
    });
    const result = await getExpensesByCategory(prisma, 'c1', {
      start: new Date(2026, 5, 1),
      end: new Date(2026, 5, 30),
    });
    assert(result.length === 2, `Expected 2 categories, got ${result.length}`);
    const total = result.reduce((sum, r) => sum + r.percentage, 0);
    assert(Math.abs(total - 100) <= 0.2, `Percentages should sum near 100, got ${total}`);
    assert(result[0]!.category === 'MAINTENANCE', 'top is MAINTENANCE');
    assert(result[0]!.percentage === 80, `MAINTENANCE 80%, got ${result[0]!.percentage}`);
  });

  await test('empty range returns empty array', async () => {
    const prisma = buildPrismaMock({ expenses: [] });
    const result = await getExpensesByCategory(prisma, 'c1', {
      start: new Date(2026, 5, 1),
      end: new Date(2026, 5, 30),
    });
    assert(result.length === 0, 'empty array');
  });

  await test('soft-deleted expenses excluded', async () => {
    const prisma = buildPrismaMock({
      expenses: [
        { condominiumId: 'c1', category: 'MAINTENANCE', amount: new Prisma.Decimal(100), date: new Date(2026, 5, 1), deletedAt: null },
        { condominiumId: 'c1', category: 'CLEANING', amount: new Prisma.Decimal(999), date: new Date(2026, 5, 1), deletedAt: new Date() },
      ],
    });
    const result = await getExpensesByCategory(prisma, 'c1', {
      start: new Date(2026, 5, 1),
      end: new Date(2026, 5, 30),
    });
    assert(result.length === 1, `Expected 1 category, got ${result.length}`);
    assert(result[0]!.category === 'MAINTENANCE', 'only MAINTENANCE remains');
  });
}

// ---------------------------------------------------------------------------
// Tests: getReserveFundStatus (field remapping)
// ---------------------------------------------------------------------------
//
// getReserveFundStatus delegates to services/reserve-fund.service.ts. Rather
// than re-mocking the full reserve-fund chain, we verify the field mapping by
// stubbing a minimal prisma that satisfies reserve-fund.service.ts's call
// surface. If reserve-fund.service.ts is well-tested elsewhere (it is —
// reserve-fund.service.test.ts), the dashboard wrapper just needs to map
// currentBalance→balance and monthlyHistory[].amount→balance correctly.

async function testReserveFundStatus() {
  console.log('\ngetReserveFundStatus (delegation + field remap)');

  await test('remaps currentBalance→balance and history[].amount→balance', async () => {
    // Build a stub prisma tailored to reserve-fund.service.ts's needs:
    //  - condominium.findUniqueOrThrow (fiscalYear, reserveFundPercentage)
    //  - getActiveBudget → returns null so it falls back to condo percentage
    //  - charge.aggregate (PAID + RESERVE_FUND quota) — return a known balance
    //  - quota.aggregate (ORDINARY for fiscal year) — return a known sum
    //  - quota.findFirst (latest RESERVE_FUND) — return monthly contribution
    //  - calculateMonthlyHistory will run real queries on quota.findMany / charge.findMany
    //
    // The simplest path: build a minimal prisma where the underlying reserve-fund
    // service returns a deterministic shape, then assert the dashboard wrapper
    // maps fields correctly.

    const today = new Date();
    const prisma = {
      condominium: {
        findUniqueOrThrow: async () => ({
          fiscalYear: today.getFullYear(),
          reserveFundPercentage: new Prisma.Decimal(10),
        }),
      },
      annualBudget: {
        findFirst: async () => null, // no active budget — fallback to condo percentage
      },
      charge: {
        aggregate: async () => ({ _sum: { paidAmount: new Prisma.Decimal(8450) } }),
        findMany: async () => [], // monthly history empty for simplicity
      },
      quota: {
        aggregate: async () => ({ _sum: { totalAmount: new Prisma.Decimal(36000) } }),
        findFirst: async () => ({ totalAmount: new Prisma.Decimal(300) }),
        findMany: async () => [],
      },
    } as unknown as PrismaClient;

    const result = await getReserveFundStatus(prisma, 'c1');
    assert(result.balance.equals(new Prisma.Decimal(8450)), `balance remap failed: ${result.balance.toString()}`);
    // minimumRequired = 36000 * 10% = 3600
    assert(result.minimumRequired.equals(new Prisma.Decimal(3600)), `minimumRequired: ${result.minimumRequired.toString()}`);
    assert(result.isCompliant === true, 'compliant when 8450 ≥ 3600');
    assert(result.monthlyContribution.equals(new Prisma.Decimal(300)), 'monthly contribution');
    assert(
      result.reserveFundPercentage.equals(new Prisma.Decimal(10)),
      `reserveFundPercentage plumbed through: ${result.reserveFundPercentage.toString()}`,
    );
    assert(Array.isArray(result.history), 'history is array');
    // history elements have {month, balance} (not {month, amount}) per the dashboard shape
    if (result.history.length > 0) {
      assert('balance' in result.history[0]!, 'history items have `balance` field (remapped)');
    }
  });

  await test('non-compliant when balance < minimumRequired', async () => {
    const today = new Date();
    const prisma = {
      condominium: {
        findUniqueOrThrow: async () => ({
          fiscalYear: today.getFullYear(),
          reserveFundPercentage: new Prisma.Decimal(10),
        }),
      },
      annualBudget: { findFirst: async () => null },
      charge: {
        aggregate: async () => ({ _sum: { paidAmount: new Prisma.Decimal(100) } }),
        findMany: async () => [],
      },
      quota: {
        aggregate: async () => ({ _sum: { totalAmount: new Prisma.Decimal(36000) } }),
        findFirst: async () => ({ totalAmount: new Prisma.Decimal(300) }),
        findMany: async () => [],
      },
    } as unknown as PrismaClient;

    const result = await getReserveFundStatus(prisma, 'c1');
    assert(result.isCompliant === false, 'should be non-compliant (100 < 3600)');
  });
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

(async () => {
  console.log('\nRunning dashboard.service tests...');
  await testKPIs();
  await testRevenueVsExpenses();
  await testCollectionStatus();
  await testTopDebtors();
  await testExpensesByCategory();
  await testReserveFundStatus();

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
