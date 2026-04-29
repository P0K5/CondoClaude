'use client';

import { useState } from 'react';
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
// Helpers
// ---------------------------------------------------------------------------

function formatEur(value: string): string {
  return new Intl.NumberFormat('pt-PT', {
    style: 'currency',
    currency: 'EUR',
  }).format(Number(value));
}

function formatAdjustmentDisplay(value: string): string {
  const num = Number(value);
  const abs = new Intl.NumberFormat('pt-PT', {
    style: 'currency',
    currency: 'EUR',
  }).format(Math.abs(num));
  if (num < 0) return `−${abs}`; // U+2212 minus sign
  return `+${abs}`;
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('pt-PT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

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

export function ReportsClient({ locale: _locale }: ReportsClientProps) {
  const [reportType, setReportType] = useState<ReportType>('balance-sheet');
  const [startDate, setStartDate] = useState<string>(thisYearRange().start);
  const [endDate, setEndDate] = useState<string>(thisYearRange().end);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reportData, setReportData] = useState<ReportData | null>(null);

  // ── Quick period buttons ───────────────────────────────────────────────

  function applyRange(range: { start: string; end: string }) {
    setStartDate(range.start);
    setEndDate(range.end);
  }

  // ── Generate report ────────────────────────────────────────────────────

  async function handleGenerate() {
    if (!startDate || !endDate) {
      setError('Please select a start and end date.');
      return;
    }
    if (startDate >= endDate) {
      setError('Start date must be before end date.');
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
      setError((err as Error).message ?? 'Failed to generate report.');
    } finally {
      setLoading(false);
    }
  }

  // ── Export helpers ─────────────────────────────────────────────────────

  function handleExport(format: 'pdf' | 'csv') {
    const url = `/api/reports/balance?type=${reportType}&startDate=${startDate}&endDate=${endDate}&format=${format}`;
    // Trigger download by navigating — browser will handle attachment header
    window.open(url, '_blank');
  }

  // ── Render ─────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col gap-6 p-6">

      {/* ── Report Selector ─────────────────────────────────────────────── */}
      <div className="rounded-lg border border-border bg-card p-6 shadow-sm">
        <h2 className="text-heading-3 text-foreground mb-4">Report Selector</h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
          {/* Report type */}
          <div className="flex flex-col gap-1">
            <Label htmlFor="report-type">Report Type</Label>
            <Select
              value={reportType}
              onValueChange={(val) => setReportType(val as ReportType)}
            >
              <SelectTrigger id="report-type" aria-label="Select report type">
                <SelectValue placeholder="Select report type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="balance-sheet">Balance Sheet</SelectItem>
                <SelectItem value="payment-list">Payment List</SelectItem>
                <SelectItem value="expense-list">Expense List</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Start date */}
          <div className="flex flex-col gap-1">
            <Label htmlFor="start-date">Start Date</Label>
            <Input
              id="start-date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              aria-label="Report start date"
            />
          </div>

          {/* End date */}
          <div className="flex flex-col gap-1">
            <Label htmlFor="end-date">End Date</Label>
            <Input
              id="end-date"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              aria-label="Report end date"
            />
          </div>
        </div>

        {/* Quick period buttons */}
        <div className="flex flex-wrap gap-2 mb-4">
          <span className="text-body-sm text-muted-foreground self-center">Quick:</span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => applyRange(thisMonthRange())}
            type="button"
          >
            This Month
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => applyRange(thisQuarterRange())}
            type="button"
          >
            This Quarter
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => applyRange(thisYearRange())}
            type="button"
          >
            This Year
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => applyRange(lastYearRange())}
            type="button"
          >
            Last Year
          </Button>
        </div>

        <Button onClick={handleGenerate} disabled={loading}>
          {loading ? 'Generating…' : 'Generate Report'}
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
          <h2 className="text-heading-3 text-foreground mb-4">Report Preview</h2>

          {reportData.type === 'balance-sheet' && (
            <BalanceSheetPreview data={reportData.data} />
          )}

          {reportData.type === 'payment-list' && (
            <PaymentListPreview data={reportData.data} />
          )}

          {reportData.type === 'expense-list' && (
            <ExpenseListPreview data={reportData.data} />
          )}

          {/* Export buttons */}
          <div className="flex gap-3 mt-6 pt-4 border-t border-border">
            <Button
              variant="outline"
              onClick={() => handleExport('pdf')}
              aria-label="Export as PDF file"
            >
              Export PDF
            </Button>
            <Button
              variant="outline"
              onClick={() => handleExport('csv')}
              aria-label="Export as CSV file"
            >
              Export CSV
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

