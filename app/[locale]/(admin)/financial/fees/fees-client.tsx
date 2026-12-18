"use client";

import { useState, useRef, useMemo } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/src/navigation";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { MoreVertical, DollarSign } from "lucide-react";
import type {
  SerializedPaginatedQuotas,
  SerializedQuotaWithProgress,
} from "@/services/quota.service";
import type { QuotaType } from "@prisma/client";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * A user-facing "kind" that maps from QuotaType.
 * Penalty and Adjustment are reserved for future quota-level kinds.
 */
type QuotaKind =
  | "BUDGET"
  | "RESERVE_FUND"
  | "EXTRAORDINARY"
  | "PENALTY"
  | "ADJUSTMENT";

const KIND_VALUES: QuotaKind[] = [
  "BUDGET",
  "RESERVE_FUND",
  "EXTRAORDINARY",
  "PENALTY",
  "ADJUSTMENT",
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function quotaTypeToKind(type: QuotaType): QuotaKind {
  switch (type) {
    case "ORDINARY":
      return "BUDGET";
    case "RESERVE_FUND":
      return "RESERVE_FUND";
    case "EXTRAORDINARY":
      return "EXTRAORDINARY";
    default:
      return "BUDGET";
  }
}

function getKindBadgeVariant(
  kind: QuotaKind,
): "default" | "secondary" | "outline" | "destructive" {
  switch (kind) {
    case "BUDGET":
      return "default";
    case "RESERVE_FUND":
      return "secondary";
    case "EXTRAORDINARY":
      return "outline";
    case "PENALTY":
      return "destructive";
    case "ADJUSTMENT":
      return "secondary";
  }
}

function getCollectionPercentage(quota: SerializedQuotaWithProgress): number {
  const total = Number(quota.totalAmount);
  if (total === 0) return 0;
  const collected = Number(quota.collectedAmount);
  return Math.round((collected / total) * 100);
}

function getProgressBarColor(percentage: number): string {
  if (percentage > 80) return "bg-status-success";
  if (percentage >= 40) return "bg-status-warning";
  return "bg-status-danger";
}

function getQuotaYear(quota: SerializedQuotaWithProgress): number {
  return new Date(quota.periodStart).getFullYear();
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function CollectionProgressBar({
  quota,
}: {
  quota: SerializedQuotaWithProgress;
}) {
  const percentage = getCollectionPercentage(quota);
  const color = getProgressBarColor(percentage);

  return (
    <div className="flex items-center gap-3 w-full">
      <div className="flex-1 h-2 bg-secondary rounded-full overflow-hidden">
        <div
          className={`h-full ${color} transition-all`}
          style={{ width: `${percentage}%` }}
        />
      </div>
      <span className="text-sm font-medium text-foreground min-w-fit">
        {percentage}%
      </span>
    </div>
  );
}

function KindBadge({ kind, label }: { kind: QuotaKind; label: string }) {
  return <Badge variant={getKindBadgeVariant(kind)}>{label}</Badge>;
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface FeesClientProps {
  data: SerializedPaginatedQuotas | null;
  currentPage: number;
  condominiumId: string;
  searchParams: {
    search: string;
    type: string;
    status: string;
    kind?: string;
    year?: string;
  };
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function FeesClient({
  data,
  currentPage,
  condominiumId,
  searchParams,
}: FeesClientProps) {
  const t = useTranslations("fees");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const params = useSearchParams();
  const [searchInput, setSearchInput] = useState(searchParams.search || "");
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ---------------------------------------------------------------------------
  // Apply filters client-side (kind + status)
  // Hooks must run unconditionally, before the `!data` early return below.
  // ---------------------------------------------------------------------------

  const quotasToDisplay = useMemo(() => {
    let result = data?.quotas ?? [];

    // Kind filter
    const kindParam = searchParams.kind;
    if (kindParam && kindParam !== "all") {
      result = result.filter((q) => quotaTypeToKind(q.type) === kindParam);
    }

    // Status filter
    // Treat 'overdue' and 'outstanding' as aliases for 'active' (not fully collected)
    const statusParam = searchParams.status;
    if (
      statusParam === "active" ||
      statusParam === "overdue" ||
      statusParam === "outstanding"
    ) {
      result = result.filter((q) => getCollectionPercentage(q) < 100);
    } else if (statusParam === "completed") {
      result = result.filter((q) => getCollectionPercentage(q) === 100);
    }

    return result;
  }, [data, searchParams.kind, searchParams.status]);

  // ---------------------------------------------------------------------------
  // Group by year
  // ---------------------------------------------------------------------------

  const groupedByYear = useMemo(() => {
    const groups = new Map<number, SerializedQuotaWithProgress[]>();
    for (const quota of quotasToDisplay) {
      const year = getQuotaYear(quota);
      if (!groups.has(year)) groups.set(year, []);
      groups.get(year)!.push(quota);
    }
    // Sort years descending
    return Array.from(groups.entries()).sort(([a], [b]) => b - a);
  }, [quotasToDisplay]);

  if (!data) {
    return (
      <div className="flex flex-col items-center justify-center py-12 px-4 flex-1">
        <p className="text-status-danger">{t("listing.error")}</p>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Filter handlers
  // ---------------------------------------------------------------------------

  const handleSearchChange = (value: string) => {
    setSearchInput(value);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => {
      const newParams = new URLSearchParams(params);
      if (value) newParams.set("search", value);
      else newParams.delete("search");
      newParams.set("page", "1");
      router.push(`/financial/fees?${newParams.toString()}`);
    }, 350);
  };

  const handleFilterChange = (filterId: string, value: string) => {
    const newParams = new URLSearchParams(params);
    if (value && value !== "all") newParams.set(filterId, value);
    else newParams.delete(filterId);
    newParams.set("page", "1");
    router.push(`/financial/fees?${newParams.toString()}`);
  };

  const handleReset = () => {
    setSearchInput("");
    router.push("/financial/fees");
  };

  // ---------------------------------------------------------------------------
  // Filter definitions
  // ---------------------------------------------------------------------------

  const filters: FilterDefinition[] = [
    {
      id: "kind",
      label: t("filters.kindFilter"),
      options: [
        { value: "all", label: t("filters.allKinds") },
        ...KIND_VALUES.map((k) => ({ value: k, label: t(`kind.${k}`) })),
      ],
    },
    {
      id: "status",
      label: t("filters.statusFilter"),
      options: [
        { value: "all", label: t("filters.allStatuses") },
        { value: "active", label: t("filters.statusOptions.active") },
        { value: "completed", label: t("filters.statusOptions.completed") },
      ],
    },
  ];

  const filterValues = {
    kind: searchParams.kind || "all",
    // Map 'overdue' and 'outstanding' to 'active' for display purposes
    status:
      searchParams.status === "overdue" || searchParams.status === "outstanding"
        ? "active"
        : searchParams.status || "all",
  };

  const isFiltered =
    !!searchParams.search ||
    (!!searchParams.status && searchParams.status !== "all") ||
    (!!searchParams.kind && searchParams.kind !== "all") ||
    !!searchParams.year;

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className="flex flex-col flex-1 gap-0">
      {/* Filter Bar (search + status dropdown) */}
      <FilterBar
        filters={filters}
        values={filterValues}
        onFilterChange={handleFilterChange}
        searchValue={searchInput}
        onSearchChange={handleSearchChange}
        onReset={handleReset}
        searchPlaceholder={t("filters.searchPlaceholder")}
      />

      {/* Content */}
      {quotasToDisplay.length === 0 ? (
        <div className="flex-1 flex items-center justify-center">
          {isFiltered ? (
            <EmptyState
              icon={<DollarSign size={48} />}
              title={t("listing.noResults.title")}
              description={t("listing.noResults.description")}
            />
          ) : (
            <EmptyState
              icon={<DollarSign size={48} />}
              title={t("listing.empty.title")}
              description={t("listing.empty.description")}
              action={{
                label: t("listing.createButton"),
                onClick: () => router.push("/financial/fees/extraordinary/new"),
              }}
            />
          )}
        </div>
      ) : (
        <>
          {/* Table — grouped by year */}
          <div className="flex-1 overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("table.description")}</TableHead>
                  <TableHead>{t("table.kind")}</TableHead>
                  <TableHead className="text-right">
                    {t("table.total")}
                  </TableHead>
                  <TableHead className="text-right">
                    {t("table.collected")}
                  </TableHead>
                  <TableHead>{t("table.status")}</TableHead>
                  <TableHead>{t("table.dueDate")}</TableHead>
                  <TableHead className="text-right">
                    {t("table.actions")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {groupedByYear.map(([year, quotas]) => (
                  <>
                    {/* Year section header */}
                    <TableRow
                      key={`year-${year}`}
                      className="bg-muted/30 hover:bg-muted/30"
                    >
                      <TableCell
                        colSpan={7}
                        className="py-2 px-4 text-sm font-semibold text-muted-foreground"
                      >
                        {year}
                      </TableCell>
                    </TableRow>

                    {/* Quotas for this year */}
                    {quotas.map((quota: SerializedQuotaWithProgress) => {
                      const kind = quotaTypeToKind(quota.type);
                      return (
                        <TableRow
                          key={quota.id}
                          className="cursor-pointer hover:bg-muted/50"
                          onClick={() =>
                            router.push(`/financial/fees/${quota.id}`)
                          }
                        >
                          <TableCell className="font-medium">
                            {quota.description}
                          </TableCell>
                          <TableCell>
                            <KindBadge kind={kind} label={t(`kind.${kind}`)} />
                          </TableCell>
                          <TableCell className="text-right">
                            {Number(quota.totalAmount).toLocaleString("pt-PT", {
                              style: "currency",
                              currency: "EUR",
                            })}
                          </TableCell>
                          <TableCell className="text-right">
                            {Number(quota.collectedAmount).toLocaleString(
                              "pt-PT",
                              {
                                style: "currency",
                                currency: "EUR",
                              },
                            )}
                          </TableCell>
                          <TableCell>
                            <CollectionProgressBar quota={quota} />
                          </TableCell>
                          <TableCell>
                            {quota.dueDate.toLocaleDateString("pt-PT")}
                          </TableCell>
                          <TableCell
                            className="text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 w-8 p-0"
                                >
                                  <MoreVertical size={16} />
                                  <span className="sr-only">
                                    {t("table.actions")}
                                  </span>
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem
                                  onClick={() =>
                                    router.push(`/financial/fees/${quota.id}`)
                                  }
                                >
                                  {t("actions.view")}
                                </DropdownMenuItem>
                                <DropdownMenuItem>
                                  {t("actions.edit")}
                                </DropdownMenuItem>
                                <DropdownMenuItem className="text-status-danger">
                                  {t("actions.delete")}
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Pagination */}
          {data.totalPages > 1 && (
            <div className="flex items-center justify-between py-4 border-t border-border">
              <p className="text-sm text-muted-foreground">
                {tCommon("pagination.page")} {data.page}{" "}
                {tCommon("pagination.of")} {data.totalPages}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={data.page === 1}
                  onClick={() => {
                    const newParams = new URLSearchParams(params);
                    newParams.set("page", String(data.page - 1));
                    router.push(`/financial/fees?${newParams.toString()}`);
                  }}
                >
                  {tCommon("pagination.previous")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={data.page === data.totalPages}
                  onClick={() => {
                    const newParams = new URLSearchParams(params);
                    newParams.set("page", String(data.page + 1));
                    router.push(`/financial/fees?${newParams.toString()}`);
                  }}
                >
                  {tCommon("pagination.next")}
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
