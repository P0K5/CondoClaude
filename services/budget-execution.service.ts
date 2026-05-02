/**
 * Budget Execution Service
 *
 * Provides budget vs. actual spending tracking, income tracking, and reserve
 * fund year summary for the Budget Planning & Financial Tracking epic (Epic 6.5).
 *
 * Three main functions:
 *  - getBudgetExecution       — per-category planned vs. actual spending
 *  - getBudgetIncomeTracking  — invoiced vs. collected income by quota type
 *  - getReserveFundYearSummary — opening balance, contributions, and closing balance
 *
 * ADR-3 constraint: ALL income and expense aggregations are strictly scoped to the
 * budget year date range (>= Jan 1 and <= Dec 31 of the fiscal year) to prevent
 * cross-year contamination. Every query uses explicit date bounds.
 *
 * All monetary values use Prisma.Decimal. All queries are multi-tenant safe
 * (condominiumId filter on every query). Soft-deleted expenses are excluded.
 */

import { Prisma } from '@prisma/client';
import type { PrismaClient } from '@prisma/client';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const ZERO = new Prisma.Decimal(0);
const HUNDRED = new Prisma.Decimal(100);

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface BudgetExecutionCategory {
  id: string;
  name: string;
  group: string | null;
  isSystem: boolean;
  plannedAmount: Prisma.Decimal;
  actualSpent: Prisma.Decimal;
  remaining: Prisma.Decimal;
  /** 0-100+, rounded to 1 decimal place */
  percentUsed: number;
}

export interface BudgetExecutionResult {
  categories: BudgetExecutionCategory[];
  totals: {
    totalPlanned: Prisma.Decimal;
    totalSpent: Prisma.Decimal;
    totalRemaining: Prisma.Decimal;
    overallPercentUsed: number;
  };
}

export interface IncomeLineItem {
  invoiced: Prisma.Decimal;
  collected: Prisma.Decimal;
  outstanding: Prisma.Decimal;
}

export interface BudgetIncomeTracking {
  ordinary: IncomeLineItem;
  extraordinary: IncomeLineItem;
  reserveFund: IncomeLineItem;
  penalties: { charged: Prisma.Decimal; collected: Prisma.Decimal };
  totalCollected: Prisma.Decimal;
}

