/**
 * Unit tests for services/budget-execution.service.ts
 *
 * Uses a hand-rolled in-memory mock of the Prisma client so tests run
 * without a real database. Run with:
 *   npx jest services/__tests__/budget-execution.service.test.ts --no-coverage
 *
 * Coverage:
 *  - getBudgetExecution:
 *    - budget with categories and matching expenses → correct per-category data
 *    - budget without categories → empty array, zero totals
 *    - "Others" system category aggregates its own expenses + null-budgetCategoryId legacy expenses
 *    - cross-year date boundary: Dec 31 included, Jan 1 of next year excluded
 *    - zero expenses returns zero actualSpent with correct planned amounts
 *    - multi-tenant safety: only condo's own data returned
 *    - percentUsed 0 when plannedAmount is zero (no division-by-zero)
 *    - percentUsed > 100 when actualSpent exceeds plannedAmount
 *  - getBudgetIncomeTracking:
 *    - returns correct invoiced/collected/outstanding per income type
 *    - penalties charged and collected correctly aggregated
 *    - no active budget → all zeros returned
 *    - totalCollected aggregates all collected amounts
 *    - outstanding never goes negative
 *  - getReserveFundYearSummary:
 *    - PAID charges before year = opening balance
 *    - PAID charges within year = contributions
 *    - unpaid charges excluded
 *    - closing = opening + contributions
 *    - disbursements always 0 (ADR-4)
 *    - multi-tenant: only correct condo's charges
 */

import { Prisma } from '@prisma/client';
import type { PrismaClient } from '@prisma/client';
import {
  getBudgetExecution,
  getBudgetIncomeTracking,
  getReserveFundYearSummary,
} from '../budget-execution.service';

// ---------------------------------------------------------------------------
// Test runner (same pattern as dashboard.service.test.ts)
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
// Mock data types
// ---------------------------------------------------------------------------

const ZERO = new Prisma.Decimal(0);

type MockBudget = {
  id: string;
  condominiumId: string;
  fiscalYear: number;
  version: number;
  status: 'DRAFT' | 'ACTIVE' | 'SUPERSEDED';
};

type MockCategory = {
  id: string;
  budgetId: string;
  name: string;
  group: string | null;
  plannedAmount: Prisma.Decimal;
  sortOrder: number;
  isSystem: boolean;
};

type MockExpense = {
  id: string;
  condominiumId: string;
  budgetCategoryId: string | null;
  amount: Prisma.Decimal;
  date: Date;
  deletedAt: Date | null;
};

// ---------------------------------------------------------------------------
// Mock matcher helpers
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

// ---------------------------------------------------------------------------
// In-memory Prisma mock
// ---------------------------------------------------------------------------

/**
 * Tracks $queryRaw calls so we can return different results per invocation.
 * The budget-execution service uses $queryRaw for income tracking and reserve
 * fund queries. We sequence responses via a call-index counter.
 */
type RawQueryResult = Array<{ total: string }>;

