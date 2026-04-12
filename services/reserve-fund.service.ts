import { Prisma } from '@prisma/client';
import type { PrismaClient } from '@prisma/client';
import { getActiveBudget } from './budget.service';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ReserveFundStatus {
  currentBalance: Prisma.Decimal;
  minimumRequired: Prisma.Decimal;
  isCompliant: boolean;
  monthlyContribution: Prisma.Decimal;
  reserveFundPercentage: Prisma.Decimal;
  monthlyHistory: Array<{
    month: string; // "2025-12", "2026-01", etc.
    amount: Prisma.Decimal;
  }>;
}

// ---------------------------------------------------------------------------
// Service functions
// ---------------------------------------------------------------------------

/**
 * Get the reserve fund tracking status for a condominium.
 *
 * Returns:
 * - currentBalance: Sum of paidAmount from RESERVE_FUND quota charges with status PAID
 * - minimumRequired: 10% of sum of all ORDINARY quotas for the current fiscal year
 * - isCompliant: true if currentBalance >= minimumRequired
 * - monthlyContribution: Most recent RESERVE_FUND quota's totalAmount
 * - monthlyHistory: Last 12 months of reserve fund contributions with carry-forward
 */
export async function getReserveFundStatus(
  prisma: PrismaClient,
  condominiumId: string,
): Promise<ReserveFundStatus> {
  // Fetch condominium for fiscal year and reserveFundPercentage
  const condo = await prisma.condominium.findUniqueOrThrow({
    where: { id: condominiumId },
    select: { fiscalYear: true, reserveFundPercentage: true },
  });

  const fiscalYear = condo.fiscalYear;

  // Fetch active budget to get the reserve fund percentage
  const activeBudget = await getActiveBudget(prisma, condominiumId, fiscalYear);
  const rfPct: Prisma.Decimal = activeBudget
    ? activeBudget.reserveFundPercentage
    : new Prisma.Decimal(condo.reserveFundPercentage);

  // 1. Calculate current balance: sum of paidAmount from RESERVE_FUND quotas with PAID status
  const balanceResult = await prisma.charge.aggregate({
    where: {
      condominiumId,
      status: 'PAID',
      quota: { type: 'RESERVE_FUND' },
    },
    _sum: { paidAmount: true },
  });

  const currentBalance = balanceResult._sum.paidAmount ?? new Prisma.Decimal(0);

  // 2. Calculate minimum required: 10% of sum of ORDINARY quotas for current fiscal year
  const ordinaryQuotaResult = await prisma.quota.aggregate({
    where: {
      condominiumId,
      type: 'ORDINARY',
      periodStart: {
        gte: new Date(`${fiscalYear}-01-01`),
      },
      periodEnd: {
        lte: new Date(`${fiscalYear}-12-31`),
      },
    },
    _sum: { totalAmount: true },
  });

  const ordinarySumForYear = ordinaryQuotaResult._sum.totalAmount ?? new Prisma.Decimal(0);
  const minimumRequired = ordinarySumForYear.mul(rfPct).div(new Prisma.Decimal(100)).toDecimalPlaces(2);

  const isCompliant = currentBalance.gte(minimumRequired);

  // 3. Get most recent RESERVE_FUND quota's totalAmount
  const latestReserveFund = await prisma.quota.findFirst({
    where: {
      condominiumId,
      type: 'RESERVE_FUND',
    },
    select: { totalAmount: true },
    orderBy: { periodEnd: 'desc' },
  });

  const monthlyContribution = latestReserveFund?.totalAmount ?? new Prisma.Decimal(0);

  // 4. Get last 12 months of reserve fund contributions with carry-forward
  const monthlyHistory = await calculateMonthlyHistory(
    prisma,
    condominiumId,
    12,
  );

  return {
    currentBalance,
    minimumRequired,
    isCompliant,
    monthlyContribution,
    reserveFundPercentage: rfPct,
    monthlyHistory,
  };
}

/**
 * Calculate the last N months of reserve fund contributions.
 * If a month has no contribution, carry forward the previous month's amount.
 */
async function calculateMonthlyHistory(
  prisma: PrismaClient,
  condominiumId: string,
  months: number,
): Promise<Array<{ month: string; amount: Prisma.Decimal }>> {
  const today = new Date();
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth() + 1;

  // Generate list of the last N months (YYYY-MM format)
  const monthList: string[] = [];
  for (let i = months - 1; i >= 0; i--) {
    let year = currentYear;
    let month = currentMonth - i;

    if (month <= 0) {
      year -= 1;
      month += 12;
    }

    const monthStr = String(month).padStart(2, '0');
    monthList.push(`${year}-${monthStr}`);
  }

  // Fetch all RESERVE_FUND quotas for the last 12 months
  const startDate = new Date();
  startDate.setMonth(startDate.getMonth() - months);
  startDate.setDate(1);

  const endDate = new Date();
  endDate.setMonth(endDate.getMonth() + 1);
  endDate.setDate(1);

  const quotas = await prisma.quota.findMany({
    where: {
      condominiumId,
      type: 'RESERVE_FUND',
      periodStart: {
        gte: startDate,
      },
      periodEnd: {
        lt: endDate,
      },
    },
    select: {
      totalAmount: true,
      periodEnd: true,
    },
    orderBy: { periodEnd: 'asc' },
  });

  // Group by month (YYYY-MM)
  const monthMap = new Map<string, Prisma.Decimal>();
  for (const quota of quotas) {
    const year = quota.periodEnd.getFullYear();
    const month = String(quota.periodEnd.getMonth() + 1).padStart(2, '0');
    const monthKey = `${year}-${month}`;
    monthMap.set(monthKey, quota.totalAmount);
  }

  // Build history with carry-forward
  const history: Array<{ month: string; amount: Prisma.Decimal }> = [];
  let lastAmount = new Prisma.Decimal(0);

  for (const month of monthList) {
    const amount = monthMap.get(month) ?? lastAmount;
    history.push({ month, amount });
    lastAmount = amount;
  }

  return history;
}
