"use client";

import { useState, useRef, useTransition } from "react";
import { useRouter } from "@/src/navigation";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  FilterBar,
  type FilterDefinition,
} from "@/components/common/FilterBar";
import { EmptyState } from "@/components/common/EmptyState";
import { KPICard } from "@/components/common/KPICard";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import {
  Wrench,
  Sparkles,
  Shield,
  ArrowUpDown,
  Zap,
  Briefcase,
  MoreHorizontal,
  MoreVertical,
  Paperclip,
  TrendingDown,
  Calendar,
  Tag,
} from "lucide-react";
import { deleteExpenseAction } from "./actions";
import type {
  SerializedPaginatedExpenses,
  SerializedExpense,
  SerializedExpenseStats,
} from "./actions";

// ---------------------------------------------------------------------------
// Category config (icons and colors only — labels come from translations)
// ---------------------------------------------------------------------------

export const EXPENSE_CATEGORY_CONFIG: Record<
  string,
  {
    Icon: React.ComponentType<{ size?: number; className?: string }>;
    colorClass: string;
  }
> = {
  MAINTENANCE: { Icon: Wrench, colorClass: "text-amber-500" },
  CLEANING: { Icon: Sparkles, colorClass: "text-blue-500" },
  INSURANCE: { Icon: Shield, colorClass: "text-primary" },
  ELEVATOR: { Icon: ArrowUpDown, colorClass: "text-muted-foreground" },
  UTILITIES: { Icon: Zap, colorClass: "text-amber-500" },
  ADMIN: { Icon: Briefcase, colorClass: "text-primary" },
  OTHER: { Icon: MoreHorizontal, colorClass: "text-muted-foreground" },
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function fmt(v: string | number) {
  return Number(v).toLocaleString("pt-PT", {
    style: "currency",
    currency: "EUR",
  });
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("pt-PT");
}

function CategoryBadge({ category }: { category: string }) {
  const t = useTranslations("expenses");
  const cfg =
    EXPENSE_CATEGORY_CONFIG[category] ?? EXPENSE_CATEGORY_CONFIG["OTHER"]!;
  const { Icon, colorClass } = cfg;
  const labels: Record<string, string> = {
    MAINTENANCE: t("categories.MAINTENANCE"),
    CLEANING: t("categories.CLEANING"),
    INSURANCE: t("categories.INSURANCE"),
    ELEVATOR: t("categories.ELEVATOR"),
    UTILITIES: t("categories.UTILITIES"),
    ADMIN: t("categories.ADMIN"),
    OTHER: t("categories.OTHER"),
  };
  const label = labels[category] ?? labels["OTHER"]!;
  return (
    <span className="flex items-center gap-1.5">
      <Icon size={14} className={colorClass} />
      <span className="text-sm">{label}</span>
    </span>
  );
}

function BudgetCategoryBadge({
  budgetCategory,
}: {
  budgetCategory: { id: string; name: string; group: string | null } | null;
}) {
  if (!budgetCategory) {
    return <span className="text-xs text-muted-foreground italic">—</span>;
  }
  return (
    <span className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
      {budgetCategory.group ? `${budgetCategory.group} / ` : ""}
      {budgetCategory.name}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface ExpensesClientProps {
  data: SerializedPaginatedExpenses | null;
  statsData: SerializedExpenseStats | null;
  suppliers: string[];
  currentPage: number;
  searchParams: {
    search: string;
    category: string;
    supplier: string;
    dateFrom: string;
    dateTo: string;
  };
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function ExpensesClient({
  data,
  statsData,
  suppliers,
  currentPage,
  searchParams,
}: ExpensesClientProps) {
  const t = useTranslations("expenses");
  const router = useRouter();
  const params = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [deleteTarget, setDeleteTarget] = useState<SerializedExpense | null>(
    null,
  );
  const [isDeleting, setIsDeleting] = useState(false);
  const [searchInput, setSearchInput] = useState(searchParams.search || "");
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ---------------------------------------------------------------------------
  // Navigation helpers
  // ---------------------------------------------------------------------------

  const navigate = (updates: Record<string, string | undefined>) => {
    const newParams = new URLSearchParams(params);
    for (const [k, v] of Object.entries(updates)) {
      if (v && v !== "all") newParams.set(k, v);
      else newParams.delete(k);
    }
    newParams.set("page", "1");
    startTransition(() => {
      router.push(`/financial/expenses?${newParams.toString()}`);
    });
  };

  const handleSearchChange = (value: string) => {
    setSearchInput(value);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(
      () => navigate({ search: value }),
      350,
    );
  };

  const handleFilterChange = (filterId: string, value: string) =>
    navigate({ [filterId]: value });

  const handleReset = () => {
    setSearchInput("");
    startTransition(() => {
      router.push("/financial/expenses");
    });
  };

  const handlePageChange = (newPage: number) => {
    const newParams = new URLSearchParams(params);
    newParams.set("page", String(newPage));
    startTransition(() => {
      router.push(`/financial/expenses?${newParams.toString()}`);
    });
  };

  // ---------------------------------------------------------------------------
  // Delete handler
  // ---------------------------------------------------------------------------

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const result = await deleteExpenseAction(deleteTarget.id);
      if (!result.success) {
        console.error("Delete failed:", result.error);
      } else {
        router.refresh();
      }
    } finally {
      setIsDeleting(false);
      setDeleteTarget(null);
    }
  };

  // ---------------------------------------------------------------------------
  // Filter definitions (built with translations)
  // ---------------------------------------------------------------------------

  const categoryLabels: Record<string, string> = {
    MAINTENANCE: t("categories.MAINTENANCE"),
    CLEANING: t("categories.CLEANING"),
    INSURANCE: t("categories.INSURANCE"),
    ELEVATOR: t("categories.ELEVATOR"),
    UTILITIES: t("categories.UTILITIES"),
    ADMIN: t("categories.ADMIN"),
    OTHER: t("categories.OTHER"),
  };

  const categoryOptions = [
    { value: "all", label: t("filters.allCategories") },
    ...Object.keys(EXPENSE_CATEGORY_CONFIG).map((value) => ({
      value,
      label: categoryLabels[value] ?? value,
    })),
  ];

  const supplierOptions = [
    { value: "all", label: t("filters.allSuppliers") },
    ...suppliers.map((s) => ({ value: s, label: s })),
  ];

  const filters: FilterDefinition[] = [
    {
      id: "category",
      label: t("filters.categoryFilter"),
      options: categoryOptions,
    },
    {
      id: "supplier",
      label: t("filters.supplierFilter"),
      options: supplierOptions,
    },
  ];

  const filterValues: Record<string, string> = {
    category: searchParams.category || "",
    supplier: searchParams.supplier || "",
  };

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  if (!data) {
    return (
      <div className="flex flex-col items-center justify-center py-12 px-4 flex-1">
        <p className="text-status-danger">{t("listing.error")}</p>
      </div>
    );
  }

  const topCfg = statsData?.topCategory
    ? (EXPENSE_CATEGORY_CONFIG[statsData.topCategory.category] ??
      EXPENSE_CATEGORY_CONFIG["OTHER"]!)
    : null;

  const topCategoryLabel = statsData?.topCategory
    ? (categoryLabels[statsData.topCategory.category] ??
      statsData.topCategory.category)
    : null;

  return (
    <div className="flex flex-col flex-1 gap-4 p-6">
      {/* KPI Cards */}
      {statsData && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <KPICard
            icon={<TrendingDown size={20} />}
            label={t("kpi.thisMonth")}
            value={fmt(statsData.thisMonth.total)}
          />
          <KPICard
            icon={<Calendar size={20} />}
            label={t("kpi.thisYear")}
            value={fmt(statsData.thisYear.total)}
          />
          <KPICard
            icon={
              topCfg ? (
                <topCfg.Icon size={20} className={topCfg.colorClass} />
              ) : (
                <Tag size={20} />
              )
            }
            label={t("kpi.topCategory")}
            value={
              statsData.topCategory
                ? `${topCategoryLabel} — ${statsData.topCategory.percentage}%`
                : "—"
            }
          />
        </div>
      )}

      {/* FilterBar */}
      <FilterBar
        searchValue={searchInput}
        onSearchChange={handleSearchChange}
        searchPlaceholder={t("filters.searchPlaceholder")}
        filters={filters}
        values={filterValues}
        onFilterChange={handleFilterChange}
        onReset={handleReset}
      />

      {/* Table */}
      {data.expenses.length === 0 ? (
        <EmptyState
          icon={<TrendingDown size={32} />}
          title={
            searchParams.search ||
            searchParams.category ||
            searchParams.supplier
              ? t("listing.noResults.title")
              : t("listing.empty.title")
          }
          description={
            searchParams.search ||
            searchParams.category ||
            searchParams.supplier
              ? t("listing.noResults.description")
              : t("listing.empty.description")
          }
        />
      ) : (
        <>
          <div className="border rounded-lg overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("table.date")}</TableHead>
                  <TableHead>{t("table.category")}</TableHead>
                  <TableHead>{t("table.budgetCategory")}</TableHead>
                  <TableHead>{t("table.description")}</TableHead>
                  <TableHead className="text-right">
                    {t("table.amount")}
                  </TableHead>
                  <TableHead className="text-center">
                    <Paperclip size={14} className="mx-auto" />
                  </TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.expenses.map((expense) => (
                  <TableRow
                    key={expense.id}
                    className="cursor-pointer hover:bg-secondary/40"
                    onClick={() =>
                      router.push(`/financial/expenses/${expense.id}`)
                    }
                  >
                    <TableCell className="text-sm">
                      {formatDate(expense.date)}
                    </TableCell>
                    <TableCell>
                      <CategoryBadge category={expense.category} />
                    </TableCell>
                    <TableCell>
                      <BudgetCategoryBadge
                        budgetCategory={expense.budgetCategory}
                      />
                    </TableCell>
                    <TableCell className="max-w-xs truncate text-sm">
                      {expense.description}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {fmt(expense.amount)}
                    </TableCell>
                    <TableCell className="text-center text-sm text-muted-foreground">
                      {expense.attachments.length > 0
                        ? expense.attachments.length
                        : "—"}
                    </TableCell>
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                          >
                            <MoreVertical size={16} />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() =>
                              router.push(`/financial/expenses/${expense.id}`)
                            }
                          >
                            {t("actions.view")}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() =>
                              router.push(
                                `/financial/expenses/${expense.id}/edit`,
                              )
                            }
                          >
                            {t("actions.edit")}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-destructive"
                            onClick={() => setDeleteTarget(expense)}
                          >
                            {t("actions.delete")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Pagination */}
          {data.totalPages > 1 && (
            <div className="flex items-center justify-between text-sm text-muted-foreground">
              <span>
                {t("listing.pagination", {
                  from: (currentPage - 1) * data.pageSize + 1,
                  to: Math.min(currentPage * data.pageSize, data.total),
                  total: data.total,
                })}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentPage <= 1 || isPending}
                  onClick={() => handlePageChange(currentPage - 1)}
                >
                  {t("listing.previous")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentPage >= data.totalPages || isPending}
                  onClick={() => handlePageChange(currentPage + 1)}
                >
                  {t("listing.next")}
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Delete confirmation */}
      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={t("detail.deleteTitle")}
        description={t("listing.deleteDescription", {
          name: deleteTarget?.description ?? "",
        })}
        confirmLabel={t("actions.delete")}
        onConfirm={handleDelete}
        isLoading={isDeleting}
      />
    </div>
  );
}
