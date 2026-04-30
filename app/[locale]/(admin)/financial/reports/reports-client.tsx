'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type ReportType = 'balance-sheet' | 'payment-list' | 'expense-list';

interface BalanceSheetData {
  revenue: {
    ordinaryFees: string;
    extraordinaryFees: string;
    reserveFundContributions: string;
    penaltyIncome: string;
    adjustments: string;
    total: string;
  };
  expenses: Array<{ category: string; amount: string }>;
  totalExpenses: string;
  netBalance: string;
  reserveFundBalance: string;
  startDate: string;
  endDate: string;
}

interface PaymentListItem {
  id: string;
  paymentDate: string;
  unitIdentifier: string;
  ownerName: string;
  amount: string;
  method: string;
  reference: string | null;
  receiptNumber: string;
  chargeKinds: string;
}

interface ExpenseListItem {
  id: string;
  date: string;
  category: string;
  supplier: string | null;
  description: string;
  amount: string;
}

type ReportData =
  | { type: 'balance-sheet'; data: BalanceSheetData }
  | { type: 'payment-list'; data: PaymentListItem[] }
  | { type: 'expense-list'; data: ExpenseListItem[] };

// ---------------------------------------------------------------------------
// Locale-aware formatters
// ---------------------------------------------------------------------------

function intlLocale(locale: string): string {
  return locale === 'pt' ? 'pt-PT' : 'en-GB';
}

function formatEur(value: string, locale: string): string {
  return new Intl.NumberFormat(intlLocale(locale), {
    style: 'currency',
    currency: 'EUR',
  }).format(Number(value));
}

function formatAdjustmentDisplay(value: string, locale: string): string {
  const num = Number(value);
  const abs = new Intl.NumberFormat(intlLocale(locale), {
    style: 'currency',
    currency: 'EUR',
  }).format(Math.abs(num));
  if (num < 0) return `−${abs}`; // U+2212 minus sign
  return `+${abs}`;
}

function formatDate(dateStr: string, locale: string): string {
  return new Date(dateStr).toLocaleDateString(intlLocale(locale), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

// ---------------------------------------------------------------------------
// Quick period helpers (locale-independent)
// ---------------------------------------------------------------------------

function thisMonthRange(): { start: string; end: string } {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  };
}

function thisQuarterRange(): { start: string; end: string } {
  const now = new Date();
  const q = Math.floor(now.getMonth() / 3);
  const start = new Date(now.getFullYear(), q * 3, 1);
  const end = new Date(now.getFullYear(), q * 3 + 3, 0);
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  };
}

function thisYearRange(): { start: string; end: string } {
  const now = new Date();
  return {
    start: `${now.getFullYear()}-01-01`,
    end: `${now.getFullYear()}-12-31`,
  };
}

function lastYearRange(): { start: string; end: string } {
  const now = new Date();
  const y = now.getFullYear() - 1;
  return {
    start: `${y}-01-01`,
    end: `${y}-12-31`,
  };
}

// ---------------------------------------------------------------------------
// ReportsClient
// ---------------------------------------------------------------------------

interface ReportsClientProps {
  locale: string;
}

