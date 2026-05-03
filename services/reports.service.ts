/**
 * Reports Service
 *
 * Provides financial report aggregations for the Reports Page (Epic 6, Issue #62).
 *
 * Three main functions:
 *  - getBalanceSheet   — 5-line revenue split + expenses by category + net balance
 *  - getPaymentList    — flat payment list with charge-kind context
 *  - getExpenseList    — flat expense list
 *
 * All monetary values use Prisma.Decimal. All queries are multi-tenant safe
 * (condominiumId filter on every query). Charge.quotaId is nullable for
 * PENALTY and ADJUSTMENT charges — all quota joins are LEFT JOINs.
 */

import { Prisma } from '@prisma/client';
import type { PrismaClient } from '@prisma/client';
import { getReserveFundStatus } from './reserve-fund.service';
import {
  getBudgetExecution,
  getBudgetIncomeTracking,
  getReserveFundYearSummary,
  type BudgetExecutionResult,
  type BudgetIncomeTracking,
  type ReserveFundYearSummary,
} from './budget-execution.service';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const ZERO = new Prisma.Decimal(0);

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface BalanceSheetRevenue {
  ordinaryFees: Prisma.Decimal;
  extraordinaryFees: Prisma.Decimal;
  reserveFundContributions: Prisma.Decimal;
  penaltyIncome: Prisma.Decimal;
  /** May be negative (credit adjustment). Preserve sign. */
  adjustments: Prisma.Decimal;
  total: Prisma.Decimal;
}

export interface BalanceSheetExpenseItem {
  category: string;
  amount: Prisma.Decimal;
}

export interface BalanceSheet {
  condominiumId: string;
  startDate: Date;
  endDate: Date;
  revenue: BalanceSheetRevenue;
  expenses: BalanceSheetExpenseItem[];
  totalExpenses: Prisma.Decimal;
  netBalance: Prisma.Decimal;
  /** Reserve fund balance at end of period (informational, not a revenue item) */
  reserveFundBalance: Prisma.Decimal;
}

export interface PaymentListItem {
  id: string;
  paymentDate: Date;
  unitIdentifier: string;
  ownerName: string;
  amount: Prisma.Decimal;
  method: string;
  reference: string | null;
  receiptNumber: string;
  /** Comma-separated charge kinds allocated by this payment (e.g. "BUDGET", "PENALTY") */
  chargeKinds: string;
}

export interface ExpenseListItem {
  id: string;
  date: Date;
  category: string;
  supplier: string | null;
  description: string;
  amount: Prisma.Decimal;
}

// ---------------------------------------------------------------------------
// getBalanceSheet
// ---------------------------------------------------------------------------

/**
 * Returns a full balance sheet for the given period.
 *
 * Revenue lines (per spec mapping table):
 *  - Ordinary Fees Collected  : payments on kind=BUDGET + quota.type=ORDINARY
 *  - Extraordinary Fees Collected: payments on kind=BUDGET + quota.type=EXTRAORDINARY
 *  - Reserve Fund Contributions: payments on charges where quota.type=RESERVE_FUND
 *  - Penalty Income           : payments on kind=PENALTY charges
 *  - Adjustments              : sum of kind=ADJUSTMENT charges (sign preserved)
 *
 * Charge.quotaId is nullable for PENALTY/ADJUSTMENT — LEFT JOINs used throughout.
 */
