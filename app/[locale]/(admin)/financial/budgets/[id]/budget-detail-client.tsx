'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { PageHeader } from '@/components/common/PageHeader';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { deleteBudgetDraftAction, activateBudgetAction } from '../actions';
import { useToast } from '@/components/ui/use-toast';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface BudgetData {
  id: string;
  condominiumId: string;
  fiscalYear: number;
  version: number;
  status: 'DRAFT' | 'ACTIVE' | 'SUPERSEDED';
  ordinaryAnnualAmount: string;
  reserveFundPercentage: string;
  distributionMethod: 'BY_PERMILAGE' | 'EQUAL' | 'CUSTOM';
  installments: number;
  dueDayOfMonth: number;
  effectiveFromMonth: number;
  penaltyEnabled: boolean;
  notes: string | null;
  approvedAt: string | null;
  approvedBy: string | null;
  previousBudgetId: string | null;
  createdAt: string;
}

interface QuotaCharge {
  id: string;
  amount: string;
  paidAmount: string;
  status: 'PENDING' | 'PARTIAL' | 'PAID' | 'OVERDUE';
  unitId: string;
}

interface QuotaData {
  id: string;
  type: 'ORDINARY' | 'RESERVE_FUND' | 'EXTRAORDINARY';
  description: string;
  totalAmount: string;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  status: 'ACTIVE' | 'SUPERSEDED';
  parentQuotaId: string | null;
  charges: QuotaCharge[];
}

interface VersionSummary {
  id: string;
  version: number;
  status: 'DRAFT' | 'ACTIVE' | 'SUPERSEDED';
  fiscalYear: number;
  createdAt: string;
}

interface SuccessorBudget {
  id: string;
  version: number;
  status: 'DRAFT' | 'ACTIVE' | 'SUPERSEDED';
}

interface BudgetDetailClientProps {
  budget: BudgetData;
  quotas: QuotaData[];
  versions: VersionSummary[];
  successorBudget: SuccessorBudget | null;
  locale: string;
  activeUnitCount: number;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatCurrency(amount: string | number): string {
  return Number(amount).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });
}

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('pt-PT');
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function getMonthName(iso: string): string {
  const d = new Date(iso);
  return MONTH_NAMES[d.getUTCMonth()] ?? '';
}

// ---------------------------------------------------------------------------
// Status Badge
// ---------------------------------------------------------------------------

function BudgetStatusBadge({ status }: { status: BudgetData['status'] }) {
  const t = useTranslations('budgets');
  const className = cn(
    'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
    status === 'DRAFT' && 'bg-muted text-muted-foreground',
    status === 'ACTIVE' && 'bg-status-success/15 text-status-success',
    status === 'SUPERSEDED' && 'bg-status-warning/15 text-status-warning',
  );
  return <span className={className}>{t(`status.${status}`)}</span>;
}

// ---------------------------------------------------------------------------
// Metadata Card
// ---------------------------------------------------------------------------

interface MetaRowProps {
  label: string;
  value: React.ReactNode;
}

