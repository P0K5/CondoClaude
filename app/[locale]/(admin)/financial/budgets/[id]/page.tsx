import { setRequestLocale } from "next-intl/server";
import { redirect } from "@/src/navigation";
import { getServerSession } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { getBudget, listBudgets } from "@/services/budget.service";
import {
  getBudgetExecution,
  getBudgetIncomeTracking,
  getReserveFundYearSummary,
  type BudgetExecutionResult,
  type BudgetIncomeTracking,
  type ReserveFundYearSummary,
} from "@/services/budget-execution.service";
import { BudgetDetailClient } from "./budget-detail-client";

interface BudgetDetailPageProps {
  params: Promise<{
    locale: string;
    id: string;
  }>;
}

export default async function BudgetDetailPage({
  params,
}: BudgetDetailPageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const session = await getServerSession();
  if (!session?.user?.condominiumId) {
    return redirect({ href: "/auth/signin", locale });
  }

  const condominiumId = session.user.condominiumId;

  // Fetch budget
  let budget: Awaited<ReturnType<typeof getBudget>> | null = null;
  try {
    budget = await getBudget(prisma, id);
  } catch {
    return redirect({ href: "/financial/budgets", locale });
  }

  if (!budget || budget.condominiumId !== condominiumId) {
    return redirect({ href: "/financial/budgets", locale });
  }

  // Fetch quotas for this budget
  const quotas = await prisma.quota.findMany({
    where: { budgetId: id },
    include: {
      charges: {
        select: {
          id: true,
          amount: true,
          paidAmount: true,
          status: true,
          unitId: true,
        },
      },
    },
    orderBy: [{ periodStart: "asc" }, { type: "asc" }],
  });

  // Fetch all versions for the same fiscal year (for version history strip)
  const allVersions = await listBudgets(
    prisma,
    condominiumId,
    budget.fiscalYear,
  );

  // Find next/successor budget (the one that lists this budget as previousBudgetId)
  const successorBudget =
    allVersions.find((b) => b.previousBudgetId === id) ?? null;

  // Fetch active unit count for activation dialog
  const activeUnitCount = await prisma.unit.count({
    where: { condominiumId, isActive: true },
  });

  // Resolve approvedBy user name
  let approvedByName: string | null = null;
  if (budget.approvedBy) {
    const approver = await prisma.user.findUnique({
      where: { id: budget.approvedBy },
      select: { name: true },
    });
    approvedByName = approver?.name ?? null;
  }

  // Fetch execution monitoring data in parallel (only for ACTIVE budgets)
  let executionData: BudgetExecutionResult | null = null;
  let incomeData: BudgetIncomeTracking | null = null;
  let reserveFundData: ReserveFundYearSummary | null = null;

  if (budget.status === "ACTIVE") {
    [executionData, incomeData, reserveFundData] = await Promise.all([
      getBudgetExecution(prisma, id),
      getBudgetIncomeTracking(prisma, condominiumId, budget.fiscalYear),
      getReserveFundYearSummary(prisma, condominiumId, budget.fiscalYear),
    ]);
  }

  // Serialise Decimal fields for client
  const serialisedBudget = {
    id: budget.id,
    condominiumId: budget.condominiumId,
    fiscalYear: budget.fiscalYear,
    version: budget.version,
    status: budget.status as "DRAFT" | "ACTIVE" | "SUPERSEDED",
    ordinaryAnnualAmount: budget.ordinaryAnnualAmount.toString(),
    reserveFundPercentage: budget.reserveFundPercentage.toString(),
    distributionMethod: budget.distributionMethod as
      | "BY_PERMILAGE"
      | "EQUAL"
      | "CUSTOM",
    installments: budget.installments,
    dueDayOfMonth: budget.dueDayOfMonth,
    effectiveFromMonth: budget.effectiveFromMonth,
    penaltyEnabled: budget.penaltyEnabled,
    notes: budget.notes,
    approvedAt: budget.approvedAt?.toISOString() ?? null,
    approvedBy: approvedByName,
    previousBudgetId: budget.previousBudgetId,
    createdAt: budget.createdAt.toISOString(),
  };

  type QuotaRow = Prisma.QuotaGetPayload<{
    include: {
      charges: {
        select: {
          id: true;
          amount: true;
          paidAmount: true;
          status: true;
          unitId: true;
        };
      };
    };
  }>;

  const serialisedQuotas = (quotas as QuotaRow[]).map((q) => ({
    id: q.id,
    type: q.type as "ORDINARY" | "RESERVE_FUND" | "EXTRAORDINARY",
    description: q.description,
    totalAmount: q.totalAmount.toString(),
    periodStart: q.periodStart.toISOString(),
    periodEnd: q.periodEnd.toISOString(),
    dueDate: q.dueDate.toISOString(),
    status: q.status as "ACTIVE" | "SUPERSEDED",
    parentQuotaId: q.parentQuotaId,
    charges: q.charges.map((c) => ({
      id: c.id,
      amount: c.amount.toString(),
      paidAmount: c.paidAmount.toString(),
      status: c.status as "PENDING" | "PARTIAL" | "PAID" | "OVERDUE",
      unitId: c.unitId,
    })),
  }));

  const serialisedVersions = allVersions.map((b) => ({
    id: b.id,
    version: b.version,
    status: b.status as "DRAFT" | "ACTIVE" | "SUPERSEDED",
    fiscalYear: b.fiscalYear,
    createdAt: b.createdAt.toISOString(),
  }));

  const serialisedSuccessor = successorBudget
    ? {
        id: successorBudget.id,
        version: successorBudget.version,
        status: successorBudget.status as "DRAFT" | "ACTIVE" | "SUPERSEDED",
      }
    : null;

  // Serialise execution data (Decimal → string for client boundary)
  const serialisedExecution = executionData
    ? {
        categories: executionData.categories.map((cat) => ({
          id: cat.id,
          name: cat.name,
          group: cat.group,
          isSystem: cat.isSystem,
          plannedAmount: cat.plannedAmount.toString(),
          actualSpent: cat.actualSpent.toString(),
          remaining: cat.remaining.toString(),
          percentUsed: cat.percentUsed,
        })),
        totals: {
          totalPlanned: executionData.totals.totalPlanned.toString(),
          totalSpent: executionData.totals.totalSpent.toString(),
          totalRemaining: executionData.totals.totalRemaining.toString(),
          overallPercentUsed: executionData.totals.overallPercentUsed,
        },
      }
    : null;

  const serialisedIncome = incomeData
    ? {
        ordinary: {
          invoiced: incomeData.ordinary.invoiced.toString(),
          collected: incomeData.ordinary.collected.toString(),
          outstanding: incomeData.ordinary.outstanding.toString(),
        },
        extraordinary: {
          invoiced: incomeData.extraordinary.invoiced.toString(),
          collected: incomeData.extraordinary.collected.toString(),
          outstanding: incomeData.extraordinary.outstanding.toString(),
        },
        reserveFund: {
          invoiced: incomeData.reserveFund.invoiced.toString(),
          collected: incomeData.reserveFund.collected.toString(),
          outstanding: incomeData.reserveFund.outstanding.toString(),
        },
        penalties: {
          charged: incomeData.penalties.charged.toString(),
          collected: incomeData.penalties.collected.toString(),
        },
        totalCollected: incomeData.totalCollected.toString(),
      }
    : null;

  const serialisedReserveFund = reserveFundData
    ? {
        openingBalance: reserveFundData.openingBalance.toString(),
        contributionsThisYear: reserveFundData.contributionsThisYear.toString(),
        disbursements: reserveFundData.disbursements.toString(),
        closingBalance: reserveFundData.closingBalance.toString(),
      }
    : null;

  return (
    <BudgetDetailClient
      budget={serialisedBudget}
      quotas={serialisedQuotas}
      versions={serialisedVersions}
      successorBudget={serialisedSuccessor}
      activeUnitCount={activeUnitCount}
      executionData={serialisedExecution}
      incomeData={serialisedIncome}
      reserveFundData={serialisedReserveFund}
    />
  );
}