export async function getBalanceSheet(
  prisma: PrismaClient,
  condominiumId: string,
  startDate: Date,
  endDate: Date,
): Promise<BalanceSheet> {
  // --- Revenue: Ordinary Fees (BUDGET + ORDINARY) ---
  const ordinaryRows = await prisma.$queryRaw<Array<{ total: string }>>`
    SELECT CAST(COALESCE(SUM(p.amount), 0) AS TEXT) AS total
    FROM "Payment" p
    JOIN "Charge" c ON c.id = p."chargeId"
    LEFT JOIN "Quota" q ON q.id = c."quotaId"
    WHERE p."condominiumId" = ${condominiumId}
      AND p."paymentDate" >= ${startDate}
      AND p."paymentDate" <= ${endDate}
      AND c.kind = 'BUDGET'
      AND q.type = 'ORDINARY'
  `;

  // --- Revenue: Extraordinary Fees (BUDGET + EXTRAORDINARY) ---
  const extraordinaryRows = await prisma.$queryRaw<Array<{ total: string }>>`
    SELECT CAST(COALESCE(SUM(p.amount), 0) AS TEXT) AS total
    FROM "Payment" p
    JOIN "Charge" c ON c.id = p."chargeId"
    LEFT JOIN "Quota" q ON q.id = c."quotaId"
    WHERE p."condominiumId" = ${condominiumId}
      AND p."paymentDate" >= ${startDate}
      AND p."paymentDate" <= ${endDate}
      AND c.kind = 'BUDGET'
      AND q.type = 'EXTRAORDINARY'
  `;

  // --- Revenue: Reserve Fund Contributions (any kind + RESERVE_FUND quota) ---
  const reserveFundRows = await prisma.$queryRaw<Array<{ total: string }>>`
    SELECT CAST(COALESCE(SUM(p.amount), 0) AS TEXT) AS total
    FROM "Payment" p
    JOIN "Charge" c ON c.id = p."chargeId"
    LEFT JOIN "Quota" q ON q.id = c."quotaId"
    WHERE p."condominiumId" = ${condominiumId}
      AND p."paymentDate" >= ${startDate}
      AND p."paymentDate" <= ${endDate}
      AND q.type = 'RESERVE_FUND'
  `;

  // --- Revenue: Penalty Income (kind=PENALTY) ---
  const penaltyRows = await prisma.$queryRaw<Array<{ total: string }>>`
    SELECT CAST(COALESCE(SUM(p.amount), 0) AS TEXT) AS total
    FROM "Payment" p
    JOIN "Charge" c ON c.id = p."chargeId"
    WHERE p."condominiumId" = ${condominiumId}
      AND p."paymentDate" >= ${startDate}
      AND p."paymentDate" <= ${endDate}
      AND c.kind = 'PENALTY'
  `;

  // --- Revenue: Adjustments (sum of ADJUSTMENT charges — sign preserved) ---
  // For adjustments we sum the charge amount (not payments) as they represent
  // manual accounting entries. Positive = debit, negative = credit.
  const adjustmentRows = await prisma.$queryRaw<Array<{ total: string }>>`
    SELECT CAST(COALESCE(SUM(c.amount), 0) AS TEXT) AS total
    FROM "Charge" c
    WHERE c."condominiumId" = ${condominiumId}
      AND c.kind = 'ADJUSTMENT'
      AND c."createdAt" >= ${startDate}
      AND c."createdAt" <= ${endDate}
  `;

  const ordinaryFees = new Prisma.Decimal(ordinaryRows[0]?.total ?? '0');
  const extraordinaryFees = new Prisma.Decimal(extraordinaryRows[0]?.total ?? '0');
  const reserveFundContributions = new Prisma.Decimal(reserveFundRows[0]?.total ?? '0');
  const penaltyIncome = new Prisma.Decimal(penaltyRows[0]?.total ?? '0');
  const adjustments = new Prisma.Decimal(adjustmentRows[0]?.total ?? '0');

  const totalRevenue = ordinaryFees
    .add(extraordinaryFees)
    .add(reserveFundContributions)
    .add(penaltyIncome)
    .add(adjustments);

  // --- Expenses: grouped by category ---
  const expenseGroups = await prisma.expense.groupBy({
    by: ['category'],
    where: {
      condominiumId,
      deletedAt: null,
      date: { gte: startDate, lte: endDate },
    },
    _sum: { amount: true },
    orderBy: { _sum: { amount: 'desc' } },
  });

  const expenseItems: BalanceSheetExpenseItem[] = expenseGroups.map((g) => ({
    category: g.category,
    amount: g._sum.amount ?? ZERO,
  }));

  const totalExpenses = expenseItems.reduce(
    (sum, e) => sum.add(e.amount),
    ZERO,
  );

  const netBalance = totalRevenue.sub(totalExpenses);

  // --- Reserve fund balance (informational, not a revenue item) ---
  const reserveFundStatus = await getReserveFundStatus(prisma, condominiumId);

  return {
    condominiumId,
    startDate,
    endDate,
    revenue: {
      ordinaryFees,
      extraordinaryFees,
      reserveFundContributions,
      penaltyIncome,
      adjustments,
      total: totalRevenue,
    },
    expenses: expenseItems,
    totalExpenses,
    netBalance,
    reserveFundBalance: reserveFundStatus.currentBalance,
  };
}

// ---------------------------------------------------------------------------
// getPaymentList
// ---------------------------------------------------------------------------

/**
 * Returns a flat list of payments for accountant auditing.
 * Each row includes the charge kind(s) allocated by this payment.
 * A single payment always maps to exactly one charge (per schema), but
 * multiple payments may share a receipt (FIFO allocation across charges).
 */