function MetaRow({ label, value }: MetaRowProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:gap-4 py-2 border-b border-border last:border-0">
      <dt className="text-sm text-muted-foreground sm:w-48 flex-shrink-0">{label}</dt>
      <dd className="text-sm font-medium text-foreground mt-0.5 sm:mt-0">{value}</dd>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Quotas Section
// ---------------------------------------------------------------------------

interface QuotasGroupedByMonth {
  month: string;
  ordinary: QuotaData | null;
  reserveFund: QuotaData | null;
}

function groupQuotasByMonth(quotas: QuotaData[]): QuotasGroupedByMonth[] {
  const monthMap = new Map<string, QuotasGroupedByMonth>();
  for (const quota of quotas) {
    const month = getMonthName(quota.periodStart);
    if (!monthMap.has(month)) {
      monthMap.set(month, { month, ordinary: null, reserveFund: null });
    }
    const group = monthMap.get(month)!;
    if (quota.type === 'ORDINARY') {
      group.ordinary = quota;
    } else if (quota.type === 'RESERVE_FUND') {
      group.reserveFund = quota;
    }
  }
  return Array.from(monthMap.values());
}

function computeCollectionPct(charges: QuotaCharge[]): number {
  if (charges.length === 0) return 0;
  const totalAmount = charges.reduce((sum, c) => sum + Number(c.amount), 0);
  const totalPaid = charges.reduce((sum, c) => sum + Number(c.paidAmount), 0);
  if (totalAmount === 0) return 0;
  return Math.round((totalPaid / totalAmount) * 100);
}

function computeAvgAmountPerUnit(charges: QuotaCharge[]): number {
  if (charges.length === 0) return 0;
  const total = charges.reduce((sum, c) => sum + Number(c.amount), 0);
  return total / charges.length;
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------

export function BudgetDetailClient({
  budget,
  quotas,
  versions,
  successorBudget,
  locale,
  activeUnitCount,
}: BudgetDetailClientProps) {
  const t = useTranslations('budgets');
  const tDetail = useTranslations('budgets.detail');
  const { toast } = useToast();

  const router = useRouter();

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [activateOpen, setActivateOpen] = useState(false);
  const [activateLoading, setActivateLoading] = useState(false);

  // ---------------------------------------------------------------------------
  // Handlers
  // ---------------------------------------------------------------------------

  const handleDelete = async () => {
    setDeleteLoading(true);
    try {
      const result = await deleteBudgetDraftAction(budget.id);
      if (result.success) {
        router.push(`/${locale}/financial/budgets`);
      }
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleActivate = async () => {
    setActivateLoading(true);
    try {
      const result = await activateBudgetAction(budget.id);
      if (result.success) {
        toast({
          title: tDetail('activateDialog.successTitle'),
          description: tDetail('activateDialog.successDescription', {
            quotas: result.data.quotasCreated,
            charges: result.data.chargesCreated,
          }),
        });
        setActivateOpen(false);
        router.push(`/${locale}/financial/budgets/${budget.id}`);
      } else {
        toast({
          variant: 'destructive',
          title: 'Error',
          description: result.error,
        });
      }
    } finally {
      setActivateLoading(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Derived display values
  // ---------------------------------------------------------------------------

  const distributionMethodLabel =
    t(`distributionMethods.${budget.distributionMethod}`);

  // ---------------------------------------------------------------------------
  // Header actions by status
  // ---------------------------------------------------------------------------

  const headerActions = (
    <div className="flex items-center gap-2 flex-wrap">
      {budget.status === 'DRAFT' && (
        <>
          <Button variant="outline" size="sm" asChild>
            <Link href={`/${locale}/financial/budgets/${budget.id}/edit`}>
              {t('actions.editDraft')}
            </Link>
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="text-status-danger border-status-danger/40 hover:bg-status-danger/10"
            onClick={() => setDeleteOpen(true)}
          >
            {t('actions.deleteDraft')}
          </Button>
          <Button size="sm" onClick={() => setActivateOpen(true)}>
            {t('actions.approveActivate')}
          </Button>
        </>
      )}
      {budget.status === 'ACTIVE' && (
        <Button size="sm" disabled aria-disabled="true">
          {t('actions.reviseBudget')}
        </Button>
      )}
      {budget.status === 'SUPERSEDED' && (
        <Badge variant="outline" className="text-status-warning border-status-warning/40">
          {t('status.SUPERSEDED')}
        </Badge>
      )}
    </div>
  );

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className="flex flex-col h-full">
      {/* Page Header */}
      <PageHeader
        title={tDetail('header.fiscalYear', { year: budget.fiscalYear })}
        description={`${tDetail('header.version', { version: budget.version })} · ${budget.fiscalYear}`}
        actions={headerActions}
      />

      <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">

        {/* Status Badge + Header row */}
        <div className="flex items-center gap-3">
          <span className="text-lg font-semibold">
            {tDetail('header.version', { version: budget.version })}
          </span>
          <BudgetStatusBadge status={budget.status} />
        </div>

        {/* Superseded notice */}
        {budget.status === 'SUPERSEDED' && (
          <div className="rounded-md border border-status-warning/30 bg-status-warning/5 px-4 py-3 flex items-center justify-between gap-4">
            <p className="text-sm text-status-warning">{tDetail('superseded.notice')}</p>
            {successorBudget && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/${locale}/financial/budgets/${successorBudget.id}`}>
                  {tDetail('superseded.viewSuccessor')}
                </Link>
              </Button>
            )}
          </div>
        )}

        {/* Metadata Card */}
        <Card>
          <CardHeader>
            <CardTitle>{tDetail('metadata.title')}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y divide-border">
              <MetaRow
                label={tDetail('metadata.annualAmount')}
                value={formatCurrency(budget.ordinaryAnnualAmount)}
              />
              <MetaRow
                label={tDetail('metadata.distributionMethod')}
                value={distributionMethodLabel}
              />
              <MetaRow
                label={tDetail('metadata.installments')}
                value={budget.installments}
              />
              <MetaRow
                label={tDetail('metadata.dueDayOfMonth')}
                value={budget.dueDayOfMonth}
              />
              <MetaRow
                label={tDetail('metadata.effectiveFromMonth')}
                value={MONTH_NAMES[(budget.effectiveFromMonth - 1)] ?? budget.effectiveFromMonth}
              />
              <MetaRow
                label={tDetail('metadata.penaltyEnabled')}
                value={budget.penaltyEnabled ? t('penaltyEnabled.yes') : t('penaltyEnabled.no')}
              />
              <MetaRow
                label={tDetail('metadata.reserveFundPercentage')}
                value={`${Number(budget.reserveFundPercentage).toFixed(2)}%`}
              />
              {budget.approvedAt && (
                <MetaRow
                  label={tDetail('metadata.approvedAt')}
                  value={formatDate(budget.approvedAt)}
                />
              )}
              {budget.approvedBy && (
                <MetaRow
                  label={tDetail('metadata.approvedBy')}
                  value={budget.approvedBy}
                />
              )}
              <MetaRow
                label={tDetail('metadata.notes')}
                value={budget.notes ?? tDetail('metadata.notSet')}
              />
            </dl>
          </CardContent>
        </Card>

        {/* Quotas Section */}
        <Card>
          <CardHeader>
            <CardTitle>{tDetail('quotas.title')}</CardTitle>
          </CardHeader>
          <CardContent>
            {budget.status === 'DRAFT' ? (
              <div className="rounded-md border border-border bg-muted/40 px-4 py-3">
                <p className="text-sm text-muted-foreground">{tDetail('quotas.draftBanner')}</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{tDetail('quotas.month')}</TableHead>
                      <TableHead>{tDetail('quotas.type')}</TableHead>
                      <TableHead className="text-right">{tDetail('quotas.amountPerUnit')}</TableHead>
                      <TableHead className="text-center">{tDetail('quotas.charges')}</TableHead>
                      <TableHead className="text-right">{tDetail('quotas.collectionPct')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {quotas.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="text-center py-8 text-muted-foreground text-sm">
                          —
                        </TableCell>
                      </TableRow>
                    ) : (
                      groupQuotasByMonth(quotas).flatMap((group) => {
                        const rows: React.ReactNode[] = [];
                        if (group.ordinary) {
                          const q = group.ordinary;
                          rows.push(
                            <TableRow key={q.id}>
                              <TableCell className="font-medium">{group.month}</TableCell>
                              <TableCell>{tDetail('quotas.types.ORDINARY')}</TableCell>
                              <TableCell className="text-right font-mono tabular-nums">
                                {formatCurrency(computeAvgAmountPerUnit(q.charges))}
                              </TableCell>
                              <TableCell className="text-center">{q.charges.length}</TableCell>
                              <TableCell className="text-right">
                                {computeCollectionPct(q.charges)}%
                              </TableCell>
                            </TableRow>,
                          );
                        }
                        if (group.reserveFund) {
                          const q = group.reserveFund;
                          rows.push(
                            <TableRow key={q.id} className="bg-muted/30">
                              <TableCell className="text-muted-foreground">{group.month}</TableCell>
                              <TableCell className="text-muted-foreground">
                                {tDetail('quotas.types.RESERVE_FUND')}
                              </TableCell>
                              <TableCell className="text-right font-mono tabular-nums text-muted-foreground">
                                {formatCurrency(computeAvgAmountPerUnit(q.charges))}
                              </TableCell>
                              <TableCell className="text-center text-muted-foreground">
                                {q.charges.length}
                              </TableCell>
                              <TableCell className="text-right text-muted-foreground">
                                {computeCollectionPct(q.charges)}%
                              </TableCell>
                            </TableRow>,
                          );
                        }
                        return rows;
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Version History Strip */}
        <Card>
          <CardHeader>
            <CardTitle>{tDetail('versionHistory.title')}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex gap-2 flex-wrap">
              {versions.map((v) => {
                const isCurrent = v.id === budget.id;
                return (
                  <Link
                    key={v.id}
                    href={`/${locale}/financial/budgets/${v.id}`}
                    className={cn(
                      'inline-flex flex-col items-center rounded-lg border px-4 py-2 text-sm transition-colors',
                      isCurrent
                        ? 'border-primary bg-primary/5 font-semibold text-primary'
                        : 'border-border text-muted-foreground hover:border-primary/50 hover:text-foreground',
                    )}
                    aria-current={isCurrent ? 'page' : undefined}
                  >
                    <span>{tDetail('versionHistory.version', { version: v.version })}</span>
                    <span className="text-xs mt-0.5">
                      <BudgetStatusBadge status={v.status} />
                    </span>
                    {isCurrent && (
                      <span className="text-xs text-muted-foreground mt-0.5">
                        ({tDetail('versionHistory.current')})
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Delete Confirm Dialog */}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={tDetail('deleteDialog.title')}
        description={tDetail('deleteDialog.description')}
        confirmLabel={t('actions.deleteDraft')}
        onConfirm={handleDelete}
        isLoading={deleteLoading}
      />

      {/* Activate Confirm Dialog */}
      <ConfirmDialog
        open={activateOpen}
        onOpenChange={setActivateOpen}
        title={tDetail('activateDialog.title')}
        description={tDetail('activateDialog.description', {
          n: budget.installments,
          m: budget.installments * 2 * activeUnitCount,
        })}
        confirmLabel={t('actions.approveActivate')}
        onConfirm={handleActivate}
        isLoading={activateLoading}
      />
    </div>
  );
}
