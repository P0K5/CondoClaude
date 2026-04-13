'use client';

import { useState, useRef, useMemo } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { FilterBar, type FilterDefinition } from '@/components/common/FilterBar';
import { EmptyState } from '@/components/common/EmptyState';
import { MoreVertical, DollarSign } from 'lucide-react';
import type { PaginatedQuotas, QuotaWithProgress } from '@/services/quota.service';
import type { QuotaType } from '@prisma/client';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * A user-facing "kind" that maps from QuotaType.
 * Penalty and Adjustment are reserved for future quota-level kinds.
 */
type QuotaKind = 'BUDGET' | 'RESERVE_FUND' | 'EXTRAORDINARY' | 'PENALTY' | 'ADJUSTMENT';

/**
 * Filter pills for kind. Default hides Reserve Fund and Penalty/Adjustment
 * since they clutter the main view.
 */
const KIND_PILLS: Array<{ value: string; kinds: QuotaKind[] | null }> = [
  { value: 'all', kinds: null },
  { value: 'BUDGET', kinds: ['BUDGET'] },
  { value: 'RESERVE_FUND', kinds: ['RESERVE_FUND'] },
  { value: 'EXTRAORDINARY', kinds: ['EXTRAORDINARY'] },
  { value: 'PENALTY', kinds: ['PENALTY'] },
  { value: 'ADJUSTMENT', kinds: ['ADJUSTMENT'] },
];

/**
 * Kinds hidden in the default (no explicit kind filter) view.
 * Users must select the "All" pill or a specific pill to see these.
 */
const DEFAULT_HIDDEN_KINDS: QuotaKind[] = ['RESERVE_FUND', 'PENALTY', 'ADJUSTMENT'];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function quotaTypeToKind(type: QuotaType): QuotaKind {
  switch (type) {
    case 'ORDINARY':
      return 'BUDGET';
    case 'RESERVE_FUND':
      return 'RESERVE_FUND';
    case 'EXTRAORDINARY':
      return 'EXTRAORDINARY';
    default:
      return 'BUDGET';
  }
}

function getKindBadgeVariant(kind: QuotaKind): 'default' | 'secondary' | 'outline' | 'destructive' {
  switch (kind) {
    case 'BUDGET':
      return 'default';
    case 'RESERVE_FUND':
      return 'secondary';
    case 'EXTRAORDINARY':
      return 'outline';
    case 'PENALTY':
      return 'destructive';
    case 'ADJUSTMENT':
      return 'secondary';
  }
}

function getCollectionPercentage(quota: QuotaWithProgress): number {
  const total = Number(quota.totalAmount);
  if (total === 0) return 0;
  const collected = Number(quota.collectedAmount);
  return Math.round((collected / total) * 100);
}

function getProgressBarColor(percentage: number): string {
  if (percentage > 80) return 'bg-status-success';
  if (percentage >= 40) return 'bg-status-warning';
  return 'bg-status-danger';
}

