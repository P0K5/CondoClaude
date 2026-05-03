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

type ReportType = 'balance-sheet' | 'payment-list' | 'expense-list' | 'budget-execution';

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

interface BudgetExecutionCategoryItem {
  id: string;
  name: string;
  group: string | null;
  isSystem: boolean;
  plannedAmount: string;
  actualSpent: string;
  remaining: string;
  percentUsed: number;
}

interface BudgetExecutionData {
  fiscalYear: number;
  execution: {
    categories: BudgetExecutionCategoryItem[];
    totals: { totalPlanned: string; totalSpent: string; totalRemaining: string; overallPercentUsed: number };
  };
  income: {
    ordinary: { invoiced: string; collected: string; outstanding: string };
    extraordinary: { invoiced: string; collected: string; outstanding: string };
    reserveFund: { invoiced: string; collected: string; outstanding: string };
    penalties: { charged: string; collected: string };
    totalCollected: string;
  };
  reserveFund: {
    openingBalance: string;
    contributionsThisYear: string;
    disbursements: string;
    closingBalance: string;
  };
}

type ReportData =
  | { type: 'balance-sheet'; data: BalanceSheetData }
  | { type: 'payment-list'; data: PaymentListItem[] }
  | { type: 'expense-list'; data: ExpenseListItem[] }
  | { type: 'budget-execution'; data: BudgetExecutionData };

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
  const t = useTranslations('financial.reports');
  const tSelector = useTranslations('financial.reports.selector');
  const tTypes = useTranslations('financial.reports.types');
  const tPreview = useTranslations('financial.reports.preview');
  const tExport = useTranslations('financial.reports.export');
  const tErrors = useTranslations('financial.reports.errors');

  const [reportType, setReportType] = useState<ReportType>('balance-sheet');
  const [startDate, setStartDate] = useState<string>(thisYearRange().start);
  const [endDate, setEndDate] = useState<string>(thisYearRange().end);
  const [fiscalYear, setFiscalYear] = useState<string>(String(new Date().getFullYear()));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reportData, setReportData] = useState<ReportData | null>(null);

  function applyRange(range: { start: string; end: string }) {
    setStartDate(range.start);
    setEndDate(range.end);
  }

  async function handleGenerate() {
    if (reportType === 'budget-execution') {
      if (!fiscalYear || isNaN(parseInt(fiscalYear, 10))) {
        setError(tErrors('selectDates'));
        return;
      }
    } else {
      if (!startDate || !endDate) {
        setError(tErrors('selectDates'));
        return;
      }
      if (startDate >= endDate) {
        setError(tErrors('startBeforeEnd'));
        return;
      }
    }

    setLoading(true);
    setError(null);
    setReportData(null);

    try {
      const url = reportType === 'budget-execution'
        ? `/api/reports/balance?type=budget-execution&fiscalYear=${fiscalYear}&format=json`
        : `/api/reports/balance?type=${reportType}&startDate=${startDate}&endDate=${endDate}&format=json`;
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
      } else if (reportType === 'expense-list') {
        setReportData({ type: 'expense-list', data: json as ExpenseListItem[] });
      } else {
        setReportData({ type: 'budget-execution', data: json as BudgetExecutionData });
      }
    } catch (err) {
      setError((err as Error).message ?? tErrors('fetchFailed'));
    } finally {
      setLoading(false);
    }
  }

  function handleExport(format: 'pdf' | 'csv') {
    const url = reportType === 'budget-execution'
      ? `/api/reports/balance?type=budget-execution&fiscalYear=${fiscalYear}&format=${format}`
      : `/api/reports/balance?type=${reportType}&startDate=${startDate}&endDate=${endDate}&format=${format}`;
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
                <SelectItem value="budget-execution">{tTypes('budgetExecution')}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {reportType === 'budget-execution' ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor="fiscal-year">{tSelector('fiscalYear')}</Label>
              <Input
                id="fiscal-year"
                type="number"
                min={2020}
                max={2099}
                value={fiscalYear}
                onChange={(e) => setFiscalYear(e.target.value)}
                aria-label={tSelector('fiscalYear')}
              />
            </div>
          ) : (
            <>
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
            </>
          )}
        </div>

        {reportType !== 'budget-execution' && (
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
        )}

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

          {reportData.type === 'budget-execution' && (
            <BudgetExecutionPreview data={reportData.data} locale={locale} />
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
  const t = useTranslations('financial.reports.preview.balanceSheet');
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
  const t = useTranslations('financial.reports.preview.paymentList');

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
  const t = useTranslations('financial.reports.preview.expenseList');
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

// ---------------------------------------------------------------------------
// Budget Execution Preview
// ---------------------------------------------------------------------------

function BudgetExecutionPreview({ data, locale }: { data: BudgetExecutionData; locale: string }) {
  const t = useTranslations('financial.reports.preview.budgetExecution');

  const cats = data.execution.categories;
  const inc = data.income;
  const rf = data.reserveFund;

  const netPosition = Number(rf.closingBalance) + Number(inc.totalCollected) - Number(data.execution.totals.totalSpent);

  function progressColor(pct: number): string {
    if (pct >= 90) return 'bg-red-500';
    if (pct >= 75) return 'bg-amber-500';
    return 'bg-green-500';
  }

  if (cats.length === 0) {
    return <p className="text-body-sm text-muted-foreground">{t('noCategories')}</p>;
  }

  // Group categories
  const groups = new Map<string, typeof cats>();
  for (const cat of cats) {
    const key = cat.isSystem ? '__system__' : (cat.group ?? '');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(cat);
  }

  return (
    <div className="space-y-6">
      {/* Category Execution Table */}
      <div>
        <p className="text-body font-semibold mb-3">{t('categoryTitle')}</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm" role="table">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="py-2 pr-3 font-semibold" scope="col">{t('category')}</th>
                <th className="py-2 pr-3 font-semibold text-right" scope="col">{t('planned')}</th>
                <th className="py-2 pr-3 font-semibold text-right" scope="col">{t('actual')}</th>
                <th className="py-2 pr-3 font-semibold text-right" scope="col">{t('variance')}</th>
                <th className="py-2 pr-3 font-semibold text-right" scope="col">{t('percentUsed')}</th>
                <th className="py-2 font-semibold" scope="col">{t('progress')}</th>
              </tr>
            </thead>
            <tbody>
              {Array.from(groups.entries()).map(([groupKey, groupCats]) => (
                <>
                  {groupKey !== '' && groupKey !== '__system__' && (
                    <tr key={`grp-${groupKey}`} className="bg-muted/50">
                      <td colSpan={6} className="py-1.5 px-2 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                        {groupKey}
                      </td>
                    </tr>
                  )}
                  {groupCats.map((cat) => {
                    const variance = Number(cat.plannedAmount) - Number(cat.actualSpent);
                    const showBar = !(cat.isSystem && Number(cat.plannedAmount) === 0);
                    return (
                      <tr key={cat.id} className={cat.isSystem ? 'bg-muted/30' : 'border-b border-border last:border-0'}>
                        <td className={`py-2 pr-3 ${cat.isSystem ? 'text-muted-foreground italic' : ''}`}>
                          {cat.name}
                        </td>
                        <td className="py-2 pr-3 text-right" style={{ fontVariantNumeric: 'tabular-nums' }}>
                          {formatEur(cat.plannedAmount, locale)}
                        </td>
                        <td className="py-2 pr-3 text-right" style={{ fontVariantNumeric: 'tabular-nums' }}>
                          {formatEur(cat.actualSpent, locale)}
                        </td>
                        <td className={`py-2 pr-3 text-right ${variance < 0 ? 'text-destructive' : ''}`} style={{ fontVariantNumeric: 'tabular-nums' }}>
                          {formatEur(String(variance), locale)}
                        </td>
                        <td className="py-2 pr-3 text-right text-muted-foreground">
                          {showBar ? `${cat.percentUsed.toFixed(1)}%` : '—'}
                        </td>
                        <td className="py-2 min-w-24">
                          {showBar && (
                            <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${progressColor(cat.percentUsed)}`}
                                style={{ width: `${Math.min(cat.percentUsed, 100)}%` }}
                                role="progressbar"
                                aria-valuenow={cat.percentUsed}
                                aria-valuemin={0}
                                aria-valuemax={100}
                              />
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </>
              ))}
              {/* Totals row */}
              <tr className="border-t-2 border-foreground font-semibold">
                <td className="py-2 pr-3">{t('total')}</td>
                <td className="py-2 pr-3 text-right">{formatEur(data.execution.totals.totalPlanned, locale)}</td>
                <td className="py-2 pr-3 text-right">{formatEur(data.execution.totals.totalSpent, locale)}</td>
                <td className="py-2 pr-3 text-right">{formatEur(data.execution.totals.totalRemaining, locale)}</td>
                <td className="py-2 pr-3 text-right">{data.execution.totals.overallPercentUsed.toFixed(1)}%</td>
                <td className="py-2"></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Income Summary */}
      <div>
        <p className="text-body font-semibold mb-3">{t('incomeTitle')}</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm" role="table">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="py-2 pr-3 font-semibold" scope="col">{t('source')}</th>
                <th className="py-2 pr-3 font-semibold text-right" scope="col">{t('invoiced')}</th>
                <th className="py-2 pr-3 font-semibold text-right" scope="col">{t('collected')}</th>
                <th className="py-2 font-semibold text-right" scope="col">{t('outstanding')}</th>
              </tr>
            </thead>
            <tbody>
              {[
                { source: t('ordinary'), ...inc.ordinary },
                { source: t('extraordinary'), ...inc.extraordinary },
                { source: t('reserveFund'), invoiced: inc.reserveFund.invoiced, collected: inc.reserveFund.collected, outstanding: inc.reserveFund.outstanding },
                { source: t('penalties'), invoiced: inc.penalties.charged, collected: inc.penalties.collected, outstanding: '0' },
              ].map((row) => (
                <tr key={row.source} className="border-b border-border last:border-0">
                  <td className="py-2 pr-3">{row.source}</td>
                  <td className="py-2 pr-3 text-right" style={{ fontVariantNumeric: 'tabular-nums' }}>{formatEur(row.invoiced, locale)}</td>
                  <td className="py-2 pr-3 text-right" style={{ fontVariantNumeric: 'tabular-nums' }}>{formatEur(row.collected, locale)}</td>
                  <td className="py-2 text-right" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {row.source === t('penalties') ? '—' : formatEur(row.outstanding, locale)}
                  </td>
                </tr>
              ))}
              <tr className="border-t-2 border-foreground font-semibold">
                <td className="py-2 pr-3">{t('totalCollected')}</td>
                <td className="py-2 pr-3"></td>
                <td className="py-2 pr-3 text-right">{formatEur(inc.totalCollected, locale)}</td>
                <td className="py-2"></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Reserve Fund + Net Position */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-lg border border-border p-4">
          <p className="text-body-sm font-semibold mb-3">{t('reserveFundTitle')}</p>
          <div className="space-y-1 text-sm font-mono" style={{ fontVariantNumeric: 'tabular-nums' }}>
            <ReportLineItem label={t('openingBalance')} value={formatEur(rf.openingBalance, locale)} />
            <ReportLineItem label={t('contributions')} value={formatEur(rf.contributionsThisYear, locale)} />
            <div className="border-t border-border pt-1 mt-1">
              <ReportLineItem label={t('closingBalance')} value={formatEur(rf.closingBalance, locale)} bold />
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-border p-4">
          <p className="text-body-sm font-semibold mb-3">{t('summaryTitle')}</p>
          <div className="space-y-1 text-sm font-mono" style={{ fontVariantNumeric: 'tabular-nums' }}>
            <ReportLineItem label={t('totalCollected')} value={formatEur(inc.totalCollected, locale)} />
            <ReportLineItem label={t('totalSpent')} value={formatEur(data.execution.totals.totalSpent, locale)} />
            <div className="border-t-2 border-foreground pt-1 mt-1">
              <ReportLineItem label={t('netPosition')} value={formatEur(String(netPosition), locale)} bold large />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