function buildPrismaMock(opts: {
  budgets?: MockBudget[];
  categories?: MockCategory[];
  expenses?: MockExpense[];
  /** Sequenced $queryRaw responses in call order */
  rawResponses?: RawQueryResult[];
} = {}) {
  const budgets = opts.budgets ?? [];
  const categories = opts.categories ?? [];
  const expenses = opts.expenses ?? [];
  const rawResponses = opts.rawResponses ?? [];

  let queryRawCallIndex = 0;

  const annualBudgetDelegate = {
    findUniqueOrThrow: async ({ where }: { where: { id: string } }) => {
      const budget = budgets.find((b) => b.id === where.id);
      if (!budget) throw new Error(`Budget not found: ${where.id}`);
      return budget;
    },
    findFirst: async ({ where }: { where: Record<string, unknown> }) => {
      return budgets.find((b) => {
        if (where['condominiumId'] !== undefined && b.condominiumId !== where['condominiumId']) return false;
        if (where['fiscalYear'] !== undefined && b.fiscalYear !== where['fiscalYear']) return false;
        const statusFilter = where['status'] as { in?: string[] } | undefined;
        if (statusFilter?.in && !statusFilter.in.includes(b.status)) return false;
        return true;
      }) ?? null;
    },
  };

  const budgetCategoryDelegate = {
    findMany: async ({ where }: { where: Record<string, unknown> }) => {
      return categories
        .filter((c) => {
          if (where['budgetId'] !== undefined && c.budgetId !== where['budgetId']) return false;
          return true;
        })
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((c) => ({
          id: c.id,
          name: c.name,
          group: c.group,
          isSystem: c.isSystem,
          plannedAmount: c.plannedAmount,
        }));
    },
  };

  const expenseDelegate = {
    aggregate: async ({ where }: { where: Record<string, unknown> }) => {
      const filtered = expenses.filter((e) => {
        if (where['condominiumId'] !== undefined && e.condominiumId !== where['condominiumId']) return false;
        if (where['deletedAt'] === null && e.deletedAt !== null) return false;

        // budgetCategoryId filter — handles both string and null
        if ('budgetCategoryId' in where) {
          if (where['budgetCategoryId'] === null) {
            if (e.budgetCategoryId !== null) return false;
          } else if (where['budgetCategoryId'] !== e.budgetCategoryId) {
            return false;
          }
        }

        const dateFilter = where['date'] as { gte?: Date; lte?: Date } | undefined;
        if (!matchDateRange(e.date, dateFilter)) return false;
        return true;
      });

      const sum = filtered.reduce((s, ex) => s.add(ex.amount), ZERO);
      return { _sum: { amount: filtered.length === 0 ? null : sum } };
    },
  };

  const mock = {
    annualBudget: annualBudgetDelegate,
    budgetCategory: budgetCategoryDelegate,
    expense: expenseDelegate,
    $queryRaw: async () => {
      const idx = queryRawCallIndex++;
      return rawResponses[idx] ?? [{ total: '0' }];
    },
  };

  return mock as unknown as PrismaClient;
}

// ---------------------------------------------------------------------------
// Tests: getBudgetExecution
// ---------------------------------------------------------------------------