export function ReportsClient({ locale }: ReportsClientProps) {
  const t = useTranslations('dashboard.reports');
  const tSelector = useTranslations('dashboard.reports.selector');
  const tTypes = useTranslations('dashboard.reports.types');
  const tPreview = useTranslations('dashboard.reports.preview');
  const tExport = useTranslations('dashboard.reports.export');
  const tErrors = useTranslations('dashboard.reports.errors');

  const [reportType, setReportType] = useState<ReportType>('balance-sheet');
  const [startDate, setStartDate] = useState<string>(thisYearRange().start);
  const [endDate, setEndDate] = useState<string>(thisYearRange().end);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reportData, setReportData] = useState<ReportData | null>(null);

  function applyRange(range: { start: string; end: string }) {
    setStartDate(range.start);
    setEndDate(range.end);
  }

  async function handleGenerate() {
    if (!startDate || !endDate) {
      setError(tErrors('selectDates'));
      return;
    }
    if (startDate >= endDate) {
      setError(tErrors('startBeforeEnd'));
      return;
    }

    setLoading(true);
    setError(null);
    setReportData(null);

    try {
      const url = `/api/reports/balance?type=${reportType}&startDate=${startDate}&endDate=${endDate}&format=json`;
      const res = await fetch(url);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
      }
      const json = await res.json();

      if (reportType === 'balance-sheet') {
        setReportData({ type: 'balance-sheet', data: json as BalanceSheetData });
      } else if (reportType === 'payment-list') {
        setReportData({ type: 'payment-list', data: json as PaymentListItem[] });
      } else {
        setReportData({ type: 'expense-list', data: json as ExpenseListItem[] });
      }
    } catch (err) {
      setError((err as Error).message ?? tErrors('fetchFailed'));
    } finally {
      setLoading(false);
    }
  }

  function handleExport(format: 'pdf' | 'csv') {
    const url = `/api/reports/balance?type=${reportType}&startDate=${startDate}&endDate=${endDate}&format=${format}`;
    window.open(url, '_blank');
  }

  return (
    <div className="flex flex-col gap-6 p-6">
      {/* ── Report Selector ─────────────────────────────────────────────── */}
      <div className="rounded-lg border border-border bg-card p-6 shadow-sm">
        <h2 className="text-heading-3 text-foreground mb-4">{t('selectorTitle')}</h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
          <div className="flex flex-col gap-1">
            <Label htmlFor="report-type">{tSelector('reportType')}</Label>
            <Select
              value={reportType}
              onValueChange={(val) => setReportType(val as ReportType)}
            >
              <SelectTrigger id="report-type" aria-label={tSelector('reportType')}>
                <SelectValue placeholder={tSelector('reportType')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="balance-sheet">{tTypes('balanceSheet')}</SelectItem>
                <SelectItem value="payment-list">{tTypes('paymentList')}</SelectItem>
                <SelectItem value="expense-list">{tTypes('expenseList')}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="start-date">{tSelector('startDate')}</Label>
            <Input
              id="start-date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              aria-label={tSelector('startDate')}
            />
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="end-date">{tSelector('endDate')}</Label>
            <Input
              id="end-date"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              aria-label={tSelector('endDate')}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mb-4">
          <span className="text-body-sm text-muted-foreground self-center">
            {tSelector('quickPeriod')}
          </span>
          <Button variant="outline" size="sm" onClick={() => applyRange(thisMonthRange())} type="button">
            {tSelector('thisMonth')}
          </Button>
          <Button variant="outline" size="sm" onClick={() => applyRange(thisQuarterRange())} type="button">
            {tSelector('thisQuarter')}
          </Button>
          <Button variant="outline" size="sm" onClick={() => applyRange(thisYearRange())} type="button">
            {tSelector('thisYear')}
          </Button>
          <Button variant="outline" size="sm" onClick={() => applyRange(lastYearRange())} type="button">
            {tSelector('lastYear')}
          </Button>
        </div>

        <Button onClick={handleGenerate} disabled={loading}>
          {loading ? tSelector('generating') : tSelector('generate')}
        </Button>

        {error && (
          <p className="mt-3 text-body-sm text-destructive" role="alert">
            {error}
          </p>
        )}
      </div>

      {/* ── Report Preview ───────────────────────────────────────────────── */}
      {reportData && (
        <div className="rounded-lg border border-border bg-card p-6 shadow-sm">
          <h2 className="text-heading-3 text-foreground mb-4">{tPreview('title')}</h2>

          {reportData.type === 'balance-sheet' && (
            <BalanceSheetPreview data={reportData.data} locale={locale} />
          )}

          {reportData.type === 'payment-list' && (
            <PaymentListPreview data={reportData.data} locale={locale} />
          )}

          {reportData.type === 'expense-list' && (
            <ExpenseListPreview data={reportData.data} locale={locale} />
          )}

          <div className="flex gap-3 mt-6 pt-4 border-t border-border">
            <Button variant="outline" onClick={() => handleExport('pdf')} aria-label={tExport('pdf')}>
              {tExport('pdf')}
            </Button>
            <Button variant="outline" onClick={() => handleExport('csv')} aria-label={tExport('csv')}>
              {tExport('csv')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Balance Sheet Preview
// ---------------------------------------------------------------------------

function BalanceSheetPreview({ data, locale }: { data: BalanceSheetData; locale: string }) {
  const t = useTranslations('dashboard.reports.preview.balanceSheet');
  const tCategories = useTranslations('expenses.categories');
  const periodLabel = `${formatDate(data.startDate, locale)} – ${formatDate(data.endDate, locale)}`;

  function categoryLabel(cat: string): string {
    try {
      return tCategories(cat as 'MAINTENANCE' | 'CLEANING' | 'INSURANCE' | 'ELEVATOR' | 'UTILITIES' | 'ADMIN' | 'OTHER');
    } catch {
      return cat;
    }
  }

  return (
    <div className="font-mono text-sm" style={{ fontVariantNumeric: 'tabular-nums' }}>
      <p className="text-body font-semibold mb-4">
        {t('title')} &mdash; {periodLabel}
      </p>

      <div className="mb-4">
        <p className="text-body-sm font-bold uppercase tracking-wide text-muted-foreground mb-2">
          {t('revenue')}
        </p>
        <ReportLineItem label={t('ordinaryFees')} value={formatEur(data.revenue.ordinaryFees, locale)} />
        <ReportLineItem label={t('extraordinaryFees')} value={formatEur(data.revenue.extraordinaryFees, locale)} />
        <ReportLineItem label={t('reserveFundContributions')} value={formatEur(data.revenue.reserveFundContributions, locale)} />
        <ReportLineItem label={t('penaltyIncome')} value={formatEur(data.revenue.penaltyIncome, locale)} />
        <ReportLineItem label={t('adjustments')} value={formatAdjustmentDisplay(data.revenue.adjustments, locale)} />
        <div className="border-t border-border mt-1 pt-1">
          <ReportLineItem label={t('totalRevenue')} value={formatEur(data.revenue.total, locale)} bold />
        </div>
      </div>

      <div className="mb-4">
        <p className="text-body-sm font-bold uppercase tracking-wide text-muted-foreground mb-2">
          {t('expenses')}
        </p>
        {data.expenses.map((e, i) => (
          <ReportLineItem key={i} label={categoryLabel(e.category)} value={formatEur(e.amount, locale)} />
        ))}
        <div className="border-t border-border mt-1 pt-1">
          <ReportLineItem label={t('totalExpenses')} value={formatEur(data.totalExpenses, locale)} bold />
        </div>
      </div>

      <div className="border-t-2 border-foreground mt-2 pt-3">
        <ReportLineItem label={t('netBalance')} value={formatEur(data.netBalance, locale)} bold large />
        <ReportLineItem label={t('reserveFundBalance')} value={formatEur(data.reserveFundBalance, locale)} />
      </div>
    </div>
  );
}

interface ReportLineItemProps {
  label: string;
  value: string;
  bold?: boolean;
  large?: boolean;
}

function ReportLineItem({ label, value, bold, large }: ReportLineItemProps) {
  const textClass = [
    'flex justify-between py-0.5 px-2',
    bold ? 'font-semibold' : '',
    large ? 'text-base' : 'text-sm',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={textClass}>
      <span>{label}</span>
      <span className="text-right">{value}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Payment List Preview
// ---------------------------------------------------------------------------

function PaymentListPreview({ data, locale }: { data: PaymentListItem[]; locale: string }) {
  const t = useTranslations('dashboard.reports.preview.paymentList');

  if (data.length === 0) {
    return <p className="text-body-sm text-muted-foreground">{t('noData')}</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" role="table">
        <thead>
          <tr className="border-b border-border text-left text-muted-foreground">
            <th className="py-2 pr-3 font-semibold" scope="col">{t('date')}</th>
            <th className="py-2 pr-3 font-semibold" scope="col">{t('receiptNumber')}</th>
            <th className="py-2 pr-3 font-semibold" scope="col">{t('unit')}</th>
            <th className="py-2 pr-3 font-semibold" scope="col">{t('owner')}</th>
            <th className="py-2 pr-3 font-semibold text-right" scope="col">{t('amount')}</th>
            <th className="py-2 pr-3 font-semibold" scope="col">{t('method')}</th>
            <th className="py-2 pr-3 font-semibold" scope="col">{t('reference')}</th>
            <th className="py-2 font-semibold" scope="col">{t('chargeKind')}</th>
          </tr>
        </thead>
        <tbody>
          {data.map((p) => (
            <tr key={p.id} className="border-b border-border last:border-0">
              <td className="py-2 pr-3">{formatDate(p.paymentDate, locale)}</td>
              <td className="py-2 pr-3 font-mono text-xs">{p.receiptNumber}</td>
              <td className="py-2 pr-3">{p.unitIdentifier}</td>
              <td className="py-2 pr-3">{p.ownerName}</td>
              <td className="py-2 pr-3 text-right" style={{ fontVariantNumeric: 'tabular-nums' }}>
                {formatEur(p.amount, locale)}
              </td>
              <td className="py-2 pr-3">{p.method}</td>
              <td className="py-2 pr-3 text-muted-foreground">{p.reference ?? '—'}</td>
              <td className="py-2">
                <span className="inline-block rounded px-1.5 py-0.5 bg-muted text-xs font-mono">
                  {p.chargeKinds}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Expense List Preview
// ---------------------------------------------------------------------------

function ExpenseListPreview({ data, locale }: { data: ExpenseListItem[]; locale: string }) {
  const t = useTranslations('dashboard.reports.preview.expenseList');
  const tCategories = useTranslations('expenses.categories');

  function categoryLabel(cat: string): string {
    try {
      return tCategories(cat as 'MAINTENANCE' | 'CLEANING' | 'INSURANCE' | 'ELEVATOR' | 'UTILITIES' | 'ADMIN' | 'OTHER');
    } catch {
      return cat;
    }
  }

  if (data.length === 0) {
    return <p className="text-body-sm text-muted-foreground">{t('noData')}</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" role="table">
        <thead>
          <tr className="border-b border-border text-left text-muted-foreground">
            <th className="py-2 pr-3 font-semibold" scope="col">{t('date')}</th>
            <th className="py-2 pr-3 font-semibold" scope="col">{t('category')}</th>
            <th className="py-2 pr-3 font-semibold" scope="col">{t('supplier')}</th>
            <th className="py-2 pr-3 font-semibold" scope="col">{t('description')}</th>
            <th className="py-2 font-semibold text-right" scope="col">{t('amount')}</th>
          </tr>
        </thead>
        <tbody>
          {data.map((e) => (
            <tr key={e.id} className="border-b border-border last:border-0">
              <td className="py-2 pr-3">{formatDate(e.date, locale)}</td>
              <td className="py-2 pr-3">{categoryLabel(e.category)}</td>
              <td className="py-2 pr-3 text-muted-foreground">{e.supplier ?? '—'}</td>
              <td className="py-2 pr-3">{e.description}</td>
              <td className="py-2 text-right" style={{ fontVariantNumeric: 'tabular-nums' }}>
                {formatEur(e.amount, locale)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
