'use client';

import { useState, useRef } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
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

interface FeesClientProps {
  data: PaginatedQuotas | null;
  currentPage: number;
  condominiumId: string;
  searchParams: {
    search: string;
    type: string;
    status: string;
  };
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

  const handleReset = () => {
    setSearchInput('');
    router.push(`/${locale}/financial/fees`);
  };

  const filters: FilterDefinition[] = [
    {
      id: 'type',
      label: t('filters.typeFilter'),
      options: [
        { value: 'all', label: t('filters.allTypes') },
        { value: 'ORDINARY', label: t('types.ORDINARY') },
        { value: 'EXTRAORDINARY', label: t('types.EXTRAORDINARY') },
        { value: 'RESERVE_FUND', label: t('types.RESERVE_FUND') },
      ],
    },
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
    type: searchParams.type || 'all',
    status: searchParams.status || 'all',
  };

  const isFiltered =
    !!searchParams.search ||
    (!!searchParams.type && searchParams.type !== 'all') ||
    (!!searchParams.status && searchParams.status !== 'all');

  // Filter quotas by collection status if needed
  let quotasToDisplay = data.quotas;
  if (searchParams.status === 'active') {
    quotasToDisplay = data.quotas.filter((q) => {
      const percentage = getCollectionPercentage(q);
      return percentage < 100;
    });
  } else if (searchParams.status === 'completed') {
    quotasToDisplay = data.quotas.filter((q) => {
      const percentage = getCollectionPercentage(q);
      return percentage === 100;
    });
  }

  return (
    <div className="flex flex-col flex-1 gap-0">
      {/* Filter Bar */}
      <FilterBar
        filters={filters}
        values={filterValues}
        onFilterChange={handleFilterChange}
        searchValue={searchInput}
        onSearchChange={handleSearchChange}
        onReset={handleReset}
        searchPlaceholder={t('filters.searchPlaceholder')}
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
                onClick: () => router.push(`/${locale}/financial/fees/new`),
              }}
            />
          )}
        </div>
      ) : (
        <>
          {/* Table */}
          <div className="flex-1 overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('table.description')}</TableHead>
                  <TableHead>{t('table.type')}</TableHead>
                  <TableHead className="text-right">{t('table.total')}</TableHead>
                  <TableHead className="text-right">{t('table.collected')}</TableHead>
                  <TableHead>{t('table.status')}</TableHead>
                  <TableHead>{t('table.dueDate')}</TableHead>
                  <TableHead className="text-right">{t('table.actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {quotasToDisplay.map((quota: QuotaWithProgress) => (
                  <TableRow
                    key={quota.id}
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => router.push(`/${locale}/financial/fees/${quota.id}`)}
                  >
                    <TableCell className="font-medium">{quota.description}</TableCell>
                    <TableCell>
                      <Badge variant="outline">
                        {t(`types.${quota.type}`)}
                      </Badge>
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