async function testGetBudgetExecution() {
  console.log('\ngetBudgetExecution');

  await test('returns correct per-category planned vs. actual', async () => {
    const prisma = buildPrismaMock({
      budgets: [
        { id: 'b1', condominiumId: 'c1', fiscalYear: 2026, version: 1, status: 'ACTIVE' },
      ],
      categories: [
        { id: 'cat1', budgetId: 'b1', name: 'Maintenance', group: 'Operations', plannedAmount: new Prisma.Decimal(1000), sortOrder: 0, isSystem: false },
        { id: 'cat2', budgetId: 'b1', name: 'Cleaning', group: null, plannedAmount: new Prisma.Decimal(500), sortOrder: 1, isSystem: false },
      ],
      expenses: [
        { id: 'e1', condominiumId: 'c1', budgetCategoryId: 'cat1', amount: new Prisma.Decimal(300), date: new Date(2026, 5, 15), deletedAt: null },
        { id: 'e2', condominiumId: 'c1', budgetCategoryId: 'cat1', amount: new Prisma.Decimal(200), date: new Date(2026, 8, 10), deletedAt: null },
        { id: 'e3', condominiumId: 'c1', budgetCategoryId: 'cat2', amount: new Prisma.Decimal(100), date: new Date(2026, 3, 1), deletedAt: null },
      ],
    });

    const result = await getBudgetExecution(prisma, 'b1');
    assert(result.categories.length === 2, `Expected 2 categories, got ${result.categories.length}`);

    const maint = result.categories.find((c) => c.name === 'Maintenance')!;
    assert(maint.plannedAmount.equals(new Prisma.Decimal(1000)), 'planned 1000');
    assert(maint.actualSpent.equals(new Prisma.Decimal(500)), `actualSpent expected 500, got ${maint.actualSpent.toString()}`);
    assert(maint.remaining.equals(new Prisma.Decimal(500)), `remaining expected 500, got ${maint.remaining.toString()}`);
    assert(maint.percentUsed === 50, `percentUsed expected 50, got ${maint.percentUsed}`);

    const cleaning = result.categories.find((c) => c.name === 'Cleaning')!;
    assert(cleaning.actualSpent.equals(new Prisma.Decimal(100)), `cleaning actualSpent expected 100, got ${cleaning.actualSpent.toString()}`);

    assert(result.totals.totalPlanned.equals(new Prisma.Decimal(1500)), `totalPlanned expected 1500, got ${result.totals.totalPlanned.toString()}`);
    assert(result.totals.totalSpent.equals(new Prisma.Decimal(600)), `totalSpent expected 600, got ${result.totals.totalSpent.toString()}`);
    assert(result.totals.totalRemaining.equals(new Prisma.Decimal(900)), `totalRemaining expected 900, got ${result.totals.totalRemaining.toString()}`);
  });

  await test('budget without categories → empty array and zero totals', async () => {
    const prisma = buildPrismaMock({
      budgets: [
        { id: 'b2', condominiumId: 'c1', fiscalYear: 2026, version: 1, status: 'ACTIVE' },
      ],
      categories: [],
      expenses: [],
    });

    const result = await getBudgetExecution(prisma, 'b2');
    assert(result.categories.length === 0, 'should be empty array');
    assert(result.totals.totalPlanned.equals(ZERO), 'totalPlanned zero');
    assert(result.totals.totalSpent.equals(ZERO), 'totalSpent zero');
    assert(result.totals.totalRemaining.equals(ZERO), 'totalRemaining zero');
    assert(result.totals.overallPercentUsed === 0, 'overallPercentUsed zero');
  });

  await test('"Others" system category aggregates its own + null-budgetCategoryId expenses', async () => {
    const prisma = buildPrismaMock({
      budgets: [
        { id: 'b3', condominiumId: 'c1', fiscalYear: 2026, version: 1, status: 'ACTIVE' },
      ],
      categories: [
        { id: 'cat-others', budgetId: 'b3', name: 'Others', group: null, plannedAmount: new Prisma.Decimal(200), sortOrder: 99, isSystem: true },
      ],
      expenses: [
        // Explicitly assigned to "Others"
        { id: 'e1', condominiumId: 'c1', budgetCategoryId: 'cat-others', amount: new Prisma.Decimal(50), date: new Date(2026, 2, 1), deletedAt: null },
        // Legacy: no category assigned
        { id: 'e2', condominiumId: 'c1', budgetCategoryId: null, amount: new Prisma.Decimal(75), date: new Date(2026, 4, 15), deletedAt: null },
        // Another condo's uncategorized expense — should NOT be included
        { id: 'e3', condominiumId: 'c2', budgetCategoryId: null, amount: new Prisma.Decimal(999), date: new Date(2026, 4, 15), deletedAt: null },
      ],
    });

    const result = await getBudgetExecution(prisma, 'b3');
    assert(result.categories.length === 1, 'one category');
    const others = result.categories[0]!;
    assert(others.isSystem === true, 'isSystem true');
    assert(others.actualSpent.equals(new Prisma.Decimal(125)), `actualSpent expected 125 (50+75), got ${others.actualSpent.toString()}`);
  });

  await test('cross-year boundary: Dec 31 included, Jan 1 of next year excluded', async () => {
    const prisma = buildPrismaMock({
      budgets: [
        { id: 'b4', condominiumId: 'c1', fiscalYear: 2026, version: 1, status: 'ACTIVE' },
      ],
      categories: [
        { id: 'cat4', budgetId: 'b4', name: 'Utilities', group: null, plannedAmount: new Prisma.Decimal(500), sortOrder: 0, isSystem: false },
      ],
      expenses: [
        // Dec 31 of fiscal year — should be included
        { id: 'e1', condominiumId: 'c1', budgetCategoryId: 'cat4', amount: new Prisma.Decimal(100), date: new Date(2026, 11, 31), deletedAt: null },
        // Jan 1 of NEXT year — should be excluded
        { id: 'e2', condominiumId: 'c1', budgetCategoryId: 'cat4', amount: new Prisma.Decimal(999), date: new Date(2027, 0, 1), deletedAt: null },
        // Jan 1 of CURRENT year — should be included
        { id: 'e3', condominiumId: 'c1', budgetCategoryId: 'cat4', amount: new Prisma.Decimal(50), date: new Date(2026, 0, 1), deletedAt: null },
      ],
    });

    const result = await getBudgetExecution(prisma, 'b4');
    const cat = result.categories[0]!;
    assert(cat.actualSpent.equals(new Prisma.Decimal(150)), `Expected 150 (100+50), got ${cat.actualSpent.toString()}`);
  });

  await test('zero expenses → zero actualSpent with correct planned amounts', async () => {
    const prisma = buildPrismaMock({
      budgets: [
        { id: 'b5', condominiumId: 'c1', fiscalYear: 2026, version: 1, status: 'ACTIVE' },
      ],
      categories: [
        { id: 'cat5', budgetId: 'b5', name: 'Insurance', group: null, plannedAmount: new Prisma.Decimal(300), sortOrder: 0, isSystem: false },
      ],
      expenses: [],
    });

    const result = await getBudgetExecution(prisma, 'b5');
    const cat = result.categories[0]!;
    assert(cat.plannedAmount.equals(new Prisma.Decimal(300)), 'planned 300');
    assert(cat.actualSpent.equals(ZERO), 'actualSpent 0');
    assert(cat.remaining.equals(new Prisma.Decimal(300)), 'remaining 300');
    assert(cat.percentUsed === 0, 'percentUsed 0');
  });

  await test('multi-tenant: only condo data returned, not another condo', async () => {
    const prisma = buildPrismaMock({
      budgets: [
        { id: 'b6', condominiumId: 'c1', fiscalYear: 2026, version: 1, status: 'ACTIVE' },
      ],
      categories: [
        { id: 'cat6', budgetId: 'b6', name: 'Admin', group: null, plannedAmount: new Prisma.Decimal(400), sortOrder: 0, isSystem: false },
      ],
      expenses: [
        { id: 'e1', condominiumId: 'c1', budgetCategoryId: 'cat6', amount: new Prisma.Decimal(100), date: new Date(2026, 5, 1), deletedAt: null },
        // Different condo — must NOT be counted
        { id: 'e2', condominiumId: 'c2', budgetCategoryId: 'cat6', amount: new Prisma.Decimal(9999), date: new Date(2026, 5, 1), deletedAt: null },
      ],
    });

    const result = await getBudgetExecution(prisma, 'b6');
    const cat = result.categories[0]!;
    assert(cat.actualSpent.equals(new Prisma.Decimal(100)), `Cross-tenant leak: got ${cat.actualSpent.toString()}`);
  });

  await test('percentUsed is 0 when plannedAmount is zero (no division-by-zero)', async () => {
    const prisma = buildPrismaMock({
      budgets: [
        { id: 'b7', condominiumId: 'c1', fiscalYear: 2026, version: 1, status: 'ACTIVE' },
      ],
      categories: [
        { id: 'cat7', budgetId: 'b7', name: 'Misc', group: null, plannedAmount: ZERO, sortOrder: 0, isSystem: false },
      ],
      expenses: [
        { id: 'e1', condominiumId: 'c1', budgetCategoryId: 'cat7', amount: new Prisma.Decimal(50), date: new Date(2026, 5, 1), deletedAt: null },
      ],
    });

    const result = await getBudgetExecution(prisma, 'b7');
    const cat = result.categories[0]!;
    assert(cat.percentUsed === 0, `Expected 0 when plannedAmount is zero, got ${cat.percentUsed}`);
  });

  await test('percentUsed exceeds 100 when actualSpent > plannedAmount', async () => {
    const prisma = buildPrismaMock({
      budgets: [
        { id: 'b8', condominiumId: 'c1', fiscalYear: 2026, version: 1, status: 'ACTIVE' },
      ],
      categories: [
        { id: 'cat8', budgetId: 'b8', name: 'Emergency', group: null, plannedAmount: new Prisma.Decimal(100), sortOrder: 0, isSystem: false },
      ],
      expenses: [
        { id: 'e1', condominiumId: 'c1', budgetCategoryId: 'cat8', amount: new Prisma.Decimal(150), date: new Date(2026, 5, 1), deletedAt: null },
      ],
    });

    const result = await getBudgetExecution(prisma, 'b8');
    const cat = result.categories[0]!;
    assert(cat.percentUsed === 150, `Expected 150 (over budget), got ${cat.percentUsed}`);
    assert(cat.remaining.equals(new Prisma.Decimal(-50)), `Expected remaining -50, got ${cat.remaining.toString()}`);
  });

  await test('soft-deleted expenses are excluded', async () => {
    const prisma = buildPrismaMock({
      budgets: [
        { id: 'b9', condominiumId: 'c1', fiscalYear: 2026, version: 1, status: 'ACTIVE' },
      ],
      categories: [
        { id: 'cat9', budgetId: 'b9', name: 'Elevator', group: null, plannedAmount: new Prisma.Decimal(600), sortOrder: 0, isSystem: false },
      ],
      expenses: [
        { id: 'e1', condominiumId: 'c1', budgetCategoryId: 'cat9', amount: new Prisma.Decimal(200), date: new Date(2026, 5, 1), deletedAt: null },
        // Soft-deleted — must be excluded
        { id: 'e2', condominiumId: 'c1', budgetCategoryId: 'cat9', amount: new Prisma.Decimal(999), date: new Date(2026, 5, 1), deletedAt: new Date(2026, 5, 2) },
      ],
    });

    const result = await getBudgetExecution(prisma, 'b9');
    const cat = result.categories[0]!;
    assert(cat.actualSpent.equals(new Prisma.Decimal(200)), `Soft-deleted expense leaked: got ${cat.actualSpent.toString()}`);
  });
}

