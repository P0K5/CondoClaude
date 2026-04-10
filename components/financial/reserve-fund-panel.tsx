'use client';

import { useTranslations } from 'next-intl';
import { Card } from '@/components/ui/card';
import { CurrencyDisplay } from '@/components/common/CurrencyDisplay';
import { CheckCircle, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

interface MonthlyHistoryEntry {
  month: string;
  amount: number;
}

interface ReserveFundPanelProps {
  currentBalance: number;
  minimumRequired: number;
  isCompliant: boolean;
  monthlyContribution: number;
  monthlyHistory: MonthlyHistoryEntry[];
  className?: string;
}

/**
 * ReserveFundPanel component
 * Displays reserve fund status including balance, minimum required, compliance,
 * and 12-month contribution history sparkline.
 */
export function ReserveFundPanel({
  currentBalance,
  minimumRequired,
  isCompliant,
  monthlyContribution,
  monthlyHistory,
  className,
}: ReserveFundPanelProps) {
  const t = useTranslations();

  // Calculate max value for chart scaling
  const maxAmount = Math.max(
    ...monthlyHistory.map((h) => h.amount),
    minimumRequired,
    currentBalance,
  );

  return (
    <Card className={cn('p-6', className)}>
      <div className="space-y-6">
        {/* Header with compliance status */}
        <div className="flex items-start justify-between">
          <div className="space-y-1">
            <h3 className="text-heading-3 font-bold text-foreground">
              {t('financial.reserveFund.title')}
            </h3>
            <p className="text-body-sm text-muted-foreground">
              {t('financial.reserveFund.subtitle')}
            </p>
          </div>

          {/* Compliance indicator */}
          <div
            className={cn('flex items-center gap-2 px-3 py-2 rounded-md', {
              'bg-status-success/10 text-status-success': isCompliant,
              'bg-status-danger/10 text-status-danger': !isCompliant,
            })}
            role="status"
            aria-label={isCompliant ? t('financial.reserveFund.compliant') : t('financial.reserveFund.notCompliant')}
          >
            {isCompliant ? (
              <>
                <CheckCircle size={20} className="flex-shrink-0" />
                <span className="text-body-sm font-medium">
                  {t('financial.reserveFund.compliant')}
                </span>
              </>
            ) : (
              <>
                <AlertCircle size={20} className="flex-shrink-0" />
                <span className="text-body-sm font-medium">
                  {t('financial.reserveFund.notCompliant')}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Current balance section */}
        <div className="space-y-2">
          <label className="text-body-sm font-medium text-muted-foreground">
            {t('financial.reserveFund.currentBalance')}
          </label>
          <div className="flex items-baseline gap-2">
            <div className="text-heading-2 font-bold text-foreground">
              <CurrencyDisplay amount={currentBalance} />
            </div>
          </div>
        </div>

        {/* Minimum required section */}
        <div className="space-y-2">
          <label className="text-body-sm font-medium text-muted-foreground">
            {t('financial.reserveFund.minimumRequired')}
            <span className="ml-1 text-body-xs">
              ({t('financial.reserveFund.minimumLabel')})
            </span>
          </label>
          <div className="flex items-center gap-3">
            <div className="flex-1">
              {/* Progress bar */}
              <div className="h-2 bg-secondary rounded-full overflow-hidden">
                <div
                  className={cn('h-full transition-all duration-300', {
                    'bg-status-success': isCompliant,
                    'bg-status-danger': !isCompliant,
                  })}
                  style={{
                    width: `${Math.min((currentBalance / minimumRequired) * 100, 100)}%`,
                  }}
                  role="progressbar"
                  aria-valuenow={currentBalance}
                  aria-valuemin={0}
                  aria-valuemax={minimumRequired}
                />
              </div>
            </div>
            <div className="text-body-sm font-medium text-foreground whitespace-nowrap">
              <CurrencyDisplay amount={minimumRequired} />
            </div>
          </div>
        </div>

        {/* Monthly contribution */}
        <div className="space-y-2">
          <label className="text-body-sm font-medium text-muted-foreground">
            {t('financial.reserveFund.monthlyContribution')}
          </label>
          <div className="text-body-lg font-semibold text-foreground">
            <CurrencyDisplay amount={monthlyContribution} />
          </div>
        </div>

        {/* Monthly history sparkline */}
        <div className="space-y-2">
          <label className="text-body-sm font-medium text-muted-foreground">
            {t('financial.reserveFund.monthlyHistory')}
          </label>
          <div className="h-16 flex items-end gap-1">
            {monthlyHistory.map((entry, idx) => {
              const heightPercent = maxAmount > 0 ? (entry.amount / maxAmount) * 100 : 0;
              return (
                <div
                  key={`${entry.month}-${idx}`}
                  className="flex-1 group relative"
                  title={`${entry.month}: €${entry.amount.toFixed(2)}`}
                >
                  <div
                    className="w-full bg-primary rounded-sm transition-all duration-200 group-hover:opacity-80"
                    style={{
                      height: `${Math.max(heightPercent, 4)}%`,
                    }}
                    role="img"
                    aria-label={`${entry.month}: €${entry.amount.toFixed(2)}`}
                  />
                </div>
              );
            })}
          </div>
          <div className="flex justify-between text-body-xs text-muted-foreground pt-1">
            <span>{monthlyHistory[0]?.month}</span>
            <span>{monthlyHistory[monthlyHistory.length - 1]?.month}</span>
          </div>
        </div>
      </div>
    </Card>
  );
}