function BalanceSheetPreview({ data }: { data: BalanceSheetData }) {
  const periodLabel = `${formatDate(data.startDate)} – ${formatDate(data.endDate)}`;

  return (
    <div className="font-mono text-sm" style={{ fontVariantNumeric: 'tabular-nums' }}>
      <p className="text-body font-semibold mb-4">
        Balance Sheet &mdash; {periodLabel}
      </p>

      {/* Revenue section */}
      <div className="mb-4">
        <p className="text-body-sm font-bold uppercase tracking-wide text-muted-foreground mb-2">
          Revenue
        </p>
        <ReportLineItem
          label="Ordinary Fees Collected"
          value={formatEur(data.revenue.ordinaryFees)}
        />
        <ReportLineItem
          label="Extraordinary Fees Collected"
          value={formatEur(data.revenue.extraordinaryFees)}
        />
        <ReportLineItem
          label="Reserve Fund Contributions"
          value={formatEur(data.revenue.reserveFundContributions)}
        />
        <ReportLineItem
          label="Penalty Income"
          value={formatEur(data.revenue.penaltyIncome)}
        />
        <ReportLineItem
          label="Adjustments"
          value={formatAdjustmentDisplay(data.revenue.adjustments)}
        />
        <div className="border-t border-border mt-1 pt-1">
          <ReportLineItem
            label="Total Revenue"
            value={formatEur(data.revenue.total)}
            bold
          />
        </div>
      </div>

      {/* Expenses section */}
      <div className="mb-4">
        <p className="text-body-sm font-bold uppercase tracking-wide text-muted-foreground mb-2">
          Expenses
        </p>
        {data.expenses.length === 0 && (
          <p className="text-body-sm text-muted-foreground pl-4">No expenses in this period.</p>
        )}
        {data.expenses.map((e, i) => (
          <ReportLineItem key={i} label={e.category} value={formatEur(e.amount)} />
        ))}
        <div className="border-t border-border mt-1 pt-1">
          <ReportLineItem
            label="Total Expenses"
            value={formatEur(data.totalExpenses)}
            bold
          />
        </div>
      </div>

      {/* Net balance + reserve fund */}
      <div className="border-t-2 border-foreground mt-2 pt-3">
        <ReportLineItem
          label="NET BALANCE"
          value={formatEur(data.netBalance)}
          bold
          large
        />
        <ReportLineItem
          label="Reserve Fund Balance"
          value={formatEur(data.reserveFundBalance)}
        />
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

function PaymentListPreview({ data }: { data: PaymentListItem[] }) {
  if (data.length === 0) {
    return (
      <p className="text-body-sm text-muted-foreground">
        No payments found in this period.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" role="table">
        <thead>
          <tr className="border-b border-border text-left text-muted-foreground">
            <th className="py-2 pr-3 font-semibold" scope="col">Date</th>
            <th className="py-2 pr-3 font-semibold" scope="col">Receipt #</th>
            <th className="py-2 pr-3 font-semibold" scope="col">Unit</th>
            <th className="py-2 pr-3 font-semibold" scope="col">Owner</th>
            <th className="py-2 pr-3 font-semibold text-right" scope="col">Amount</th>
            <th className="py-2 pr-3 font-semibold" scope="col">Method</th>
            <th className="py-2 pr-3 font-semibold" scope="col">Reference</th>
            <th className="py-2 font-semibold" scope="col">Charge Kind</th>
          </tr>
        </thead>
        <tbody>
          {data.map((p) => (
            <tr key={p.id} className="border-b border-border last:border-0">
              <td className="py-2 pr-3">{formatDate(p.paymentDate)}</td>
              <td className="py-2 pr-3 font-mono text-xs">{p.receiptNumber}</td>
              <td className="py-2 pr-3">{p.unitIdentifier}</td>
              <td className="py-2 pr-3">{p.ownerName}</td>
              <td
                className="py-2 pr-3 text-right"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {formatEur(p.amount)}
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

function ExpenseListPreview({ data }: { data: ExpenseListItem[] }) {
  if (data.length === 0) {
    return (
      <p className="text-body-sm text-muted-foreground">
        No expenses found in this period.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" role="table">
        <thead>
          <tr className="border-b border-border text-left text-muted-foreground">
            <th className="py-2 pr-3 font-semibold" scope="col">Date</th>
            <th className="py-2 pr-3 font-semibold" scope="col">Category</th>
            <th className="py-2 pr-3 font-semibold" scope="col">Supplier</th>
            <th className="py-2 pr-3 font-semibold" scope="col">Description</th>
            <th className="py-2 font-semibold text-right" scope="col">Amount</th>
          </tr>
        </thead>
        <tbody>
          {data.map((e) => (
            <tr key={e.id} className="border-b border-border last:border-0">
              <td className="py-2 pr-3">{formatDate(e.date)}</td>
              <td className="py-2 pr-3">{e.category}</td>
              <td className="py-2 pr-3 text-muted-foreground">{e.supplier ?? '—'}</td>
              <td className="py-2 pr-3">{e.description}</td>
              <td
                className="py-2 text-right"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {formatEur(e.amount)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