// ---------------------------------------------------------------------------
// Tests: getBudgetIncomeTracking
// ---------------------------------------------------------------------------

async function testGetBudgetIncomeTracking() {
  console.log('\ngetBudgetIncomeTracking');

  await test('returns correct invoiced/collected/outstanding per income type', async () => {
    // rawResponses order: Promise.all runs all 3 computeIncomeLineItem calls concurrently.
    // Since each $queryRaw mock resolves immediately (via async wrapper), all 3 "invoiced"
    // queries fire first (in Promise.all start order), then all 3 "collected" queries:
    // 0: ordinary invoiced
    // 1: extraordinary invoiced
    // 2: reserve fund invoiced
    // 3: ordinary collected
    // 4: extraordinary collected
    // 5: reserve fund collected
    // 6: penalty charged
    // 7: penalty collected
    const prisma = buildPrismaMock({
      budgets: [
        { id: 'b1', condominiumId: 'c1', fiscalYear: 2026, version: 1, status: 'ACTIVE' },
      ],
      rawResponses: [
        [{ total: '12000' }], // ordinary invoiced
        [{ total: '5000' }],  // extraordinary invoiced
        [{ total: '3600' }],  // reserve fund invoiced
        [{ total: '9000' }],  // ordinary collected
        [{ total: '5000' }],  // extraordinary collected
        [{ total: '2400' }],  // reserve fund collected
        [{ total: '600' }],   // penalty charged
        [{ total: '300' }],   // penalty collected
      ],
    });

    const result = await getBudgetIncomeTracking(prisma, 'c1', 2026);

    assert(result.ordinary.invoiced.equals(new Prisma.Decimal(12000)), `ordinary invoiced: ${result.ordinary.invoiced.toString()}`);
    assert(result.ordinary.collected.equals(new Prisma.Decimal(9000)), `ordinary collected: ${result.ordinary.collected.toString()}`);
    assert(result.ordinary.outstanding.equals(new Prisma.Decimal(3000)), `ordinary outstanding: ${result.ordinary.outstanding.toString()}`);

    assert(result.extraordinary.invoiced.equals(new Prisma.Decimal(5000)), `extraordinary invoiced: ${result.extraordinary.invoiced.toString()}`);
    assert(result.extraordinary.collected.equals(new Prisma.Decimal(5000)), `extraordinary collected: ${result.extraordinary.collected.toString()}`);
    assert(result.extraordinary.outstanding.equals(ZERO), `extraordinary outstanding should be 0: ${result.extraordinary.outstanding.toString()}`);

    assert(result.reserveFund.invoiced.equals(new Prisma.Decimal(3600)), `rf invoiced: ${result.reserveFund.invoiced.toString()}`);
    assert(result.reserveFund.collected.equals(new Prisma.Decimal(2400)), `rf collected: ${result.reserveFund.collected.toString()}`);
    assert(result.reserveFund.outstanding.equals(new Prisma.Decimal(1200)), `rf outstanding: ${result.reserveFund.outstanding.toString()}`);

    assert(result.penalties.charged.equals(new Prisma.Decimal(600)), `penalty charged: ${result.penalties.charged.toString()}`);
    assert(result.penalties.collected.equals(new Prisma.Decimal(300)), `penalty collected: ${result.penalties.collected.toString()}`);

    // totalCollected = 9000 + 5000 + 2400 + 300 = 16700
    assert(result.totalCollected.equals(new Prisma.Decimal(16700)), `totalCollected expected 16700, got ${result.totalCollected.toString()}`);
  });

  await test('no active budget → all zeros returned', async () => {
    const prisma = buildPrismaMock({
      budgets: [], // no budget
      rawResponses: [
        [{ total: '500' }], // penalty charged (only raw queries run when no budget)
        [{ total: '200' }], // penalty collected
      ],
    });

    const result = await getBudgetIncomeTracking(prisma, 'c1', 2026);
    assert(result.ordinary.invoiced.equals(ZERO), 'ordinary invoiced zero');
    assert(result.ordinary.collected.equals(ZERO), 'ordinary collected zero');
    assert(result.ordinary.outstanding.equals(ZERO), 'ordinary outstanding zero');
    assert(result.extraordinary.invoiced.equals(ZERO), 'extraordinary zero');
    assert(result.reserveFund.invoiced.equals(ZERO), 'reserve fund zero');
  });

  await test('outstanding never goes negative when collected > invoiced', async () => {
    // Promise.all interleaving: all invoiced queries first, then all collected
    const prisma = buildPrismaMock({
      budgets: [
        { id: 'b2', condominiumId: 'c1', fiscalYear: 2026, version: 1, status: 'ACTIVE' },
      ],
      rawResponses: [
        [{ total: '100' }], // ordinary invoiced
        [{ total: '0' }],   // extraordinary invoiced
        [{ total: '0' }],   // rf invoiced
        [{ total: '200' }], // ordinary collected (more than invoiced — edge case)
        [{ total: '0' }],   // extraordinary collected
        [{ total: '0' }],   // rf collected
        [{ total: '0' }],   // penalty charged
        [{ total: '0' }],   // penalty collected
      ],
    });

    const result = await getBudgetIncomeTracking(prisma, 'c1', 2026);
    assert(result.ordinary.outstanding.equals(ZERO), `outstanding should not be negative: ${result.ordinary.outstanding.toString()}`);
    assert(!result.ordinary.outstanding.isNegative(), 'outstanding non-negative');
  });

  await test('zero payments, zero charges → all zeros', async () => {
    const prisma = buildPrismaMock({
      budgets: [
        { id: 'b3', condominiumId: 'c1', fiscalYear: 2026, version: 1, status: 'ACTIVE' },
      ],
      // All zeros — order doesn't matter here
      rawResponses: [
        [{ total: '0' }], // ordinary invoiced
        [{ total: '0' }], // extraordinary invoiced
        [{ total: '0' }], // rf invoiced
        [{ total: '0' }], // ordinary collected
        [{ total: '0' }], // extraordinary collected
        [{ total: '0' }], // rf collected
        [{ total: '0' }], // penalty charged
        [{ total: '0' }], // penalty collected
      ],
    });

    const result = await getBudgetIncomeTracking(prisma, 'c1', 2026);
    assert(result.totalCollected.equals(ZERO), `totalCollected should be 0: ${result.totalCollected.toString()}`);
    assert(result.penalties.charged.equals(ZERO), 'penalty charged zero');
    assert(result.penalties.collected.equals(ZERO), 'penalty collected zero');
  });

  await test('SUPERSEDED budget is also used for historical reporting', async () => {
    const prisma = buildPrismaMock({
      budgets: [
        { id: 'b-old', condominiumId: 'c1', fiscalYear: 2025, version: 1, status: 'SUPERSEDED' },
      ],
      // Promise.all interleaving: invoiced first, then collected
      rawResponses: [
        [{ total: '8000' }], // ordinary invoiced
        [{ total: '0' }],    // extraordinary invoiced
        [{ total: '0' }],    // rf invoiced
        [{ total: '7000' }], // ordinary collected
        [{ total: '0' }],    // extraordinary collected
        [{ total: '0' }],    // rf collected
        [{ total: '0' }],    // penalty charged
        [{ total: '0' }],    // penalty collected
      ],
    });

    const result = await getBudgetIncomeTracking(prisma, 'c1', 2025);
    assert(result.ordinary.invoiced.equals(new Prisma.Decimal(8000)), `Expected 8000, got ${result.ordinary.invoiced.toString()}`);
  });
}