export interface ReserveFundYearSummary {
  openingBalance: Prisma.Decimal;
  contributionsThisYear: Prisma.Decimal;
  /** Always 0 for V1 (ADR-4: deferred) */
  disbursements: Prisma.Decimal;
  closingBalance: Prisma.Decimal;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Build the first and last moment of a fiscal year.
 * Start = Jan 1 00:00:00.000, End = Dec 31 23:59:59.999
 */
function fiscalYearBoundaries(fiscalYear: number): { start: Date; end: Date } {
  return {
    start: new Date(fiscalYear, 0, 1),
    end: new Date(fiscalYear, 11, 31, 23, 59, 59, 999),
  };
}

/**
 * Compute percentUsed as a number rounded to 1 decimal place.
 * Returns 0 when plannedAmount is zero to avoid division-by-zero.
 */
function computePercentUsed(
  actualSpent: Prisma.Decimal,
  plannedAmount: Prisma.Decimal,
): number {
  if (plannedAmount.isZero()) return 0;
  return Number(
    actualSpent.div(plannedAmount).mul(HUNDRED).toFixed(1),
  );
}

// ---------------------------------------------------------------------------
// getBudgetExecution
// ---------------------------------------------------------------------------

/**
 * Returns per-category budget execution data for the given budget.
 *
 * For each BudgetCategory:
 *  - actualSpent = sum of Expense.amount where budgetCategoryId = category.id
 *    AND deletedAt IS NULL AND date within fiscal year
 *  - "Others" system category additionally aggregates expenses with
 *    budgetCategoryId IS NULL in the same fiscal year (legacy data treatment)
 *
 * Totals are aggregated from all categories.
 * Categories are ordered by sortOrder (system "Others" category has the highest
 * sortOrder so it naturally appears last).
 */
export async function getBudgetExecution(
  prisma: PrismaClient,
  budgetId: string,
): Promise<BudgetExecutionResult> {
  // Fetch the budget to get condominiumId and fiscalYear
  const budget = await prisma.annualBudget.findUniqueOrThrow({
    where: { id: budgetId },
    select: { condominiumId: true, fiscalYear: true },
  });

  const { start: yearStart, end: yearEnd } = fiscalYearBoundaries(budget.fiscalYear);

  // Fetch all categories ordered by sortOrder
  const categories = await prisma.budgetCategory.findMany({
    where: { budgetId },
    orderBy: { sortOrder: 'asc' },
    select: {
      id: true,
      name: true,
      group: true,
      isSystem: true,
      plannedAmount: true,
    },
  });

  if (categories.length === 0) {
    return {
      categories: [],
      totals: {
        totalPlanned: ZERO,
        totalSpent: ZERO,
        totalRemaining: ZERO,
        overallPercentUsed: 0,
      },
    };
  }

  // For each category, compute actualSpent
  const categoryResults: BudgetExecutionCategory[] = await Promise.all(
    categories.map(async (cat) => {
      // Base: expenses explicitly assigned to this category
      const spentResult = await prisma.expense.aggregate({
        where: {
          condominiumId: budget.condominiumId,
          budgetCategoryId: cat.id,
          deletedAt: null,
          date: { gte: yearStart, lte: yearEnd },
        },
        _sum: { amount: true },
      });

      let actualSpent = spentResult._sum.amount ?? ZERO;

      // "Others" system category also aggregates expenses with budgetCategoryId IS NULL
      if (cat.isSystem) {
        const nullCategoryResult = await prisma.expense.aggregate({
          where: {
            condominiumId: budget.condominiumId,
            budgetCategoryId: null,
            deletedAt: null,
            date: { gte: yearStart, lte: yearEnd },
          },
          _sum: { amount: true },
        });
        actualSpent = actualSpent.add(nullCategoryResult._sum.amount ?? ZERO);
      }

      const remaining = cat.plannedAmount.sub(actualSpent);
      const percentUsed = computePercentUsed(actualSpent, cat.plannedAmount);

      return {
        id: cat.id,
        name: cat.name,
        group: cat.group,
        isSystem: cat.isSystem,
        plannedAmount: cat.plannedAmount,
        actualSpent,
        remaining,
        percentUsed,
      };
    }),
  );

  // Aggregate totals from all categories
  const totalPlanned = categoryResults.reduce(
    (sum, cat) => sum.add(cat.plannedAmount),
    ZERO,
  );
  const totalSpent = categoryResults.reduce(
    (sum, cat) => sum.add(cat.actualSpent),
    ZERO,
  );
  const totalRemaining = totalPlanned.sub(totalSpent);
  const overallPercentUsed = computePercentUsed(totalSpent, totalPlanned);

  return {
    categories: categoryResults,
    totals: {
      totalPlanned,
      totalSpent,
      totalRemaining,
      overallPercentUsed,
    },
  };
}

// ---------------------------------------------------------------------------
// getBudgetIncomeTracking
// ---------------------------------------------------------------------------

/**
 * Returns income aggregation for the given condominium and fiscal year.
 *
 * Income lines:
 *  - ordinary:      charges on ORDINARY quotas of the active/superseded budget
 *  - extraordinary: charges on EXTRAORDINARY quotas of the same budget
 *  - reserveFund:   charges on RESERVE_FUND quotas of the same budget
 *  - penalties:     charges with kind=PENALTY scoped to the condominium
 *
 * All aggregations strictly scoped to fiscal year Jan 1 – Dec 31 (ADR-3).
 * Uses the Payment → Charge → Quota chain (no new tables).
 * Budget status accepted: ACTIVE or SUPERSEDED (for historical reporting).
 */
export async function getBudgetIncomeTracking(
  prisma: PrismaClient,
  condominiumId: string,
  fiscalYear: number,
): Promise<BudgetIncomeTracking> {
  const { start: yearStart, end: yearEnd } = fiscalYearBoundaries(fiscalYear);

  // Find the AnnualBudget for this condo+fiscal year (ACTIVE or SUPERSEDED)
  const budget = await prisma.annualBudget.findFirst({
    where: {
      condominiumId,
      fiscalYear,
      status: { in: ['ACTIVE', 'SUPERSEDED'] },
    },
    orderBy: { version: 'desc' },
    select: { id: true },
  });

  /**
   * For each quota type, compute:
   *   invoiced  = sum(Charge.amount) for charges linked to quotas of that type
   *               within this budget, scoped to fiscal year by quota.dueDate
   *               (we use Charge.dueDate which mirrors quota.dueDate per generation logic)
   *   collected = sum(Payment.amount) on those charges where paymentDate in fiscal year
   */
  async function computeIncomeLineItem(
    quotaType: 'ORDINARY' | 'EXTRAORDINARY' | 'RESERVE_FUND',
  ): Promise<IncomeLineItem> {
    if (!budget) {
      return { invoiced: ZERO, collected: ZERO, outstanding: ZERO };
    }

    // Invoiced: sum of charge amounts for this quota type within fiscal year
    const invoicedRows = await prisma.$queryRaw<Array<{ total: string }>>`
      SELECT CAST(COALESCE(SUM(c.amount), 0) AS TEXT) AS total
      FROM "Charge" c
      JOIN "Quota" q ON q.id = c."quotaId"
      WHERE c."condominiumId" = ${condominiumId}
        AND q."budgetId" = ${budget.id}
        AND q.type = ${quotaType}::"QuotaType"
        AND c."dueDate" >= ${yearStart}
        AND c."dueDate" <= ${yearEnd}
    `;

    // Collected: sum of payments on those charges within fiscal year
    const collectedRows = await prisma.$queryRaw<Array<{ total: string }>>`
      SELECT CAST(COALESCE(SUM(p.amount), 0) AS TEXT) AS total
      FROM "Payment" p
      JOIN "Charge" c ON c.id = p."chargeId"
      JOIN "Quota" q ON q.id = c."quotaId"
      WHERE p."condominiumId" = ${condominiumId}
        AND q."budgetId" = ${budget.id}
        AND q.type = ${quotaType}::"QuotaType"
        AND p."paymentDate" >= ${yearStart}
        AND p."paymentDate" <= ${yearEnd}
    `;

    const invoiced = new Prisma.Decimal(invoicedRows[0]?.total ?? '0');
    const collected = new Prisma.Decimal(collectedRows[0]?.total ?? '0');
    const outstanding = invoiced.sub(collected).lt(ZERO) ? ZERO : invoiced.sub(collected);

    return { invoiced, collected, outstanding };
  }

  // Compute all income lines in parallel
  const [ordinary, extraordinary, reserveFund] = await Promise.all([
    computeIncomeLineItem('ORDINARY'),
    computeIncomeLineItem('EXTRAORDINARY'),
    computeIncomeLineItem('RESERVE_FUND'),
  ]);

  // Penalties charged: sum of Charge.amount where kind=PENALTY and createdAt in fiscal year
  const penaltyChargedRows = await prisma.$queryRaw<Array<{ total: string }>>`
    SELECT CAST(COALESCE(SUM(c.amount), 0) AS TEXT) AS total
    FROM "Charge" c
    WHERE c."condominiumId" = ${condominiumId}
      AND c.kind = 'PENALTY'
      AND c."createdAt" >= ${yearStart}
      AND c."createdAt" <= ${yearEnd}
  `;

  // Penalties collected: sum of payments on penalty charges where paymentDate in fiscal year
  const penaltyCollectedRows = await prisma.$queryRaw<Array<{ total: string }>>`
    SELECT CAST(COALESCE(SUM(p.amount), 0) AS TEXT) AS total
    FROM "Payment" p
    JOIN "Charge" c ON c.id = p."chargeId"
    WHERE p."condominiumId" = ${condominiumId}
      AND c.kind = 'PENALTY'
      AND p."paymentDate" >= ${yearStart}
      AND p."paymentDate" <= ${yearEnd}
  `;

  const penaltyCharged = new Prisma.Decimal(penaltyChargedRows[0]?.total ?? '0');
  const penaltyCollected = new Prisma.Decimal(penaltyCollectedRows[0]?.total ?? '0');

  const totalCollected = ordinary.collected
    .add(extraordinary.collected)
    .add(reserveFund.collected)
    .add(penaltyCollected);

  return {
    ordinary,
    extraordinary,
    reserveFund,
    penalties: { charged: penaltyCharged, collected: penaltyCollected },
    totalCollected,
  };
}

// ---------------------------------------------------------------------------
// getReserveFundYearSummary
// ---------------------------------------------------------------------------

/**
 * Returns the reserve fund year summary for the given condominium and fiscal year.
 *
 * Logic:
 *  - Opening balance: sum of paidAmount on PAID RESERVE_FUND charges with dueDate < Jan 1
 *  - Contributions:   sum of paidAmount on PAID RESERVE_FUND charges with dueDate in fiscal year
 *  - Disbursements:   0 (ADR-4: deferred — chargedToReserve field exists but no logic yet)
 *  - Closing balance: Opening + Contributions - Disbursements
 *
 * Uses Charge.paidAmount (not Payment.amount) to capture partial payments.
 * Strictly scoped by dueDate for opening vs. contributions split (ADR-3).
 */
export async function getReserveFundYearSummary(
  prisma: PrismaClient,
  condominiumId: string,
  fiscalYear: number,
): Promise<ReserveFundYearSummary> {
  const yearStart = new Date(fiscalYear, 0, 1);
  const yearEnd = new Date(fiscalYear, 11, 31, 23, 59, 59, 999);

  // Opening balance: PAID RESERVE_FUND charges with dueDate < Jan 1 of fiscal year
  const openingRows = await prisma.$queryRaw<Array<{ total: string }>>`
    SELECT CAST(COALESCE(SUM(c."paidAmount"), 0) AS TEXT) AS total
    FROM "Charge" c
    JOIN "Quota" q ON q.id = c."quotaId"
    WHERE c."condominiumId" = ${condominiumId}
      AND q.type = 'RESERVE_FUND'
      AND c.status = 'PAID'
      AND c."dueDate" < ${yearStart}
  `;

  // Contributions: PAID RESERVE_FUND charges with dueDate within fiscal year
  const contributionRows = await prisma.$queryRaw<Array<{ total: string }>>`
    SELECT CAST(COALESCE(SUM(c."paidAmount"), 0) AS TEXT) AS total
    FROM "Charge" c
    JOIN "Quota" q ON q.id = c."quotaId"
    WHERE c."condominiumId" = ${condominiumId}
      AND q.type = 'RESERVE_FUND'
      AND c.status = 'PAID'
      AND c."dueDate" >= ${yearStart}
      AND c."dueDate" <= ${yearEnd}
  `;

  const openingBalance = new Prisma.Decimal(openingRows[0]?.total ?? '0');
  const contributionsThisYear = new Prisma.Decimal(contributionRows[0]?.total ?? '0');
  const disbursements = ZERO; // ADR-4: deferred
  const closingBalance = openingBalance.add(contributionsThisYear).sub(disbursements);

  return {
    openingBalance,
    contributionsThisYear,
    disbursements,
    closingBalance,
  };
}
