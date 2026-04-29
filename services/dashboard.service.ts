import { Prisma } from '@prisma/client';
import type { PrismaClient, ChargeKind } from '@prisma/client';
import { getReserveFundStatus as _getReserveFundStatus } from './reserve-fund.service';
import type { ReserveFundStatus } from './reserve-fund.service';

// ---------------------------------------------------------------------------
// Re-export ReserveFundStatus so callers can import it from here if convenient
// ---------------------------------------------------------------------------

export type { ReserveFundStatus };

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface DashboardKPIs {
  balance: Prisma.Decimal;
  outstanding: Prisma.Decimal;
  overdue: Prisma.Decimal;
  openTickets: number;
  trends: {
    /** Percentage change in balance vs previous month. 0 when previous = 0. */
    balance: number;
    /** Percentage change in outstanding vs previous month. 0 when previous = 0. */
    outstanding: number;
    /** Percentage change in overdue vs previous month. 0 when previous = 0. */
    overdue: number;
  };
}

export interface RevenueExpensesPoint {
  month: string; // "YYYY-MM"
  revenue: Prisma.Decimal;
  expenses: Prisma.Decimal;
}

export type CollectionStatusByKind = Record<ChargeKind, Prisma.Decimal>;

export interface CollectionStatus {
  paid: { amount: Prisma.Decimal; count: number };
  pending: { amount: Prisma.Decimal; count: number };
  overdue: { amount: Prisma.Decimal; count: number };
  /** Breakdown of the period totals by charge kind. */
  byKind: {
    paid: CollectionStatusByKind;
    pending: CollectionStatusByKind;
    overdue: CollectionStatusByKind;
  };
}

export interface TopDebtor {
  unitId: string;
  unitName: string;
  ownerName: string;
  totalOutstanding: Prisma.Decimal;
  chargeCount: number;
  /** True iff every outstanding charge for this unit has kind=PENALTY */
  allChargesArePenalty: boolean;
}

export interface ExpensesByCategory {
  category: string;
  total: Prisma.Decimal;
  percentage: number;
}