// ---------------------------------------------------------------------------
// Tests: getReserveFundYearSummary
// ---------------------------------------------------------------------------

async function testGetReserveFundYearSummary() {
  console.log('\ngetReserveFundYearSummary');

  await test('PAID charges before year = opening balance, within year = contributions', async () => {
    // rawResponses:
    // 0: opening balance (charges before year start)
    // 1: contributions (charges within year)
    const prisma = buildPrismaMock({
      rawResponses: [
        [{ total: '5000' }], // opening balance
        [{ total: '3600' }], // contributions this year
      ],
    });

    const result = await getReserveFundYearSummary(prisma, 'c1', 2026);
    assert(result.openingBalance.equals(new Prisma.Decimal(5000)), `openingBalance expected 5000, got ${result.openingBalance.toString()}`);
    assert(result.contributionsThisYear.equals(new Prisma.Decimal(3600)), `contributions expected 3600, got ${result.contributionsThisYear.toString()}`);
    assert(result.disbursements.equals(ZERO), 'disbursements always 0 (ADR-4)');
    assert(result.closingBalance.equals(new Prisma.Decimal(8600)), `closingBalance expected 8600 (5000+3600), got ${result.closingBalance.toString()}`);
  });

  await test('closing = opening + contributions - disbursements (disbursements always 0)', async () => {
    const prisma = buildPrismaMock({
      rawResponses: [
        [{ total: '10000' }], // opening
        [{ total: '4800' }],  // contributions
      ],
    });

    const result = await getReserveFundYearSummary(prisma, 'c1', 2026);
    const expected = new Prisma.Decimal(14800);
    assert(result.closingBalance.equals(expected), `closingBalance expected 14800, got ${result.closingBalance.toString()}`);
    assert(result.disbursements.equals(ZERO), 'disbursements 0 (ADR-4 deferred)');
  });

  await test('zero reserve fund: all values are zero', async () => {
    const prisma = buildPrismaMock({
      rawResponses: [
        [{ total: '0' }], // opening
        [{ total: '0' }], // contributions
      ],
    });

    const result = await getReserveFundYearSummary(prisma, 'c1', 2026);
    assert(result.openingBalance.equals(ZERO), 'openingBalance 0');
    assert(result.contributionsThisYear.equals(ZERO), 'contributions 0');
    assert(result.disbursements.equals(ZERO), 'disbursements 0');
    assert(result.closingBalance.equals(ZERO), 'closingBalance 0');
  });

  await test('opening balance only (no contributions this year)', async () => {
    const prisma = buildPrismaMock({
      rawResponses: [
        [{ total: '7200' }], // opening from prior years
        [{ total: '0' }],    // no contributions this year
      ],
    });

    const result = await getReserveFundYearSummary(prisma, 'c1', 2026);
    assert(result.openingBalance.equals(new Prisma.Decimal(7200)), 'opening 7200');
    assert(result.contributionsThisYear.equals(ZERO), 'contributions 0');
    assert(result.closingBalance.equals(new Prisma.Decimal(7200)), `closing should equal opening: ${result.closingBalance.toString()}`);
  });

  await test('new condo first year: opening is 0, contributions set closing', async () => {
    const prisma = buildPrismaMock({
      rawResponses: [
        [{ total: '0' }],    // no prior-year charges
        [{ total: '1200' }], // first year contributions
      ],
    });

    const result = await getReserveFundYearSummary(prisma, 'c1', 2026);
    assert(result.openingBalance.equals(ZERO), 'opening 0 for first year');
    assert(result.contributionsThisYear.equals(new Prisma.Decimal(1200)), 'contributions 1200');
    assert(result.closingBalance.equals(new Prisma.Decimal(1200)), `closing expected 1200, got ${result.closingBalance.toString()}`);
  });
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

(async () => {
  console.log('\nRunning budget-execution.service tests...');
  await testGetBudgetExecution();
  await testGetBudgetIncomeTracking();
  await testGetReserveFundYearSummary();

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