export async function getPaymentList(
  prisma: PrismaClient,
  condominiumId: string,
  startDate: Date,
  endDate: Date,
): Promise<PaymentListItem[]> {
  const rows = await prisma.$queryRaw<
    Array<{
      id: string;
      paymentDate: Date;
      unitIdentifier: string;
      ownerName: string | null;
      amount: string;
      method: string;
      reference: string | null;
      receiptNumber: string;
      chargeKind: string;
    }>
  >`
    SELECT
      p.id,
      p."paymentDate",
      u.identifier AS "unitIdentifier",
      owner.name AS "ownerName",
      CAST(p.amount AS TEXT) AS amount,
      p.method,
      p.reference,
      p."receiptNumber",
      c.kind AS "chargeKind"
    FROM "Payment" p
    JOIN "Unit" u ON u.id = p."unitId"
    LEFT JOIN "User" owner ON owner.id = u."currentOwnerId"
    JOIN "Charge" c ON c.id = p."chargeId"
    WHERE p."condominiumId" = ${condominiumId}
      AND p."paymentDate" >= ${startDate}
      AND p."paymentDate" <= ${endDate}
    ORDER BY p."paymentDate" ASC, p."receiptNumber" ASC, p."createdAt" ASC
  `;

  return rows.map((row) => ({
    id: row.id,
    paymentDate: row.paymentDate,
    unitIdentifier: row.unitIdentifier,
    ownerName: row.ownerName ?? 'Unknown',
    amount: new Prisma.Decimal(row.amount),
    method: row.method,
    reference: row.reference,
    receiptNumber: row.receiptNumber,
    chargeKinds: row.chargeKind,
  }));
}

// ---------------------------------------------------------------------------
// getExpenseList
// ---------------------------------------------------------------------------

/**
 * Returns a flat list of expenses for the given period.
 * Soft-deleted expenses are excluded.
 */
export async function getExpenseList(
  prisma: PrismaClient,
  condominiumId: string,
  startDate: Date,
  endDate: Date,
): Promise<ExpenseListItem[]> {
  const expenses = await prisma.expense.findMany({
    where: {
      condominiumId,
      deletedAt: null,
      date: { gte: startDate, lte: endDate },
    },
    select: {
      id: true,
      date: true,
      category: true,
      supplier: true,
      description: true,
      amount: true,
    },
    orderBy: { date: 'asc' },
  });

  return expenses.map((e) => ({
    id: e.id,
    date: e.date,
    category: e.category,
    supplier: e.supplier,
    description: e.description,
    amount: e.amount,
  }));
}

// ---------------------------------------------------------------------------
// getBudgetExecutionReport
// ---------------------------------------------------------------------------

export interface BudgetExecutionReport {
  condominiumId: string;
  fiscalYear: number;
  execution: BudgetExecutionResult;
  income: BudgetIncomeTracking;
  reserveFund: ReserveFundYearSummary;
}

/**
 * Returns a combined budget execution report for the given condominium and fiscal year.
 *
 * Combines:
 *  - getBudgetExecution  — per-category planned vs. actual spending
 *  - getBudgetIncomeTracking — invoiced vs. collected income by quota type
 *  - getReserveFundYearSummary — opening/closing reserve fund balance
 *
 * If no active/superseded budget exists for the fiscal year, returns empty
 * execution data (zero categories) while still returning income and reserve fund data.
 */
export async function getBudgetExecutionReport(
  prisma: PrismaClient,
  condominiumId: string,
  fiscalYear: number,
): Promise<BudgetExecutionReport> {
  // Find the active (or most recent superseded) budget for this condo + fiscal year
  const budget = await prisma.annualBudget.findFirst({
    where: {
      condominiumId,
      fiscalYear,
      status: { in: ['ACTIVE', 'SUPERSEDED'] },
    },
    orderBy: { version: 'desc' },
    select: { id: true },
  });

  // Fetch all three data sections in parallel
  const [execution, income, reserveFund] = await Promise.all([
    budget
      ? getBudgetExecution(prisma, budget.id)
      : Promise.resolve({
          categories: [],
          totals: {
            totalPlanned: new Prisma.Decimal(0),
            totalSpent: new Prisma.Decimal(0),
            totalRemaining: new Prisma.Decimal(0),
            overallPercentUsed: 0,
          },
        }),
    getBudgetIncomeTracking(prisma, condominiumId, fiscalYear),
    getReserveFundYearSummary(prisma, condominiumId, fiscalYear),
  ]);

  return {
    condominiumId,
    fiscalYear,
    execution,
    income,
    reserveFund,
  };
}