export interface DateRange {
  start: Date;
  end: Date;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Compute percentage change: ((current - previous) / previous) * 100.
 * Returns 0 when previous is zero to avoid division-by-zero.
 * Result is rounded to one decimal place.
 */
function percentageChange(
  current: Prisma.Decimal,
  previous: Prisma.Decimal,
): number {
  if (previous.isZero()) return 0;
  return Number(
    current.sub(previous).div(previous).mul(new Prisma.Decimal(100)).toFixed(1),
  );
}

/**
 * Build the first and last date of a calendar month given a reference Date.
 */
function monthBoundaries(ref: Date): { start: Date; end: Date } {
  const year = ref.getFullYear();
  const month = ref.getMonth(); // 0-based
  const start = new Date(year, month, 1);
  const end = new Date(year, month + 1, 0); // last day of month
  return { start, end };
}

/**
 * Build the first and last date of a fiscal year.
 */
function fiscalYearBoundaries(fiscalYear: number): { start: Date; end: Date } {
  return {
    start: new Date(fiscalYear, 0, 1),
    end: new Date(fiscalYear, 11, 31, 23, 59, 59, 999),
  };
}

/**
 * Format a Date as "YYYY-MM".
 */
function toYearMonth(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/**
 * Enumerate all "YYYY-MM" strings between two dates (inclusive, by month).
 */
function enumerateMonths(start: Date, end: Date): string[] {
  const months: string[] = [];
  let current = new Date(start.getFullYear(), start.getMonth(), 1);
  const last = new Date(end.getFullYear(), end.getMonth(), 1);
  while (current <= last) {
    months.push(toYearMonth(current));
    current = new Date(current.getFullYear(), current.getMonth() + 1, 1);
  }
  return months;
}

const ZERO = new Prisma.Decimal(0);

function emptyByKind(): CollectionStatusByKind {
  return {
    BUDGET: new Prisma.Decimal(0),
    PENALTY: new Prisma.Decimal(0),
    ADJUSTMENT: new Prisma.Decimal(0),
  };
}

// ---------------------------------------------------------------------------
// getDashboardKPIs
// ---------------------------------------------------------------------------

/**
 * Returns high-level KPI metrics for a condominium's financial dashboard.
 *
 * - balance: total payments received minus total expenses for the fiscal year
 * - outstanding: sum of (amount − paidAmount) for all PENDING/PARTIAL charges
 *   across ALL charge kinds (BUDGET, PENALTY, ADJUSTMENT)
 * - overdue: same but limited to charges past their dueDate
 * - openTickets: count of tickets with status != RESOLVED and != CLOSED
 * - trends: month-over-month percentage change for balance/outstanding/overdue
 *
 * Charge.quotaId is nullable (PENALTY/ADJUSTMENT) — no joins on quota here.
 * Charge.amount may be negative for ADJUSTMENT — we do NOT use Math.abs().
 */
export async function getDashboardKPIs(
  prisma: PrismaClient,
  condominiumId: string,
  fiscalYear: number,
): Promise<DashboardKPIs> {
  const { start: yearStart, end: yearEnd } = fiscalYearBoundaries(fiscalYear);

  const now = new Date();
  const currentMonthBounds = monthBoundaries(now);

  // Previous month
  const prevMonthRef = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonthBounds = monthBoundaries(prevMonthRef);

  // --- Balance: revenue - expenses for fiscal year ---
  const [revenueResult, expenseResult] = await prisma.$transaction([
    prisma.payment.aggregate({
      where: {
        condominiumId,
        paymentDate: { gte: yearStart, lte: yearEnd },
      },
      _sum: { amount: true },
    }),
    prisma.expense.aggregate({
      where: {
        condominiumId,
        deletedAt: null,
        date: { gte: yearStart, lte: yearEnd },
      },
      _sum: { amount: true },
    }),
  ]);

  const totalRevenue = revenueResult._sum.amount ?? ZERO;
  const totalExpenses = expenseResult._sum.amount ?? ZERO;
  const balance = totalRevenue.sub(totalExpenses);

  // --- Previous month balance for trend ---
  const [prevRevResult, prevExpResult] = await prisma.$transaction([
    prisma.payment.aggregate({
      where: {
        condominiumId,
        paymentDate: {
          gte: prevMonthBounds.start,
          lte: prevMonthBounds.end,
        },
      },
      _sum: { amount: true },
    }),
    prisma.expense.aggregate({
      where: {
        condominiumId,
        deletedAt: null,
        date: {
          gte: prevMonthBounds.start,
          lte: prevMonthBounds.end,
        },
      },
      _sum: { amount: true },
    }),
  ]);

  const prevBalance = (prevRevResult._sum.amount ?? ZERO).sub(
    prevExpResult._sum.amount ?? ZERO,
  );

  // --- Current month balance for trend baseline ---
  const [currRevResult, currExpResult] = await prisma.$transaction([
    prisma.payment.aggregate({
      where: {
        condominiumId,
        paymentDate: {
          gte: currentMonthBounds.start,
          lte: currentMonthBounds.end,
        },
      },
      _sum: { amount: true },
    }),
    prisma.expense.aggregate({
      where: {
        condominiumId,
        deletedAt: null,
        date: {
          gte: currentMonthBounds.start,
          lte: currentMonthBounds.end,
        },
      },
      _sum: { amount: true },
    }),
  ]);

  const currentMonthBalance = (currRevResult._sum.amount ?? ZERO).sub(
    currExpResult._sum.amount ?? ZERO,
  );

  // --- Outstanding: all PENDING/PARTIAL/OVERDUE charges, any kind ---
  // outstanding = sum(amount - paidAmount) for status IN [PENDING, PARTIAL, OVERDUE]
  // We aggregate amount and paidAmount separately to use Prisma's _sum.
  const [outstandingAmountResult, outstandingPaidResult] = await prisma.$transaction([
    prisma.charge.aggregate({
      where: {
        condominiumId,
        status: { in: ['PENDING', 'PARTIAL', 'OVERDUE'] },
      },
      _sum: { amount: true },
    }),
    prisma.charge.aggregate({
      where: {
        condominiumId,
        status: { in: ['PENDING', 'PARTIAL', 'OVERDUE'] },
      },
      _sum: { paidAmount: true },
    }),
  ]);

  const outstanding = (outstandingAmountResult._sum.amount ?? ZERO).sub(
    outstandingPaidResult._sum.paidAmount ?? ZERO,
  );

  // --- Previous month outstanding (snapshot: outstanding as of prev month end) ---
  // We approximate by looking at charges that were PENDING/PARTIAL/OVERDUE with dueDate <= prevMonthEnd
  const [prevOutAmtResult, prevOutPaidResult] = await prisma.$transaction([
    prisma.charge.aggregate({
      where: {
        condominiumId,
        status: { in: ['PENDING', 'PARTIAL', 'OVERDUE'] },
        dueDate: { lte: prevMonthBounds.end },
      },
      _sum: { amount: true },
    }),
    prisma.charge.aggregate({
      where: {
        condominiumId,
        status: { in: ['PENDING', 'PARTIAL', 'OVERDUE'] },
        dueDate: { lte: prevMonthBounds.end },
      },
      _sum: { paidAmount: true },
    }),
  ]);

  const prevOutstanding = (prevOutAmtResult._sum.amount ?? ZERO).sub(
    prevOutPaidResult._sum.paidAmount ?? ZERO,
  );

  // --- Overdue: PENDING/PARTIAL/OVERDUE charges past their dueDate ---
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [overdueAmtResult, overduePaidResult] = await prisma.$transaction([
    prisma.charge.aggregate({
      where: {
        condominiumId,
        status: { in: ['PENDING', 'PARTIAL', 'OVERDUE'] },
        dueDate: { lt: today },
      },
      _sum: { amount: true },
    }),
    prisma.charge.aggregate({
      where: {
        condominiumId,
        status: { in: ['PENDING', 'PARTIAL', 'OVERDUE'] },
        dueDate: { lt: today },
      },
      _sum: { paidAmount: true },
    }),
  ]);

  const overdue = (overdueAmtResult._sum.amount ?? ZERO).sub(
    overduePaidResult._sum.paidAmount ?? ZERO,
  );

  // --- Previous month overdue ---
  const [prevOvAmtResult, prevOvPaidResult] = await prisma.$transaction([
    prisma.charge.aggregate({
      where: {
        condominiumId,
        status: { in: ['PENDING', 'PARTIAL', 'OVERDUE'] },
        dueDate: { lt: prevMonthBounds.start },
      },
      _sum: { amount: true },
    }),
    prisma.charge.aggregate({
      where: {
        condominiumId,
        status: { in: ['PENDING', 'PARTIAL', 'OVERDUE'] },
        dueDate: { lt: prevMonthBounds.start },
      },
      _sum: { paidAmount: true },
    }),
  ]);

  const prevOverdue = (prevOvAmtResult._sum.amount ?? ZERO).sub(
    prevOvPaidResult._sum.paidAmount ?? ZERO,
  );

  // --- Open tickets ---
  const openTickets = await prisma.ticket.count({
    where: {
      condominiumId,
      status: { notIn: ['RESOLVED', 'CLOSED'] },
    },
  });

  return {
    balance,
    outstanding,
    overdue,
    openTickets,
    trends: {
      balance: percentageChange(currentMonthBalance, prevBalance),
      outstanding: percentageChange(outstanding, prevOutstanding),
      overdue: percentageChange(overdue, prevOverdue),
    },
  };
}

// ---------------------------------------------------------------------------
// getRevenueVsExpenses
// ---------------------------------------------------------------------------

/**
 * Returns a monthly breakdown of collected payments (revenue) and expenses
 * for the given date range. Months with no data receive zero values.
 *
 * Revenue = all payments regardless of charge kind (payments don't carry kind).
 */
export async function getRevenueVsExpenses(
  prisma: PrismaClient,
  condominiumId: string,
  dateRange: DateRange,
): Promise<RevenueExpensesPoint[]> {
  const { start, end } = dateRange;

  // Payments grouped by month using $queryRaw for reliable month truncation
  const revenueRows = await prisma.$queryRaw<
    Array<{ month: string; total: string }>
  >`
    SELECT
      TO_CHAR(DATE_TRUNC('month', "paymentDate"), 'YYYY-MM') AS month,
      CAST(SUM(amount) AS TEXT) AS total
    FROM "Payment"
    WHERE "condominiumId" = ${condominiumId}
      AND "paymentDate" >= ${start}
      AND "paymentDate" <= ${end}
    GROUP BY DATE_TRUNC('month', "paymentDate")
    ORDER BY DATE_TRUNC('month', "paymentDate")
  `;

  // Expenses grouped by month
  const expenseRows = await prisma.$queryRaw<
    Array<{ month: string; total: string }>
  >`
    SELECT
      TO_CHAR(DATE_TRUNC('month', date), 'YYYY-MM') AS month,
      CAST(SUM(amount) AS TEXT) AS total
    FROM "Expense"
    WHERE "condominiumId" = ${condominiumId}
      AND date >= ${start}
      AND date <= ${end}
      AND "deletedAt" IS NULL
    GROUP BY DATE_TRUNC('month', date)
    ORDER BY DATE_TRUNC('month', date)
  `;

  // Build lookup maps
  const revenueMap = new Map<string, Prisma.Decimal>();
  for (const row of revenueRows) {
    revenueMap.set(row.month, new Prisma.Decimal(row.total));
  }

  const expenseMap = new Map<string, Prisma.Decimal>();
  for (const row of expenseRows) {
    expenseMap.set(row.month, new Prisma.Decimal(row.total));
  }

  // Fill all months in range with zero where missing
  const allMonths = enumerateMonths(start, end);
  return allMonths.map((month) => ({
    month,
    revenue: revenueMap.get(month) ?? ZERO,
    expenses: expenseMap.get(month) ?? ZERO,
  }));
}

// ---------------------------------------------------------------------------
// getCollectionStatus
// ---------------------------------------------------------------------------

/**
 * Returns the collection status for charges in the given month.
 *
 * Segments charges into paid, pending, and overdue.
 * Overdue = PENDING/PARTIAL + past due date.
 *
 * Includes a `byKind` breakdown (BUDGET/PENALTY/ADJUSTMENT) per the addendum.
 * All charge kinds are included; quotaId may be null for PENALTY/ADJUSTMENT — safe.
 * ADJUSTMENT charges may have negative amounts — we respect the sign.
 */
export async function getCollectionStatus(
  prisma: PrismaClient,
  condominiumId: string,
  month: Date,
): Promise<CollectionStatus> {
  const { start: monthStart, end: monthEnd } = monthBoundaries(month);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Fetch all charges with dueDate in the given month
  const charges = await prisma.charge.findMany({
    where: {
      condominiumId,
      dueDate: { gte: monthStart, lte: monthEnd },
    },
    select: {
      amount: true,
      paidAmount: true,
      status: true,
      dueDate: true,
      kind: true,
    },
  });

  const paid = { amount: ZERO, count: 0 };
  const pending = { amount: ZERO, count: 0 };
  const overdue = { amount: ZERO, count: 0 };

  const byKind = {
    paid: emptyByKind(),
    pending: emptyByKind(),
    overdue: emptyByKind(),
  };

  for (const charge of charges) {
    const kind = charge.kind as ChargeKind;
    const amt = charge.amount;
    const outstanding = charge.amount.sub(charge.paidAmount);

    if (charge.status === 'PAID') {
      paid.amount = paid.amount.add(amt);
      paid.count++;
      byKind.paid[kind] = byKind.paid[kind].add(amt);
    } else if (
      charge.status === 'OVERDUE' ||
      ((charge.status === 'PENDING' || charge.status === 'PARTIAL') &&
        charge.dueDate < today)
    ) {
      // Overdue: status=OVERDUE (set by daily sweep), or unpaid/partial past due date
      overdue.amount = overdue.amount.add(outstanding);
      overdue.count++;
      byKind.overdue[kind] = byKind.overdue[kind].add(outstanding);
    } else {
      // PENDING or PARTIAL but not yet overdue
      pending.amount = pending.amount.add(outstanding);
      pending.count++;
      byKind.pending[kind] = byKind.pending[kind].add(outstanding);
    }
  }

  return { paid, pending, overdue, byKind };
}

// ---------------------------------------------------------------------------
// getTopDebtors
// ---------------------------------------------------------------------------

/**
 * Returns units ranked by total outstanding balance (descending).
 * Aggregates across ALL charge kinds. quotaId may be null — no quota join needed.
 * Uses $queryRaw for GROUP BY with unit joins to get identifier + owner name.
 *
 * allChargesArePenalty: true iff every outstanding charge for the unit has kind=PENALTY.
 * This powers the "Penalty only" badge on the dashboard (per spec amendment from PR #214).
 */
export async function getTopDebtors(
  prisma: PrismaClient,
  condominiumId: string,
  limit = 5,
): Promise<TopDebtor[]> {
  // We use $queryRaw to do the aggregation in SQL for performance.
  // allChargesArePenalty: COUNT(DISTINCT kind) = 1 AND MAX(kind) = 'PENALTY'
  // quotaId is nullable (PENALTY/ADJUSTMENT charges) — no quota join needed.
  const rows = await prisma.$queryRaw<
    Array<{
      unitId: string;
      unitName: string;
      ownerName: string | null;
      totalOutstanding: string;
      chargeCount: string;
      allChargesArePenalty: boolean;
    }>
  >`
    SELECT
      u.id                                                  AS "unitId",
      u.identifier                                          AS "unitName",
      owner.name                                            AS "ownerName",
      CAST(SUM(c.amount - c."paidAmount") AS TEXT)         AS "totalOutstanding",
      CAST(COUNT(c.id) AS TEXT)                            AS "chargeCount",
      (COUNT(DISTINCT c.kind) = 1 AND MAX(c.kind) = 'PENALTY') AS "allChargesArePenalty"
    FROM "Charge" c
    JOIN "Unit" u ON u.id = c."unitId"
    LEFT JOIN "User" owner ON owner.id = u."currentOwnerId"
    WHERE c."condominiumId" = ${condominiumId}
      AND c.status IN ('PENDING', 'PARTIAL', 'OVERDUE')
    GROUP BY u.id, u.identifier, owner.name
    HAVING SUM(c.amount - c."paidAmount") > 0
    ORDER BY SUM(c.amount - c."paidAmount") DESC
    LIMIT ${limit}
  `;

  return rows.map((row) => ({
    unitId: row.unitId,
    unitName: row.unitName,
    ownerName: row.ownerName ?? 'Unknown',
    totalOutstanding: new Prisma.Decimal(row.totalOutstanding),
    chargeCount: Number(row.chargeCount),
    allChargesArePenalty: Boolean(row.allChargesArePenalty),
  }));
}

// ---------------------------------------------------------------------------
// getExpensesByCategory
// ---------------------------------------------------------------------------

/**
 * Returns expense totals grouped by category for a donut chart.
 * Percentage is calculated relative to the total expenses in the date range.
 * Soft-deleted expenses are excluded.
 */
export async function getExpensesByCategory(
  prisma: PrismaClient,
  condominiumId: string,
  dateRange: DateRange,
): Promise<ExpensesByCategory[]> {
  const { start, end } = dateRange;

  const grouped = await prisma.expense.groupBy({
    by: ['category'],
    where: {
      condominiumId,
      deletedAt: null,
      date: { gte: start, lte: end },
    },
    _sum: { amount: true },
    orderBy: { _sum: { amount: 'desc' } },
  });

  const grandTotal = grouped.reduce(
    (sum, row) => sum.add(row._sum.amount ?? ZERO),
    ZERO,
  );

  if (grandTotal.isZero()) return [];

  return grouped.map((row) => {
    const total = row._sum.amount ?? ZERO;
    const percentage =
      grandTotal.gt(ZERO)
        ? Number(
            total
              .div(grandTotal)
              .mul(new Prisma.Decimal(100))
              .toFixed(1),
          )
        : 0;
    return {
      category: row.category,
      total,
      percentage,
    };
  });
}

// ---------------------------------------------------------------------------
// getReserveFundStatus
// ---------------------------------------------------------------------------

/**
 * Delegates entirely to `services/reserve-fund.service.ts` (post-#192).
 * That service already:
 *  - reads minimumRequired from the active AnnualBudget snapshot (with condo fallback)
 *  - computes isCompliant = balance >= minimumRequired
 *  - returns monthlyContribution + 12-month history
 *
 * The return shape is aliased to the dashboard-facing name for clarity,
 * and we re-map field names to match the shape specified in issue #53.
 */
export async function getReserveFundStatus(
  prisma: PrismaClient,
  condominiumId: string,
): Promise<{
  balance: Prisma.Decimal;
  minimumRequired: Prisma.Decimal;
  monthlyContribution: Prisma.Decimal;
  reserveFundPercentage: Prisma.Decimal;
  isCompliant: boolean;
  history: Array<{ month: string; balance: Prisma.Decimal }>;
}> {
  const status = await _getReserveFundStatus(prisma, condominiumId);

  return {
    balance: status.currentBalance,
    minimumRequired: status.minimumRequired,
    monthlyContribution: status.monthlyContribution,
    reserveFundPercentage: status.reserveFundPercentage,
    isCompliant: status.isCompliant,
    history: status.monthlyHistory.map((h) => ({
      month: h.month,
      balance: h.amount,
    })),
  };
}