function getQuotaYear(quota: QuotaWithProgress): number {
  return new Date(quota.periodStart).getFullYear();
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function CollectionProgressBar({ quota }: { quota: QuotaWithProgress }) {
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
  return (
    <Badge variant={getKindBadgeVariant(kind)}>
      {label}
    </Badge>
  );
}

// ---------------------------------------------------------------------------
// Kind filter pills
// ---------------------------------------------------------------------------

interface KindPillsProps {
  activeKind: string;
  onKindChange: (kind: string) => void;
  t: ReturnType<typeof useTranslations>;
}

function KindFilterPills({ activeKind, onKindChange, t }: KindPillsProps) {
  return (
    <div className="flex flex-wrap gap-2 px-4 py-3 border-b border-border">
      {KIND_PILLS.map(({ value }) => {
        const isActive = activeKind === value;
        const label = value === 'all'
          ? t('filters.allKinds')
          : t(`kind.${value}`);

        return (
          <button
            key={value}
            type="button"
            onClick={() => onKindChange(value)}
            className={[
              'inline-flex items-center px-3 py-1 rounded-full text-sm font-medium transition-colors',
              isActive
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground hover:bg-muted/80',
            ].join(' ')}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface FeesClientProps {
  data: PaginatedQuotas | null;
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
  const t = useTranslations('fees');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const [searchInput, setSearchInput] = useState(searchParams.search || '');
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (!data) {
    return (
      <div className="flex flex-col items-center justify-center py-12 px-4 flex-1">
        <p className="text-status-danger">{t('listing.error')}</p>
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
      if (value) newParams.set('search', value); else newParams.delete('search');
      newParams.set('page', '1');
      router.push(`/${locale}/financial/fees?${newParams.toString()}`);
    }, 350);
  };

  const handleFilterChange = (filterId: string, value: string) => {
    const newParams = new URLSearchParams(params);
    if (value && value !== 'all') newParams.set(filterId, value); else newParams.delete(filterId);
    newParams.set('page', '1');
    router.push(`/${locale}/financial/fees?${newParams.toString()}`);
  };

  const handleKindChange = (kind: string) => {
    const newParams = new URLSearchParams(params);
    if (kind && kind !== 'all') newParams.set('kind', kind); else newParams.delete('kind');
    newParams.set('page', '1');
    router.push(`/${locale}/financial/fees?${newParams.toString()}`);
  };

  const handleReset = () => {
    setSearchInput('');
    router.push(`/${locale}/financial/fees`);
  };

  // ---------------------------------------------------------------------------
  // Filter definitions (status only — kind handled via pills, type removed)
  // ---------------------------------------------------------------------------

  const filters: FilterDefinition[] = [
    {
      id: 'status',
      label: t('filters.statusFilter'),
      options: [
        { value: 'all', label: t('filters.allStatuses') },
        { value: 'active', label: t('filters.statusOptions.active') },
        { value: 'completed', label: t('filters.statusOptions.completed') },
      ],
    },
  ];

  const filterValues = {
    status: searchParams.status || 'all',
  };

  const activeKind = searchParams.kind || 'default';

  const isFiltered =
    !!searchParams.search ||
    (!!searchParams.status && searchParams.status !== 'all') ||
    (!!searchParams.kind && searchParams.kind !== 'all') ||
    !!searchParams.year;

  // ---------------------------------------------------------------------------
  // Apply filters client-side (kind + status)
  // ---------------------------------------------------------------------------

  const quotasToDisplay = useMemo(() => {
    let result = data.quotas;

    // Kind filter
    const kindParam = searchParams.kind;
    if (!kindParam || kindParam === 'all') {
      // Default: hide Reserve Fund, Penalty, Adjustment
      result = result.filter((q) => {
        const kind = quotaTypeToKind(q.type);
        return !DEFAULT_HIDDEN_KINDS.includes(kind);
      });
    } else {
      // Show only the selected kind
      result = result.filter((q) => quotaTypeToKind(q.type) === kindParam);
    }

    // Status filter
    if (searchParams.status === 'active') {
      result = result.filter((q) => getCollectionPercentage(q) < 100);
    } else if (searchParams.status === 'completed') {
      result = result.filter((q) => getCollectionPercentage(q) === 100);
    }

    return result;
  }, [data.quotas, searchParams.kind, searchParams.status]);

  // ---------------------------------------------------------------------------
  // Group by year
  // ---------------------------------------------------------------------------

  const groupedByYear = useMemo(() => {
    const groups = new Map<number, QuotaWithProgress[]>();
    for (const quota of quotasToDisplay) {
      const year = getQuotaYear(quota);
      if (!groups.has(year)) groups.set(year, []);
      groups.get(year)!.push(quota);
    }
    // Sort years descending
    return Array.from(groups.entries()).sort(([a], [b]) => b - a);
  }, [quotasToDisplay]);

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
        searchPlaceholder={t('filters.searchPlaceholder')}
      />

      {/* Kind filter pills */}
      <KindFilterPills
        activeKind={searchParams.kind || 'default'}
        onKindChange={handleKindChange}
        t={t}
      />

      {/* Content */}
      {quotasToDisplay.length === 0 ? (
        <div className="flex-1 flex items-center justify-center">
          {isFiltered ? (
            <EmptyState
              icon={<DollarSign size={48} />}
              title={t('listing.noResults.title')}
              description={t('listing.noResults.description')}
            />
          ) : (
            <EmptyState
              icon={<DollarSign size={48} />}
              title={t('listing.empty.title')}
              description={t('listing.empty.description')}
              action={{
                label: t('listing.createButton'),
                onClick: () => router.push(`/${locale}/financial/fees/extraordinary/new`),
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
                  <TableHead>{t('table.description')}</TableHead>
                  <TableHead>{t('table.kind')}</TableHead>
                  <TableHead className="text-right">{t('table.total')}</TableHead>
                  <TableHead className="text-right">{t('table.collected')}</TableHead>
                  <TableHead>{t('table.status')}</TableHead>
                  <TableHead>{t('table.dueDate')}</TableHead>
                  <TableHead className="text-right">{t('table.actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {groupedByYear.map(([year, quotas]) => (
                  <>
                    {/* Year section header */}
                    <TableRow key={`year-${year}`} className="bg-muted/30 hover:bg-muted/30">
                      <TableCell
                        colSpan={7}
                        className="py-2 px-4 text-sm font-semibold text-muted-foreground"
                      >
                        {year}
                      </TableCell>
                    </TableRow>

                    {/* Quotas for this year */}
                    {quotas.map((quota: QuotaWithProgress) => {
                      const kind = quotaTypeToKind(quota.type);
                      return (
                        <TableRow
                          key={quota.id}
                          className="cursor-pointer hover:bg-muted/50"
                          onClick={() => router.push(`/${locale}/financial/fees/${quota.id}`)}
                        >
                          <TableCell className="font-medium">{quota.description}</TableCell>
                          <TableCell>
                            <KindBadge kind={kind} label={t(`kind.${kind}`)} />
                          </TableCell>
                          <TableCell className="text-right">
                            {Number(quota.totalAmount).toLocaleString('pt-PT', {
                              style: 'currency',
                              currency: 'EUR',
                            })}
                          </TableCell>
                          <TableCell className="text-right">
                            {Number(quota.collectedAmount).toLocaleString('pt-PT', {
                              style: 'currency',
                              currency: 'EUR',
                            })}
                          </TableCell>
                          <TableCell>
                            <CollectionProgressBar quota={quota} />
                          </TableCell>
                          <TableCell>
                            {quota.dueDate.toLocaleDateString('pt-PT')}
                          </TableCell>
                          <TableCell
                            className="text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                                  <MoreVertical size={16} />
                                  <span className="sr-only">{t('table.actions')}</span>
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem
                                  onClick={() => router.push(`/${locale}/financial/fees/${quota.id}`)}
                                >
                                  {t('actions.view')}
                                </DropdownMenuItem>
                                <DropdownMenuItem>
                                  {t('actions.edit')}
                                </DropdownMenuItem>
                                <DropdownMenuItem className="text-status-danger">
                                  {t('actions.delete')}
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
                {tCommon('pagination.page')} {data.page} {tCommon('pagination.of')}{' '}
                {data.totalPages}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={data.page === 1}
                  onClick={() => {
                    const newParams = new URLSearchParams(params);
                    newParams.set('page', String(data.page - 1));
                    router.push(`/${locale}/financial/fees?${newParams.toString()}`);
                  }}
                >
                  {tCommon('pagination.previous')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={data.page === data.totalPages}
                  onClick={() => {
                    const newParams = new URLSearchParams(params);
                    newParams.set('page', String(data.page + 1));
                    router.push(`/${locale}/financial/fees?${newParams.toString()}`);
                  }}
                >
                  {tCommon('pagination.next')}
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
