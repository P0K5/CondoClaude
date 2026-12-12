"use client";

import { useRouter, usePathname, Link } from "@/src/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface BudgetRow {
  id: string;
  fiscalYear: number;
  version: number;
  status: "DRAFT" | "ACTIVE" | "SUPERSEDED";
  ordinaryAnnualAmount: string;
  distributionMethod: "BY_PERMILAGE" | "EQUAL" | "CUSTOM";
  installments: number;
  penaltyEnabled: boolean;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface BudgetsClientProps {
  budgets: BudgetRow[];
  availableYears: number[];
  selectedYear: number | null;
  error: string | null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatCurrency(amount: string): string {
  return Number(amount).toLocaleString("pt-PT", {
    style: "currency",
    currency: "EUR",
  });
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("pt-PT");
}

// ---------------------------------------------------------------------------
// Status badge
// ---------------------------------------------------------------------------

function StatusBadge({
  status,
  t,
}: {
  status: BudgetRow["status"];
  t: ReturnType<typeof useTranslations>;
}) {
  const labelKey = `status.${status}` as const;

  const className = cn(
    "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
    status === "DRAFT" && "bg-muted text-muted-foreground",
    status === "ACTIVE" && "bg-status-success/15 text-status-success",
    status === "SUPERSEDED" && "bg-status-warning/15 text-status-warning",
  );

  return <span className={className}>{t(labelKey)}</span>;
}

// ---------------------------------------------------------------------------
// Year filter pills
// ---------------------------------------------------------------------------

function YearFilter({
  availableYears,
  selectedYear,
  t,
}: {
  availableYears: number[];
  selectedYear: number | null;
  t: ReturnType<typeof useTranslations>;
}) {
  const pathname = usePathname();

  if (availableYears.length === 0) return null;

  return (
    <div
      className="flex items-center gap-2 py-4 flex-wrap"
      role="group"
      aria-label={t("listing.yearFilter")}
    >
      <span className="text-sm text-muted-foreground mr-1">
        {t("listing.yearFilter")}:
      </span>
      <Link
        href={pathname}
        className={cn(
          "inline-flex items-center rounded-full px-3 py-1 text-sm font-medium transition-colors",
          selectedYear === null
            ? "bg-primary text-primary-foreground"
            : "bg-muted text-muted-foreground hover:bg-muted/80",
        )}
      >
        {t("listing.allYears")}
      </Link>
      {availableYears.map((year) => (
        <Link
          key={year}
          href={`/financial/budgets?year=${year}`}
          className={cn(
            "inline-flex items-center rounded-full px-3 py-1 text-sm font-medium transition-colors",
            selectedYear === year
              ? "bg-primary text-primary-foreground"
              : "bg-muted text-muted-foreground hover:bg-muted/80",
          )}
        >
          {year}
        </Link>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Empty state
// ---------------------------------------------------------------------------

function EmptyState({ t }: { t: ReturnType<typeof useTranslations> }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center gap-4">
      <p className="text-lg font-medium text-foreground">
        {t("listing.empty.title")}
      </p>
      <p className="text-sm text-muted-foreground">
        {t("listing.empty.description")}
      </p>
      <Link href="/financial/budgets/new">
        <Button>{t("listing.createButton")}</Button>
      </Link>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function BudgetsClient({
  budgets,
  availableYears,
  selectedYear,
  error,
}: BudgetsClientProps) {
  const t = useTranslations("budgets");
  const router = useRouter();

  if (error) {
    return (
      <div className="py-8 text-center text-sm text-status-danger">{error}</div>
    );
  }

  return (
    <div className="flex flex-col flex-1">
      <YearFilter
        availableYears={availableYears}
        selectedYear={selectedYear}
        t={t}
      />

      {budgets.length === 0 ? (
        <EmptyState t={t} />
      ) : (
        <div className="rounded-md border border-border overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("table.fiscalYear")}</TableHead>
                <TableHead>{t("table.version")}</TableHead>
                <TableHead>{t("table.status")}</TableHead>
                <TableHead className="text-right">
                  {t("table.annualAmount")}
                </TableHead>
                <TableHead>{t("table.distributionMethod")}</TableHead>
                <TableHead className="text-center">
                  {t("table.installments")}
                </TableHead>
                <TableHead className="text-center">
                  {t("table.penaltyEnabled")}
                </TableHead>
                <TableHead>{t("table.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {budgets.map((budget) => (
                <TableRow
                  key={budget.id}
                  className="cursor-pointer hover:bg-muted/50"
                  onClick={() => {
                    router.push(`/financial/budgets/${budget.id}`);
                  }}
                >
                  <TableCell className="font-medium">
                    {budget.fiscalYear}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    v{budget.version}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={budget.status} t={t} />
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {formatCurrency(budget.ordinaryAnnualAmount)}
                  </TableCell>
                  <TableCell>
                    {t(`distributionMethods.${budget.distributionMethod}`)}
                  </TableCell>
                  <TableCell className="text-center">
                    {budget.installments}
                  </TableCell>
                  <TableCell className="text-center">
                    {budget.penaltyEnabled
                      ? t("penaltyEnabled.yes")
                      : t("penaltyEnabled.no")}
                  </TableCell>
                  <TableCell>
                    <div
                      className="flex items-center gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Link
                        href={`/financial/budgets/${budget.id}`}
                        className="text-sm text-primary hover:underline"
                      >
                        {t("actions.view")}
                      </Link>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
