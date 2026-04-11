'use client';

import { useState, useRef } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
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
import { KPICard } from '@/components/common/KPICard';
import { MoreVertical, CreditCard } from 'lucide-react';
import type { PaginatedPayments, PaymentWithDetails } from '@/services/payment.service';
import type { PaymentKPIs } from './actions';

interface PaymentsClientProps {
  data: PaginatedPayments | null;
  kpiData: PaymentKPIs | null;
  currentPage: number;
  condominiumId: string;
  searchParams: {
    search: string;
    unit: string;
    method: string;
    dateFrom: string;
    dateTo: string;
  };
}

const PAYMENT_METHODS = {
  TRANSFER: 'Bank Transfer',
  MBWAY: 'MB WAY',
  CASH: 'Cash',
  CHECK: 'Check',
  OTHER: 'Other',
};

export function PaymentsClient({
  data,
  kpiData,
  currentPage,
  condominiumId,
  searchParams,
}: PaymentsClientProps) {
  const t = useTranslations('payments');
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
      if (value) newParams.set('search', value);
      else newParams.delete('search');
      newParams.set('page', '1');
      router.push(`/${locale}/financial/payments?${newParams.toString()}`);
    }, 350);
  };

  const handleFilterChange = (filterId: string, value: string) => {
    const newParams = new URLSearchParams(params);
    if (value && value !== 'all') newParams.set(filterId, value);
    else newParams.delete(filterId);
    newParams.set('page', '1');
    router.push(`/${locale}/financial/payments?${newParams.toString()}`);
  };

  const handleDateChange = (dateType: 'dateFrom' | 'dateTo', value: string) => {
    const newParams = new URLSearchParams(params);
    if (value) newParams.set(dateType, value);
    else newParams.delete(dateType);
    newParams.set('page', '1');
    router.push(`/${locale}/financial/payments?${newParams.toString()}`);
  };

  const handleReset = () => {
    setSearchInput('');
    router.push(`/${locale}/financial/payments`);
  };

  const filters: FilterDefinition[] = [
    {
      id: 'method',
      label: t('filters.methodFilter'),
      options: [
        { value: 'all', label: t('filters.allMethods') },
        { value: 'TRANSFER', label: 'Bank Transfer' },
        { value: 'MBWAY', label: 'MB WAY' },
        { value: 'CASH', label: 'Cash' },
        { value: 'CHECK', label: 'Check' },
        { value: 'OTHER', label: 'Other' },
      ],
    },
  ];

  const filterValues = {
    method: searchParams.method || 'all',
  };

  const isFiltered =
    !!searchInput ||
    (!!searchParams.method && searchParams.method !== 'all') ||
    !!searchParams.dateFrom ||
    !!searchParams.dateTo;

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('pt-PT', {
      style: 'currency',
      currency: 'EUR',
    }).format(amount);
  };

  const formatDate = (date: Date | string) => {
    const d = typeof date === 'string' ? new Date(date) : date;
    return d.toLocaleDateString('pt-PT');
  };

  const handleViewDetails = (paymentId: string) => {
    router.push(`/${locale}/financial/payments/${paymentId}`);
  };

  const handleDownloadReceipt = (paymentId: string) => {
    window.open(`/api/receipts/${paymentId}/pdf`, '_blank');
  };

  const handleResendEmail = () => {
    console.log('Resend receipt email - feature coming soon');
    alert('Resend receipt email feature will be available soon');
  };

  return (
    <div className="flex flex-col flex-1 gap-0">
      {/* KPI Cards */}
      {kpiData && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-6 border-b border-border">
          <KPICard
            icon={<CreditCard size={24} />}
            label={t('kpi.thisMonth')}
            value={formatCurrency(kpiData.thisMonth.totalAmount)}
            trend={
              kpiData.thisMonth.paymentCount > 0
                ? {
                    percentage: kpiData.thisMonth.paymentCount,
                    direction: 'up' as const,
                  }
                : undefined
            }
          />
          <KPICard
            icon={<CreditCard size={24} />}
            label={t('kpi.outstanding')}
            value={formatCurrency(kpiData.outstanding.totalAmount)}
            trend={
              kpiData.outstanding.chargeCount > 0
                ? {
                    percentage: kpiData.outstanding.chargeCount,
                    direction: 'down' as const,
                  }
                : undefined
            }
          />
          <KPICard
            icon={<CreditCard size={24} />}
            label={t('kpi.overdue')}
            value={formatCurrency(kpiData.overdue.totalAmount)}
            trend={
              kpiData.overdue.chargeCount > 0
                ? {
                    percentage: kpiData.overdue.chargeCount,
                    direction: 'down' as const,
                  }
                : undefined
            }
            className={
              kpiData.overdue.chargeCount > 0
                ? 'border-l-4 border-l-status-danger'
                : ''
            }
          />
        </div>
      )}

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
      {data.payments.length === 0 ? (
        <div className="flex-1 flex items-center justify-center">
          {isFiltered ? (
            <EmptyState
              icon={<CreditCard size={48} />}
              title={t('listing.noResults.title')}
              description={t('listing.noResults.description')}
            />
          ) : (
            <EmptyState
              icon={<CreditCard size={48} />}
              title={t('listing.empty.title')}
              description={t('listing.empty.description')}
              action={{
                label: t('listing.createButton'),
                onClick: () =>
                  router.push(`/${locale}/financial/payments/new`),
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
                  <TableHead>{t('table.receipt')}</TableHead>
                  <TableHead>{t('table.unit')}</TableHead>
                  <TableHead>{t('table.owner')}</TableHead>
                  <TableHead className="text-right">
                    {t('table.amount')}
                  </TableHead>
                  <TableHead>{t('table.method')}</TableHead>
                  <TableHead>{t('table.date')}</TableHead>
                  <TableHead className="text-right">{t('table.actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.payments.map((payment: PaymentWithDetails) => (
                  <TableRow
                    key={payment.id}
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => handleViewDetails(payment.id)}
                  >
                    <TableCell className="font-mono font-medium">
                      {payment.receiptNumber}
                    </TableCell>
                    <TableCell>{payment.unit.identifier}</TableCell>
                    <TableCell>
                      {payment.unit.currentOwner?.name || '—'}
                    </TableCell>
                    <TableCell className="text-right">
                      {formatCurrency(Number(payment.amount))}
                    </TableCell>
                    <TableCell>
                      {
                        PAYMENT_METHODS[
                          payment.method as keyof typeof PAYMENT_METHODS
                        ]
                      }
                    </TableCell>
                    <TableCell>{formatDate(payment.paymentDate)}</TableCell>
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
                            <span className="sr-only">{t('table.actions')}</span>
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() => handleViewDetails(payment.id)}
                          >
                            {t('actions.view')}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => handleDownloadReceipt(payment.id)}
                          >
                            {t('actions.download')}
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={handleResendEmail}>
                            {t('actions.resend')}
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
                    router.push(
                      `/${locale}/financial/payments?${newParams.toString()}`
                    );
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
                    router.push(
                      `/${locale}/financial/payments?${newParams.toString()}`
                    );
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
