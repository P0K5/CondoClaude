"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
} from "recharts";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/common/StatusBadge";
import { RefreshCw } from "lucide-react";
import { Link } from "@/src/navigation";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Types (serialisable — Decimal converted to number at server boundary)
// ---------------------------------------------------------------------------

export interface RevenueExpensesData {
  month: string;
  revenue: number;
  expenses: number;
}

export interface CollectionStatusData {
  paid: number;
  paidCount: number;
  pending: number;
  pendingCount: number;
  overdue: number;
  overdueCount: number;
}

export interface TopDebtorData {
  unitId: string;
  unitName: string;
  ownerName: string;
  totalOutstanding: number;
  chargeCount: number;
  allChargesArePenalty: boolean;
}

export interface ExpensesByCategoryData {
  category: string;
  total: number;
  percentage: number;
}

export interface DashboardChartsProps {
  revenueVsExpenses: RevenueExpensesData[];
  collectionStatus: CollectionStatusData;
  topDebtors: TopDebtorData[];
  expensesByCategory: ExpensesByCategoryData[];
  fiscalYear: number;
  lastUpdated: string;
  locale: string;
  onFiscalYearChange?: (year: number) => void;
}

// ---------------------------------------------------------------------------
// Category colours matching Epic 5 spec
// ---------------------------------------------------------------------------

const CATEGORY_COLORS: Record<string, string> = {
  MAINTENANCE: "hsl(var(--chart-1, 220 70% 50%))",
  CLEANING: "hsl(var(--chart-2, 160 60% 45%))",
  INSURANCE: "hsl(var(--chart-3, 30 80% 55%))",
  ELEVATOR: "hsl(var(--chart-4, 280 65% 60%))",
  UTILITIES: "hsl(var(--chart-5, 340 75% 55%))",
  ADMIN: "hsl(var(--chart-6, 200 70% 50%))",
  OTHER: "hsl(var(--chart-7, 60 60% 50%))",
};

function getCategoryColor(category: string, index: number): string {
  return CATEGORY_COLORS[category] ?? `hsl(${(index * 47) % 360} 60% 50%)`;
}

// ---------------------------------------------------------------------------
// Euro formatter for Y-axis
// ---------------------------------------------------------------------------

function formatEuro(value: number): string {
  if (value >= 1000) return `€${(value / 1000).toFixed(0)}k`;
  return `€${value.toFixed(0)}`;
}

function formatEuroFull(value: number, locale = "pt-PT"): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "EUR",
  }).format(value);
}

// ---------------------------------------------------------------------------
// Fiscal Year selector — standalone client component
// ---------------------------------------------------------------------------

interface FiscalYearSelectorProps {
  fiscalYear: number;
  locale: string;
}

