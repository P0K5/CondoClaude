import { redirect } from "@/src/navigation";
import { setRequestLocale } from "next-intl/server";
import { getTranslations } from "next-intl/server";
import { getServerSession } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/common/PageHeader";
import { KPICard } from "@/components/common/KPICard";
import { Card } from "@/components/ui/card";
import { ReserveFundPanel } from "@/components/financial/reserve-fund-panel";
import {
  FiscalYearSelector,
  RefreshButton,
  RevenueVsExpensesChart,
  CollectionStatusPanel,
  TopDebtorsList,
  ExpensesByCategoryChart,
  type RevenueExpensesData,
  type CollectionStatusData,
  type TopDebtorData,
  type ExpensesByCategoryData,
} from "@/components/financial/dashboard-charts";
import {
  getDashboardKPIs,
  getRevenueVsExpenses,
  getCollectionStatus,
  getTopDebtors,
  getExpensesByCategory,
  getReserveFundStatus,
} from "@/services/dashboard.service";
import { Wallet, AlertCircle, Clock, Ticket } from "lucide-react";

interface AdminDashboardPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ fiscalYear?: string }>;
}

export default async function AdminDashboard({
  params,
  searchParams,
}: AdminDashboardPageProps) {
  const [{ locale }, resolvedSearch, session] = await Promise.all([
    params,
    searchParams,
    getServerSession(),
  ]);

  setRequestLocale(locale);

  if (!session?.user?.condominiumId) {
    return redirect({ href: "/auth/signin", locale });
  }

  const condominiumId = session.user.condominiumId;
  const t = await getTranslations({ locale, namespace: "dashboard" });
  const tExpenseCategories = await getTranslations({
    locale,
    namespace: "expenses.categories",
  });

  // Resolve fiscal year from query param or default to current year
  const currentYear = new Date().getFullYear();
  const fiscalYear = resolvedSearch.fiscalYear
    ? parseInt(resolvedSearch.fiscalYear, 10)
    : currentYear;

  const fiscalYearStart = new Date(fiscalYear, 0, 1);
  const fiscalYearEnd = new Date(fiscalYear, 11, 31, 23, 59, 59);

  // Fetch all dashboard data in parallel
  const [
    kpis,
    revenueVsExpenses,
    collectionStatus,
    topDebtors,
    expensesByCategory,
    reserveFund,
  ] = await Promise.all([
    getDashboardKPIs(prisma, condominiumId, fiscalYear),
    getRevenueVsExpenses(prisma, condominiumId, {
      start: fiscalYearStart,
      end: fiscalYearEnd,
    }),
    getCollectionStatus(prisma, condominiumId, new Date()),
    getTopDebtors(prisma, condominiumId, 5),
    getExpensesByCategory(prisma, condominiumId, {
      start: fiscalYearStart,
      end: fiscalYearEnd,
    }),
    getReserveFundStatus(prisma, condominiumId),
  ]);

  // Convert Decimal to number for client components
  const revenueVsExpensesData: RevenueExpensesData[] = revenueVsExpenses.map(
    (p) => ({
      month: p.month,
      revenue: Number(p.revenue),
      expenses: Number(p.expenses),
    }),
  );

  const collectionStatusData: CollectionStatusData = {
    paid: Number(collectionStatus.paid.amount),
    paidCount: collectionStatus.paid.count,
    pending: Number(collectionStatus.pending.amount),
    pendingCount: collectionStatus.pending.count,
    overdue: Number(collectionStatus.overdue.amount),
    overdueCount: collectionStatus.overdue.count,
  };

  const topDebtorsData: TopDebtorData[] = topDebtors.map((d) => ({
    unitId: d.unitId,
    unitName: d.unitName,
    ownerName: d.ownerName,
    totalOutstanding: Number(d.totalOutstanding),
    chargeCount: d.chargeCount,
    allChargesArePenalty: d.allChargesArePenalty,
  }));

  const expensesByCategoryData: ExpensesByCategoryData[] =
    expensesByCategory.map((e) => ({
      category: e.category,
      total: Number(e.total),
      percentage: e.percentage,
    }));

  // Currency formatter (server-side for KPI aria-labels)
  const currencyFormatter = new Intl.NumberFormat(
    locale === "pt" ? "pt-PT" : "en-GB",
    {
      style: "currency",
      currency: "EUR",
    },
  );

  const balanceFormatted = currencyFormatter.format(Number(kpis.balance));
  const outstandingFormatted = currencyFormatter.format(
    Number(kpis.outstanding),
  );
  const overdueFormatted = currencyFormatter.format(Number(kpis.overdue));

  // Outstanding charge count — derive from collection status
  const outstandingCount =
    collectionStatus.pending.count + collectionStatus.overdue.count;
  const overdueCount = collectionStatus.overdue.count;

  // Last updated timestamp
  const lastUpdated = new Date().toLocaleTimeString(
    locale === "pt" ? "pt-PT" : "en-GB",
    {
      hour: "2-digit",
      minute: "2-digit",
    },
  );

  // Time-of-day greeting
  const hour = new Date().getHours();
  let greetingKey: "greetingMorning" | "greetingAfternoon" | "greetingEvening";
  if (hour < 12) greetingKey = "greetingMorning";
  else if (hour < 18) greetingKey = "greetingAfternoon";
  else greetingKey = "greetingEvening";

  return (
    <div className="flex flex-col h-full">
      {/* Page Header */}
      <PageHeader
        title={t("title")}
        description={t(greetingKey, { name: session.user.name ?? "Admin" })}
        actions={<FiscalYearSelector fiscalYear={fiscalYear} locale={locale} />}
      />

      <div className="flex flex-col gap-6 p-6">
        {/* Last Updated + Refresh */}
        <RefreshButton lastUpdated={lastUpdated} locale={locale} />

        {/* KPI Cards Row */}
        <section aria-label={t("overview")}>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Balance */}
            <KPICard
              icon={<Wallet size={20} />}
              label={t("kpi.balance")}
              value={balanceFormatted}
              trend={
                kpis.trends.balance !== 0
                  ? {
                      percentage: Math.abs(kpis.trends.balance),
                      direction: kpis.trends.balance >= 0 ? "up" : "down",
                    }
                  : undefined
              }
            />

            {/* Outstanding */}
            <KPICard
              icon={<Clock size={20} />}
              label={t("kpi.outstanding")}
              value={outstandingFormatted}
              subtitle={t("kpi.charges", { count: outstandingCount })}
              trend={
                kpis.trends.outstanding !== 0
                  ? {
                      percentage: Math.abs(kpis.trends.outstanding),
                      direction: kpis.trends.outstanding >= 0 ? "up" : "down",
                    }
                  : undefined
              }
            />

            {/* Overdue */}
            <KPICard
              icon={<AlertCircle size={20} />}
              label={t("kpi.overdue")}
              value={overdueFormatted}
              subtitle={t("kpi.charges", { count: overdueCount })}
              trend={
                kpis.trends.overdue !== 0
                  ? {
                      percentage: Math.abs(kpis.trends.overdue),
                      direction: kpis.trends.overdue >= 0 ? "up" : "down",
                    }
                  : undefined
              }
            />

            {/* Open Issues / Tickets */}
            <KPICard
              icon={<Ticket size={20} />}
              label={t("kpi.openIssues")}
              value={kpis.openTickets}
            />
          </div>
        </section>

        {/* Charts Row: Revenue vs Expenses + Collection Status */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="p-6">
            <RevenueVsExpensesChart
              data={revenueVsExpensesData}
              locale={locale}
            />
          </Card>

          <Card className="p-6">
            <CollectionStatusPanel
              data={collectionStatusData}
              locale={locale}
            />
          </Card>
        </div>

        {/* Second Row: Top Debtors + Expenses by Category */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="p-6">
            <TopDebtorsList debtors={topDebtorsData} locale={locale} />
          </Card>

          <Card className="p-6">
            <ExpensesByCategoryChart
              data={expensesByCategoryData}
              locale={locale}
            />
          </Card>
        </div>

        {/* Reserve Fund Panel — full width */}
        <ReserveFundPanel
          currentBalance={Number(reserveFund.balance)}
          minimumRequired={Number(reserveFund.minimumRequired)}
          isCompliant={reserveFund.isCompliant}
          monthlyContribution={Number(reserveFund.monthlyContribution)}
          monthlyHistory={reserveFund.history.map((h) => ({
            month: h.month,
            amount: Number(h.balance),
          }))}
          reserveFundPercentage={Number(reserveFund.reserveFundPercentage)}
          className="w-full"
        />
      </div>
    </div>
  );
}
