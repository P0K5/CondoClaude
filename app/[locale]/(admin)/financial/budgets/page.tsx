import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/src/navigation";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";
import { PageHeader } from "@/components/common/PageHeader";
import { BudgetsClient } from "./budgets-client";
import { listBudgets } from "@/services/budget.service";
import { prisma } from "@/lib/prisma";
import { Button } from "@/components/ui/button";

interface BudgetsPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ year?: string }>;
}

export default async function BudgetsPage({
  params,
  searchParams,
}: BudgetsPageProps) {
  const [{ locale }, resolvedSearch, session] = await Promise.all([
    params,
    searchParams,
    getServerSession(),
  ]);
  setRequestLocale(locale);
  const t = await getTranslations("budgets");

  if (!session?.user?.condominiumId) {
    redirect("/auth/signin");
  }

  const condominiumId = session.user.condominiumId;
  const selectedYear = resolvedSearch.year
    ? parseInt(resolvedSearch.year, 10)
    : null;

  let budgets: Awaited<ReturnType<typeof listBudgets>> = [];
  let error: string | null = null;

  try {
    budgets = await listBudgets(
      prisma,
      condominiumId,
      selectedYear ?? undefined,
    );
  } catch (err) {
    error = err instanceof Error ? err.message : "Failed to load budgets.";
  }

  // Derive available fiscal years from all budgets (unfiltered fetch for the pill selector)
  let allBudgets = budgets;
  if (selectedYear !== null && !error) {
    try {
      allBudgets = await listBudgets(prisma, condominiumId);
    } catch {
      // Non-critical — year pills will be empty
    }
  }
  const availableYears = [...new Set(allBudgets.map((b) => b.fiscalYear))].sort(
    (a, b) => b - a,
  );

  // Serialise Decimal fields to strings for the client component
  const serialisedBudgets = budgets.map((b) => ({
    id: b.id,
    fiscalYear: b.fiscalYear,
    version: b.version,
    status: b.status as "DRAFT" | "ACTIVE" | "SUPERSEDED",
    ordinaryAnnualAmount: b.ordinaryAnnualAmount.toString(),
    distributionMethod: b.distributionMethod as
      | "BY_PERMILAGE"
      | "EQUAL"
      | "CUSTOM",
    installments: b.installments,
    penaltyEnabled: b.penaltyEnabled,
    approvedAt: b.approvedAt?.toISOString() ?? null,
    createdAt: b.createdAt.toISOString(),
    updatedAt: b.updatedAt.toISOString(),
  }));

  return (
    <div className="flex flex-col h-full">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <Button asChild>
            <Link href="/financial/budgets/new">
              {t("actions.createBudget")}
            </Link>
          </Button>
        }
      />
      <div className="flex-1 overflow-y-auto px-6 py-6">
        <BudgetsClient
          budgets={serialisedBudgets}
          availableYears={availableYears}
          selectedYear={selectedYear}
          error={error}
        />
      </div>
    </div>
  );
}