export function FiscalYearSelector({
  fiscalYear,
  locale,
}: FiscalYearSelectorProps) {
  const t = useTranslations("dashboard");
  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 5 }, (_, i) => currentYear - 2 + i);

  return (
    <div className="flex items-center gap-2">
      <label
        htmlFor="fiscal-year-select"
        className="text-body-sm text-muted-foreground whitespace-nowrap"
      >
        {t("fiscalYear")}:
      </label>
      <select
        id="fiscal-year-select"
        defaultValue={fiscalYear}
        className="border rounded-md px-3 py-1.5 text-body-sm bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        onChange={(e) => {
          const year = parseInt(e.target.value, 10);
          // Navigate to same page with updated fiscal year param
          const url = new URL(window.location.href);
          url.searchParams.set("fiscalYear", String(year));
          window.location.href = url.toString();
        }}
      >
        {years.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Refresh button — client component
// ---------------------------------------------------------------------------

interface RefreshButtonProps {
  lastUpdated: string;
  locale: string;
}

export function RefreshButton({ lastUpdated, locale }: RefreshButtonProps) {
  const t = useTranslations("dashboard");
  const [isPending, startTransition] = useTransition();

  function handleRefresh() {
    startTransition(() => {
      // Force full page reload to re-fetch server data
      window.location.reload();
    });
  }

  return (
    <div className="flex items-center gap-3 text-body-sm text-muted-foreground">
      <span>{t("lastUpdated", { time: lastUpdated })}</span>
      <Button
        variant="outline"
        size="sm"
        onClick={handleRefresh}
        disabled={isPending}
        aria-label={t("refresh")}
      >
        <RefreshCw
          size={14}
          className={cn("mr-1", isPending && "animate-spin")}
          aria-hidden="true"
        />
        {t("refresh")}
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Revenue vs Expenses Bar Chart
// ---------------------------------------------------------------------------

interface RevenueVsExpensesChartProps {
  data: RevenueExpensesData[];
  locale: string;
}

export function RevenueVsExpensesChart({
  data,
  locale,
}: RevenueVsExpensesChartProps) {
  const t = useTranslations("dashboard.revenueVsExpenses");

  return (
    <figure aria-label={t("title")}>
      <figcaption className="text-heading-3 font-bold text-foreground mb-4">
        {t("title")}
      </figcaption>

      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
          <XAxis
            dataKey="month"
            tickFormatter={(v: string) => v.slice(5)} /* show MM only */
            tick={{ fontSize: 12 }}
          />
          <YAxis
            tickFormatter={formatEuro}
            tick={{ fontSize: 12 }}
            width={48}
          />
          <Tooltip
            formatter={(value: number) => formatEuroFull(value, locale)}
            labelFormatter={(label: string) => label}
          />
          <Legend />
          <Bar
            dataKey="revenue"
            name={t("revenue")}
            fill="hsl(var(--primary))"
            radius={[3, 3, 0, 0]}
          />
          <Bar
            dataKey="expenses"
            name={t("expenses")}
            fill="hsl(var(--muted-foreground))"
            radius={[3, 3, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>

      {/* Accessible text alternative */}
      <details open className="mt-3">
        <summary
          className="text-body-sm text-muted-foreground cursor-pointer"
          aria-label={t("tableCaption")}
        >
          {t("tableCaption")}
        </summary>
        <table className="w-full text-body-xs mt-2 border-collapse">
          <thead>
            <tr className="border-b">
              <th className="text-left py-1 px-2">{t("month")}</th>
              <th className="text-right py-1 px-2">{t("revenue")}</th>
              <th className="text-right py-1 px-2">{t("expenses")}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.month} className="border-b border-border/50">
                <td className="py-1 px-2">{row.month}</td>
                <td className="py-1 px-2 text-right tabular-nums">
                  {formatEuroFull(row.revenue, locale)}
                </td>
                <td className="py-1 px-2 text-right tabular-nums">
                  {formatEuroFull(row.expenses, locale)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

// ---------------------------------------------------------------------------
// Collection Status Panel
// ---------------------------------------------------------------------------

interface CollectionStatusPanelProps {
  data: CollectionStatusData;
  locale: string;
}

export function CollectionStatusPanel({
  data,
  locale,
}: CollectionStatusPanelProps) {
  const t = useTranslations("dashboard.collectionStatus");
  const total = data.paid + data.pending + data.overdue;
  const paidPct = total > 0 ? Math.round((data.paid / total) * 100) : 0;
  const pendingPct = total > 0 ? Math.round((data.pending / total) * 100) : 0;
  const overduePct = total > 0 ? Math.round((data.overdue / total) * 100) : 0;

  return (
    <div className="space-y-4">
      <h3 className="text-heading-3 font-bold text-foreground">{t("title")}</h3>

      {/* Segmented progress bar */}
      <div
        className="h-3 rounded-full overflow-hidden flex"
        role="meter"
        aria-valuenow={paidPct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={t("percentage", { pct: paidPct })}
      >
        {paidPct > 0 && (
          <div
            className="bg-status-success transition-all duration-300"
            style={{ width: `${paidPct}%` }}
            title={`${t("paid")}: ${paidPct}%`}
          />
        )}
        {pendingPct > 0 && (
          <div
            className="bg-yellow-400 transition-all duration-300"
            style={{ width: `${pendingPct}%` }}
            title={`${t("pending")}: ${pendingPct}%`}
          />
        )}
        {overduePct > 0 && (
          <div
            className="bg-status-danger transition-all duration-300"
            style={{ width: `${overduePct}%` }}
            title={`${t("overdue")}: ${overduePct}%`}
          />
        )}
      </div>

      <p className="text-body-sm text-muted-foreground">
        {t("percentage", { pct: paidPct })}
      </p>

      {/* Stats breakdown */}
      <div className="space-y-2">
        <div className="flex justify-between text-body-sm">
          <span className="flex items-center gap-2">
            <span
              className="inline-block w-3 h-3 rounded-full bg-status-success"
              aria-hidden="true"
            />
            {t("paid")}
          </span>
          <span className="tabular-nums font-medium">
            {formatEuroFull(data.paid, locale)}
          </span>
        </div>
        <div className="flex justify-between text-body-sm">
          <span className="flex items-center gap-2">
            <span
              className="inline-block w-3 h-3 rounded-full bg-yellow-400"
              aria-hidden="true"
            />
            {t("pending")}
          </span>
          <span className="tabular-nums font-medium">
            {formatEuroFull(data.pending, locale)}
          </span>
        </div>
        <div className="flex justify-between text-body-sm">
          <span className="flex items-center gap-2">
            <span
              className="inline-block w-3 h-3 rounded-full bg-status-danger"
              aria-hidden="true"
            />
            {t("overdue")}
          </span>
          <span className="tabular-nums font-medium">
            {formatEuroFull(data.overdue, locale)}
          </span>
        </div>
      </div>

      <Link
        href="/financial/fees?status=overdue"
        className="text-body-sm text-primary hover:underline"
      >
        {t("viewAll")} &rarr;
      </Link>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Top Debtors List
// ---------------------------------------------------------------------------

interface TopDebtorsListProps {
  debtors: TopDebtorData[];
  locale: string;
}

export function TopDebtorsList({ debtors, locale }: TopDebtorsListProps) {
  const t = useTranslations("dashboard.topDebtors");
  const tKpi = useTranslations("dashboard.kpi");

  return (
    <div className="space-y-4">
      <h3 className="text-heading-3 font-bold text-foreground">{t("title")}</h3>

      {debtors.length === 0 ? (
        <p className="text-body-sm text-muted-foreground">{t("noDebtors")}</p>
      ) : (
        <ol className="space-y-3" aria-label={t("title")}>
          {debtors.map((debtor, index) => (
            <li key={debtor.unitId} className="flex items-start gap-3">
              <Link
                href={`/units/${debtor.unitId}`}
                className="flex items-start gap-3 flex-1 min-w-0"
              >
                <span className="flex-shrink-0 w-6 h-6 rounded-full bg-secondary text-secondary-foreground text-xs font-bold flex items-center justify-center mt-0.5">
                  {index + 1}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-body-sm font-medium text-foreground">
                    {t("unit")} {debtor.unitName} — {debtor.ownerName}
                  </p>
                  <div className="flex items-center gap-2 flex-wrap mt-0.5">
                    <span className="text-body-sm tabular-nums text-muted-foreground">
                      {formatEuroFull(debtor.totalOutstanding, locale)}
                    </span>
                    <span className="text-body-xs text-muted-foreground">
                      ({tKpi("charges", { count: debtor.chargeCount })})
                    </span>
                    {debtor.allChargesArePenalty && (
                      <StatusBadge
                        status="PENALTY_ONLY"
                        size="sm"
                        data-testid="penalty-only-badge"
                      />
                    )}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ol>
      )}

      <Link
        href="/units"
        className="text-body-sm text-primary hover:underline"
      >
        {t("viewAll")} &rarr;
      </Link>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Expenses by Category Donut Chart
// ---------------------------------------------------------------------------

interface ExpensesByCategoryChartProps {
  data: ExpensesByCategoryData[];
  locale: string;
}

const RADIAN = Math.PI / 180;

function renderCustomizedLabel({
  cx,
  cy,
  midAngle,
  innerRadius,
  outerRadius,
  percent,
}: {
  cx: number;
  cy: number;
  midAngle: number;
  innerRadius: number;
  outerRadius: number;
  percent: number;
}) {
  if (percent < 0.05) return null;
  const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
  const x = cx + radius * Math.cos(-midAngle * RADIAN);
  const y = cy + radius * Math.sin(-midAngle * RADIAN);
  return (
    <text
      x={x}
      y={y}
      fill="white"
      textAnchor="middle"
      dominantBaseline="central"
      fontSize={11}
      fontWeight="600"
    >
      {`${(percent * 100).toFixed(0)}%`}
    </text>
  );
}

export function ExpensesByCategoryChart({
  data,
  locale,
}: ExpensesByCategoryChartProps) {
  const t = useTranslations("dashboard.expensesByCategory");
  const tCategories = useTranslations("expenses.categories");
  const categoryLabel = (category: string) =>
    tCategories.has(category) ? tCategories(category) : category;
  const totalExpenses = data.reduce((s, d) => s + d.total, 0);

  if (data.length === 0) {
    return (
      <figure aria-label={t("title")} className="space-y-4">
        <figcaption className="text-heading-3 font-bold text-foreground">
          {t("title")}
        </figcaption>
        <p className="text-body-sm text-muted-foreground">
          {t("emptyState", { total: formatEuroFull(0, locale) })}
        </p>
      </figure>
    );
  }

  return (
    <figure aria-label={t("title")}>
      <figcaption className="text-heading-3 font-bold text-foreground mb-4">
        {t("title")}
      </figcaption>

      <div className="relative">
        <ResponsiveContainer width="100%" height={220}>
          <PieChart>
            <Pie
              data={data}
              dataKey="total"
              nameKey="category"
              cx="50%"
              cy="50%"
              innerRadius={60}
              outerRadius={95}
              labelLine={false}
              label={renderCustomizedLabel}
            >
              {data.map((entry, index) => (
                <Cell
                  key={`cell-${entry.category}`}
                  fill={getCategoryColor(entry.category, index)}
                />
              ))}
            </Pie>
            <Tooltip
              formatter={(value: number, name: string) => [
                formatEuroFull(value, locale),
                categoryLabel(name),
              ]}
            />
          </PieChart>
        </ResponsiveContainer>

        {/* Center label */}
        <div
          className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none"
          aria-hidden="true"
        >
          <span className="text-xs text-muted-foreground">{t("total")}</span>
          <span className="text-sm font-bold tabular-nums">
            {formatEuroFull(totalExpenses, locale)}
          </span>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-2 mt-2">
        {data.map((entry, index) => (
          <div
            key={entry.category}
            className="flex items-center gap-1 text-body-xs"
          >
            <span
              className="inline-block w-3 h-3 rounded-sm flex-shrink-0"
              style={{
                backgroundColor: getCategoryColor(entry.category, index),
              }}
              aria-hidden="true"
            />
            <span>{categoryLabel(entry.category)}</span>
            <span className="text-muted-foreground">({entry.percentage}%)</span>
          </div>
        ))}
      </div>

      {/* Accessible text alternative */}
      <details open className="mt-3">
        <summary
          className="text-body-sm text-muted-foreground cursor-pointer"
          aria-label={t("tableCaption")}
        >
          {t("tableCaption")}
        </summary>
        <table className="w-full text-body-xs mt-2 border-collapse">
          <thead>
            <tr className="border-b">
              <th className="text-left py-1 px-2">{t("category")}</th>
              <th className="text-right py-1 px-2">{t("amount")}</th>
              <th className="text-right py-1 px-2">{t("percentage")}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.category} className="border-b border-border/50">
                <td className="py-1 px-2">{categoryLabel(row.category)}</td>
                <td className="py-1 px-2 text-right tabular-nums">
                  {formatEuroFull(row.total, locale)}
                </td>
                <td className="py-1 px-2 text-right tabular-nums">
                  {row.percentage}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
