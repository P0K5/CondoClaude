'use client';

import { useState, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { DistributionMethod } from '@prisma/client';
import { PageHeader } from '@/components/common/PageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';
import {
  createBudgetDraftAction,
  updateBudgetDraftAction,
  calculateBudgetDistributionAction,
} from '../actions';
import {
  createBudgetCategoryAction,
  getPreviousBudgetsWithCategoriesAction,
  getPreviousBudgetCategoriesForWizardAction,
} from '../category-actions';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface WizardFormData {
  fiscalYear: string;
  ordinaryAnnualAmount: string;
  distributionMethod: DistributionMethod | '';
  installments: string;
  dueDayOfMonth: string;
  penaltyEnabled: boolean;
  reserveFundPercentage: string;
  notes: string;
}

interface DistributionRow {
  unitId: string;
  identifier: string;
  annualShare: string;
  monthlyShare: string;
  rfMonthly: string;
}

interface StepErrors {
  [key: string]: string;
}

interface CategoryDraftItem {
  draftId: string; // local-only, not a DB id
  name: string;
  group: string;
  plannedAmount: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DISTRIBUTION_METHODS: DistributionMethod[] = ['BY_PERMILAGE', 'EQUAL', 'CUSTOM'];

const CREATE_STEPS = ['details', 'preview', 'categories', 'review'] as const;
const EDIT_STEPS = ['details', 'preview', 'review'] as const;

const INSTALLMENT_OPTIONS = [1, 2, 3, 4, 6, 12];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatCurrency(amount: number): string {
  return Number(amount).toLocaleString('pt-PT', {
    style: 'currency',
    currency: 'EUR',
  });
}

// ---------------------------------------------------------------------------
// Step Indicator
// ---------------------------------------------------------------------------

function StepIndicator({
  currentStep,
  totalSteps,
  t,
}: {
  currentStep: number;
  totalSteps: number;
  t: ReturnType<typeof useTranslations>;
}) {
  const allLabels = [
    t('steps.details'),
    t('steps.preview'),
    t('steps.categories'),
    t('steps.review'),
  ];
  const stepLabels: string[] = totalSteps === 4 ? allLabels : [allLabels[0]!, allLabels[1]!, allLabels[3]!];

  return (
    <div className="flex items-center justify-center py-6">
      {stepLabels.map((label, index) => {
        const stepNumber = index + 1;
        const isActive = index === currentStep;
        const isCompleted = index < currentStep;

        return (
          <div key={index} className="flex items-center">
            {/* Circle */}
            <div className="flex flex-col items-center">
              <div
                className={cn(
                  'flex items-center justify-center w-10 h-10 rounded-full text-sm font-semibold transition-colors',
                  isActive && 'bg-primary text-primary-foreground',
                  isCompleted && 'bg-status-success text-white',
                  !isActive && !isCompleted && 'bg-muted text-muted-foreground',
                )}
                aria-label={t('stepIndicator', {
                  current: stepNumber,
                  total: stepLabels.length,
                  label,
                })}
                aria-current={isActive ? ('step' as const) : undefined}
              >
                {isCompleted ? (
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 16 16"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <path
                      d="M3 8L6.5 11.5L13 4.5"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                ) : (
                  stepNumber
                )}
              </div>
              <span
                className={cn(
                  'text-xs mt-1.5 font-medium',
                  isActive && 'text-primary',
                  isCompleted && 'text-status-success',
                  !isActive && !isCompleted && 'text-muted-foreground',
                )}
              >
                {label}
              </span>
            </div>

            {/* Connector line */}
            {index < stepLabels.length - 1 && (
              <div
                className={cn(
                  'w-16 sm:w-24 h-0.5 mx-2 mb-5',
                  index < currentStep ? 'bg-status-success' : 'bg-muted',
                )}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step 1: Budget Details
// ---------------------------------------------------------------------------

function StepBudgetDetails({
  formData,
  errors,
  onChange,
  t,
}: {
  formData: WizardFormData;
  errors: StepErrors;
  onChange: (field: keyof WizardFormData, value: string | boolean) => void;
  t: ReturnType<typeof useTranslations>;
}) {
  return (
    <Card>
      <CardContent className="p-6 space-y-6">
        {/* Distribution Method — card-style radios */}
        <div>
          <label className="block text-sm font-medium text-foreground mb-3">
            {t('distributionMethod')} *
          </label>
          <div
            className="grid grid-cols-1 sm:grid-cols-3 gap-3"
            role="radiogroup"
            aria-label={t('distributionMethod')}
          >
            {DISTRIBUTION_METHODS.map((method) => (
              <button
                key={method}
                type="button"
                role="radio"
                aria-checked={formData.distributionMethod === method}
                className={cn(
                  'flex flex-col items-start p-4 rounded-lg border-2 transition-colors text-left cursor-pointer',
                  formData.distributionMethod === method
                    ? 'border-primary bg-primary/5'
                    : 'border-border hover:border-primary/50',
                )}
                onClick={() => onChange('distributionMethod', method)}
              >
                <span className="text-sm font-semibold text-foreground">
                  {t(`methods.${method}`)}
                </span>
                <span className="text-xs text-muted-foreground mt-1">
                  {t(`methods.${method}_description`)}
                </span>
              </button>
            ))}
          </div>
          {errors.distributionMethod && (
            <p className="text-sm text-status-danger mt-1">
              {errors.distributionMethod}
            </p>
          )}
        </div>

        {/* Fiscal Year + Annual Amount */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="fiscalYear"
              className="block text-sm font-medium text-foreground mb-1.5"
            >
              {t('fiscalYear')} *
            </label>
            <Input
              id="fiscalYear"
              type="number"
              min="2000"
              max="2100"
              value={formData.fiscalYear}
              onChange={(e) => onChange('fiscalYear', e.target.value)}
              placeholder="2027"
            />
            {errors.fiscalYear && (
              <p className="text-sm text-status-danger mt-1">{errors.fiscalYear}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="ordinaryAnnualAmount"
              className="block text-sm font-medium text-foreground mb-1.5"
            >
              {t('ordinaryAnnualAmount')} *
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
                &euro;
              </span>
              <Input
                id="ordinaryAnnualAmount"
                type="number"
                step="0.01"
                min="0.01"
                className="pl-8"
                value={formData.ordinaryAnnualAmount}
                onChange={(e) => onChange('ordinaryAnnualAmount', e.target.value)}
                placeholder="12000.00"
              />
            </div>
            {errors.ordinaryAnnualAmount && (
              <p className="text-sm text-status-danger mt-1">
                {errors.ordinaryAnnualAmount}
              </p>
            )}
          </div>
        </div>

        {/* Installments + Due Day */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="installments"
              className="block text-sm font-medium text-foreground mb-1.5"
            >
              {t('installments')}
            </label>
            <select
              id="installments"
              value={formData.installments}
              onChange={(e) => onChange('installments', e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {INSTALLMENT_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            {errors.installments && (
              <p className="text-sm text-status-danger mt-1">{errors.installments}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="dueDayOfMonth"
              className="block text-sm font-medium text-foreground mb-1.5"
            >
              {t('dueDayOfMonth')} *
            </label>
            <Input
              id="dueDayOfMonth"
              type="number"
              min="1"
              max="31"
              value={formData.dueDayOfMonth}
              onChange={(e) => onChange('dueDayOfMonth', e.target.value)}
              placeholder="10"
            />
            {errors.dueDayOfMonth && (
              <p className="text-sm text-status-danger mt-1">
                {errors.dueDayOfMonth}
              </p>
            )}
          </div>
        </div>

        {/* Reserve Fund % */}
        <div>
          <label
            htmlFor="reserveFundPercentage"
            className="block text-sm font-medium text-foreground mb-1.5"
          >
            {t('reserveFundPercentage')}
          </label>
          <div className="relative w-full sm:w-48">
            <Input
              id="reserveFundPercentage"
              type="number"
              step="0.1"
              min="0"
              max="100"
              value={formData.reserveFundPercentage}
              onChange={(e) => onChange('reserveFundPercentage', e.target.value)}
              placeholder="10"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
              %
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            {t('reserveFundHelp')}
          </p>
          {errors.reserveFundPercentage && (
            <p className="text-sm text-status-danger mt-1">
              {errors.reserveFundPercentage}
            </p>
          )}
        </div>

        {/* Penalty toggle */}
        <div className="flex items-start gap-3">
          <input
            id="penaltyEnabled"
            type="checkbox"
            checked={formData.penaltyEnabled}
            onChange={(e) => onChange('penaltyEnabled', e.target.checked)}
            className="mt-1 h-4 w-4 rounded border-input text-primary focus:ring-primary"
          />
          <div>
            <label
              htmlFor="penaltyEnabled"
              className="text-sm font-medium text-foreground cursor-pointer"
            >
              {t('penaltyEnabled')}
            </label>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t('penaltyEnabledHelp')}
            </p>
          </div>
        </div>

        {/* Notes */}
        <div>
          <label
            htmlFor="notes"
            className="block text-sm font-medium text-foreground mb-1.5"
          >
            {t('notes')}
          </label>
          <textarea
            id="notes"
            rows={3}
            value={formData.notes}
            onChange={(e) => onChange('notes', e.target.value)}
            placeholder={t('notesPlaceholder')}
            className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 resize-none"
          />
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Step 2: Distribution Preview
// ---------------------------------------------------------------------------

function StepDistributionPreview({
  distribution,
  inactiveCount,
  isLoading,
  error,
  t,
}: {
  distribution: DistributionRow[];
  inactiveCount: number;
  isLoading: boolean;
  error: string | null;
  t: ReturnType<typeof useTranslations>;
}) {
  const totalAnnual = distribution.reduce(
    (sum, row) => sum + parseFloat(row.annualShare),
    0,
  );
  const totalMonthly = distribution.reduce(
    (sum, row) => sum + parseFloat(row.monthlyShare),
    0,
  );
  const totalRf = distribution.reduce(
    (sum, row) => sum + parseFloat(row.rfMonthly),
    0,
  );

  if (isLoading) {
    return (
      <Card>
        <CardContent className="p-6 flex items-center justify-center py-16">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card>
        <CardContent className="p-6">
          <p className="text-sm text-status-danger">{error}</p>
        </CardContent>
      </Card>
    );
  }

  if (distribution.length === 0) {
    return (
      <Card>
        <CardContent className="p-6">
          <div className="flex flex-col items-center justify-center py-12 text-center gap-3">
            <span className="text-4xl text-muted-foreground">&#8203;</span>
            <p className="text-muted-foreground font-medium">
              {t('preview.noActiveUnits')}
            </p>
            <p className="text-sm text-muted-foreground">
              {t('preview.noActiveUnitsHelp')}
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="p-6 space-y-4">
        <p className="text-sm text-muted-foreground">{t('preview.description')}</p>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('preview.unit')}</TableHead>
              <TableHead className="text-right">{t('preview.annualShare')}</TableHead>
              <TableHead className="text-right">{t('preview.monthlyShare')}</TableHead>
              <TableHead className="text-right">{t('preview.rfMonthly')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {distribution.map((row) => (
              <TableRow key={row.unitId}>
                <TableCell className="font-medium">{row.identifier}</TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {formatCurrency(parseFloat(row.annualShare))}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {formatCurrency(parseFloat(row.monthlyShare))}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {formatCurrency(parseFloat(row.rfMonthly))}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell className="font-semibold">{t('preview.total')}</TableCell>
              <TableCell className="text-right font-semibold font-mono tabular-nums">
                {formatCurrency(totalAnnual)}
              </TableCell>
              <TableCell className="text-right font-semibold font-mono tabular-nums">
                {formatCurrency(totalMonthly)}
              </TableCell>
              <TableCell className="text-right font-semibold font-mono tabular-nums">
                {formatCurrency(totalRf)}
              </TableCell>
            </TableRow>
          </TableFooter>
        </Table>

        {inactiveCount > 0 && (
          <p className="text-xs text-muted-foreground">
            {t('preview.inactiveNote', { count: inactiveCount })}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Step 3: Planned Expenses (categories)
// ---------------------------------------------------------------------------

let _draftIdCounter = 0;
function newDraftId() { return `draft-${++_draftIdCounter}`; }

function StepPlannedExpenses({
  categories,
  budgetTotal,
  condominiumId,
  fiscalYear,
  onCategoriesChange,
  t,
  tCat,
}: {
  categories: CategoryDraftItem[];
  budgetTotal: number;
  condominiumId: string;
  fiscalYear: number;
  onCategoriesChange: (cats: CategoryDraftItem[]) => void;
  t: ReturnType<typeof useTranslations>;
  tCat: ReturnType<typeof useTranslations>;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editGroup, setEditGroup] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [previousBudgets, setPreviousBudgets] = useState<Array<{ id: string; fiscalYear: number }> | null>(null);
  const [isFetchingPrevious, setIsFetchingPrevious] = useState(false);
  const [isCopying, setIsCopying] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const hasFetchedRef = useRef(false);

  // Fetch previous budgets with categories once on mount
  const fetchPreviousBudgets = useCallback(async () => {
    if (hasFetchedRef.current) return;
    hasFetchedRef.current = true;
    setIsFetchingPrevious(true);
    try {
      const result = await getPreviousBudgetsWithCategoriesAction(condominiumId, fiscalYear);
      if (result.success) setPreviousBudgets(result.data.budgets);
    } finally {
      setIsFetchingPrevious(false);
    }
  }, [condominiumId, fiscalYear]);

  // Trigger fetch on first render
  useState(() => { fetchPreviousBudgets(); });

  const categoryTotal = categories.reduce((sum, c) => sum + (parseFloat(c.plannedAmount) || 0), 0);
  const diff = budgetTotal - categoryTotal;
  const overBudget = categoryTotal > budgetTotal + 0.005;

  // Unique groups already defined
  const existingGroups = Array.from(new Set(categories.map((c) => c.group).filter(Boolean)));

  function startAdd() {
    const id = newDraftId();
    onCategoriesChange([...categories, { draftId: id, name: '', group: '', plannedAmount: '' }]);
    setEditingId(id);
    setEditName('');
    setEditGroup('');
    setEditAmount('');
    setEditError(null);
  }

  function startEdit(c: CategoryDraftItem) {
    setEditingId(c.draftId);
    setEditName(c.name);
    setEditGroup(c.group);
    setEditAmount(c.plannedAmount);
    setEditError(null);
  }

  function saveEdit() {
    if (!editName.trim()) {
      setEditError(tCat('validation.nameRequired'));
      return;
    }
    if (editName.trim().length > 80) {
      setEditError(tCat('validation.nameTooLong'));
      return;
    }
    const duplicate = categories.some(
      (c) => c.draftId !== editingId && c.name.trim().toLowerCase() === editName.trim().toLowerCase(),
    );
    if (duplicate) {
      setEditError(tCat('validation.nameDuplicate'));
      return;
    }
    onCategoriesChange(
      categories.map((c) =>
        c.draftId === editingId
          ? { ...c, name: editName.trim(), group: editGroup.trim(), plannedAmount: editAmount }
          : c,
      ),
    );
    setEditingId(null);
    setEditError(null);
  }

  function cancelEdit() {
    // Remove row if it was a new empty row
    const target = categories.find((c) => c.draftId === editingId);
    if (target && !target.name) {
      onCategoriesChange(categories.filter((c) => c.draftId !== editingId));
    }
    setEditingId(null);
    setEditError(null);
  }

  function removeCategory(draftId: string) {
    onCategoriesChange(categories.filter((c) => c.draftId !== draftId));
  }

  async function handleCopyFrom(sourceBudgetId: string, year: number) {
    setIsCopying(true);
    setCopyError(null);
    try {
      const result = await getPreviousBudgetCategoriesForWizardAction(sourceBudgetId);
      if (result.success) {
        const copied = result.data.categories.map((c) => ({
          draftId: newDraftId(),
          name: c.name,
          group: c.group ?? '',
          plannedAmount: c.plannedAmount,
        }));
        onCategoriesChange(copied);
      } else {
        setCopyError(tCat('errors.copyFailed'));
      }
    } catch {
      setCopyError(tCat('errors.copyFailed'));
    } finally {
      setIsCopying(false);
    }
  }

  return (
    <Card>
      <CardContent className="p-6 space-y-4">
        <div>
          <p className="text-sm font-medium text-foreground">{tCat('stepDescription')}</p>
          <p className="text-xs text-muted-foreground mt-1">{tCat('skipGuidance')}</p>
        </div>

        {/* Banner */}
        {categories.length === 0 ? (
          <div className="rounded-md bg-muted px-4 py-2 text-sm text-muted-foreground">
            {tCat('banner.noCategories')}
          </div>
        ) : overBudget ? (
          <div className="rounded-md bg-status-danger/10 border border-status-danger/30 px-4 py-2 text-sm text-status-danger">
            {tCat('banner.overBudget', { excess: formatCurrency(Math.abs(diff)) })}
          </div>
        ) : Math.abs(diff) < 0.005 ? (
          <div className="rounded-md bg-status-success/10 border border-status-success/30 px-4 py-2 text-sm text-status-success">
            {tCat('banner.fullyAllocated')}
          </div>
        ) : (
          <div className="rounded-md bg-amber-50 border border-amber-200 px-4 py-2 text-sm text-amber-700">
            {tCat('banner.mismatchWarning', {
              categoryTotal: formatCurrency(categoryTotal),
              budgetTotal: formatCurrency(budgetTotal),
            })}
          </div>
        )}

        {/* Toolbar */}
        <div className="flex items-center gap-2 flex-wrap">
          <Button type="button" size="sm" onClick={startAdd}>
            {tCat('addCategory')}
          </Button>
          {!isFetchingPrevious && previousBudgets && previousBudgets.length > 0 && (
            previousBudgets.map((b) => (
              <Button
                key={b.id}
                type="button"
                size="sm"
                variant="outline"
                disabled={isCopying}
                onClick={() => handleCopyFrom(b.id, b.fiscalYear)}
              >
                {tCat('copyFrom', { year: b.fiscalYear })}
              </Button>
            ))
          )}
        </div>

        {copyError && (
          <p className="text-sm text-status-danger">{copyError}</p>
        )}

        {/* Category table */}
        {categories.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{tCat('tableHeaders.name')}</TableHead>
                <TableHead>{tCat('tableHeaders.group')}</TableHead>
                <TableHead className="text-right">{tCat('tableHeaders.plannedAmount')}</TableHead>
                <TableHead className="w-24" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {categories.map((cat) =>
                editingId === cat.draftId ? (
                  <TableRow key={cat.draftId}>
                    <TableCell>
                      <Input
                        autoFocus
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        placeholder={tCat('inlineEdit.namePlaceholder')}
                        className="h-8 text-sm"
                      />
                      {editError && (
                        <p className="text-xs text-status-danger mt-1">{editError}</p>
                      )}
                    </TableCell>
                    <TableCell>
                      {existingGroups.length > 0 ? (
                        <select
                          value={editGroup}
                          onChange={(e) => setEditGroup(e.target.value)}
                          className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-sm"
                        >
                          <option value="">{tCat('inlineEdit.groupPlaceholder')}</option>
                          {existingGroups.map((g) => (
                            <option key={g} value={g}>{g}</option>
                          ))}
                          <option value={editGroup && !existingGroups.includes(editGroup) ? editGroup : '__new__'}>
                            {tCat('inlineEdit.newGroup')}
                          </option>
                        </select>
                      ) : (
                        <Input
                          value={editGroup}
                          onChange={(e) => setEditGroup(e.target.value)}
                          placeholder={tCat('inlineEdit.groupPlaceholder')}
                          className="h-8 text-sm"
                        />
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="relative">
                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">€</span>
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          value={editAmount}
                          onChange={(e) => setEditAmount(e.target.value)}
                          placeholder={tCat('inlineEdit.amountPlaceholder')}
                          className="h-8 text-sm pl-5 text-right"
                        />
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        <Button type="button" size="sm" variant="ghost" onClick={saveEdit} className="h-7 px-2 text-xs">
                          {tCat('inlineEdit.save')}
                        </Button>
                        <Button type="button" size="sm" variant="ghost" onClick={cancelEdit} className="h-7 px-2 text-xs text-muted-foreground">
                          {tCat('inlineEdit.cancel')}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  <TableRow key={cat.draftId} className="cursor-pointer hover:bg-muted/50" onClick={() => startEdit(cat)}>
                    <TableCell className="font-medium text-sm">{cat.name || '—'}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{cat.group || '—'}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums text-sm">
                      {cat.plannedAmount ? formatCurrency(parseFloat(cat.plannedAmount)) : '—'}
                    </TableCell>
                    <TableCell>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs text-status-danger hover:text-status-danger"
                        onClick={(e) => { e.stopPropagation(); removeCategory(cat.draftId); }}
                      >
                        {t('actions.delete') ?? '×'}
                      </Button>
                    </TableCell>
                  </TableRow>
                ),
              )}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={2} className="font-semibold">
                  {tCat('totals.categoryTotal')}
                </TableCell>
                <TableCell className="text-right font-semibold font-mono tabular-nums">
                  {formatCurrency(categoryTotal)}
                </TableCell>
                <TableCell />
              </TableRow>
            </TableFooter>
          </Table>
        )}

        <div className="text-xs text-muted-foreground">
          {tCat('skipGuidanceDetail')}
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Step 4: Review & Save as Draft
// ---------------------------------------------------------------------------

function StepReview({
  formData,
  distribution,
  isSubmitting,
  submitError,
  onSubmit,
  t,
}: {
  formData: WizardFormData;
  distribution: DistributionRow[];
  isSubmitting: boolean;
  submitError: string | null;
  onSubmit: () => void;
  t: ReturnType<typeof useTranslations>;
}) {
  const methodLabels: Record<string, string> = {
    BY_PERMILAGE: t('methods.BY_PERMILAGE'),
    EQUAL: t('methods.EQUAL'),
    CUSTOM: t('methods.CUSTOM'),
  };

  const annualAmount = parseFloat(formData.ordinaryAnnualAmount) || 0;

  return (
    <Card>
      <CardContent className="p-6 space-y-6">
        <h2 className="text-lg font-semibold text-foreground">{t('review.title')}</h2>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
          <div>
            <dt className="text-sm text-muted-foreground">{t('review.fiscalYear')}</dt>
            <dd className="text-sm font-medium text-foreground mt-0.5">
              {formData.fiscalYear}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{t('review.annualAmount')}</dt>
            <dd className="text-sm font-medium text-foreground mt-0.5">
              {formatCurrency(annualAmount)}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{t('review.distributionMethod')}</dt>
            <dd className="text-sm font-medium text-foreground mt-0.5">
              {formData.distributionMethod
                ? methodLabels[formData.distributionMethod]
                : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{t('review.installments')}</dt>
            <dd className="text-sm font-medium text-foreground mt-0.5">
              {formData.installments}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{t('review.dueDayOfMonth')}</dt>
            <dd className="text-sm font-medium text-foreground mt-0.5">
              {t('review.dueDayValue', { day: formData.dueDayOfMonth })}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{t('review.reserveFundPercentage')}</dt>
            <dd className="text-sm font-medium text-foreground mt-0.5">
              {formData.reserveFundPercentage}%
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{t('review.penaltyEnabled')}</dt>
            <dd className="text-sm font-medium text-foreground mt-0.5">
              {formData.penaltyEnabled ? t('review.yes') : t('review.no')}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{t('review.units')}</dt>
            <dd className="text-sm font-medium text-foreground mt-0.5">
              {t('review.unitCount', { count: distribution.length })}
            </dd>
          </div>
          {formData.notes && (
            <div className="sm:col-span-2">
              <dt className="text-sm text-muted-foreground">{t('review.notes')}</dt>
              <dd className="text-sm font-medium text-foreground mt-0.5 whitespace-pre-wrap">
                {formData.notes}
              </dd>
            </div>
          )}
        </dl>

        {submitError && (
          <p className="text-sm text-status-danger">{submitError}</p>
        )}

        {/* Submit */}
        <div className="flex justify-end">
          <Button onClick={onSubmit} disabled={isSubmitting} size="lg">
            {isSubmitting ? t('review.saving') : t('review.saveAsDraft')}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Main Wizard Component
// ---------------------------------------------------------------------------

// Shape of an existing budget passed in for edit-draft mode
export interface ExistingBudget {
  id: string;
  fiscalYear: number;
  ordinaryAnnualAmount: string; // serialised Decimal
  distributionMethod: DistributionMethod;
  installments: number;
  dueDayOfMonth: number;
  penaltyEnabled: boolean;
  reserveFundPercentage: string; // serialised Decimal
  notes: string | null;
}

interface BudgetWizardClientProps {
  condominiumId: string;
  locale: string;
  defaultReserveFundPercentage: number;
  /** When provided, the wizard runs in edit-draft mode */
  existingBudget?: ExistingBudget;
}

export function BudgetWizardClient({
  condominiumId,
  locale,
  defaultReserveFundPercentage,
  existingBudget,
}: BudgetWizardClientProps) {
  const t = useTranslations('budgets.wizard');
  const tCat = useTranslations('budgets.categories');
  const router = useRouter();

  const currentYear = new Date().getFullYear();
  const isEditMode = existingBudget !== undefined;
  const STEPS = isEditMode ? EDIT_STEPS : CREATE_STEPS;

  const [currentStep, setCurrentStep] = useState(0);
  const [categoryDrafts, setCategoryDrafts] = useState<CategoryDraftItem[]>([]);
  const [formData, setFormData] = useState<WizardFormData>(() => {
    if (existingBudget) {
      return {
        fiscalYear: String(existingBudget.fiscalYear),
        ordinaryAnnualAmount: existingBudget.ordinaryAnnualAmount,
        distributionMethod: existingBudget.distributionMethod,
        installments: String(existingBudget.installments),
        dueDayOfMonth: String(existingBudget.dueDayOfMonth),
        penaltyEnabled: existingBudget.penaltyEnabled,
        reserveFundPercentage: existingBudget.reserveFundPercentage,
        notes: existingBudget.notes ?? '',
      };
    }
    return {
      fiscalYear: String(currentYear + 1),
      ordinaryAnnualAmount: '',
      distributionMethod: '',
      installments: '12',
      dueDayOfMonth: '10',
      penaltyEnabled: false,
      reserveFundPercentage: String(defaultReserveFundPercentage),
      notes: '',
    };
  });
  const [errors, setErrors] = useState<StepErrors>({});
  const [distribution, setDistribution] = useState<DistributionRow[]>([]);
  const [inactiveCount, setInactiveCount] = useState(0);
  const [isLoadingDistribution, setIsLoadingDistribution] = useState(false);
  const [distributionError, setDistributionError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // ---------------------------------------------------------------------------
  // Form field handler
  // ---------------------------------------------------------------------------

  const handleChange = useCallback(
    (field: keyof WizardFormData, value: string | boolean) => {
      setFormData((prev) => ({ ...prev, [field]: value }));
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    },
    [],
  );

  // ---------------------------------------------------------------------------
  // Step 1 validation
  // ---------------------------------------------------------------------------

  const validateStep1 = useCallback((): boolean => {
    const newErrors: StepErrors = {};

    const year = parseInt(formData.fiscalYear, 10);
    if (!formData.fiscalYear || isNaN(year) || year < 2000 || year > 2100) {
      newErrors.fiscalYear = t('validation.fiscalYearInvalid');
    }

    if (!formData.ordinaryAnnualAmount) {
      newErrors.ordinaryAnnualAmount = t('validation.amountRequired');
    } else if (parseFloat(formData.ordinaryAnnualAmount) <= 0) {
      newErrors.ordinaryAnnualAmount = t('validation.amountPositive');
    }

    if (!formData.distributionMethod) {
      newErrors.distributionMethod = t('validation.distributionMethodRequired');
    }

    const day = parseInt(formData.dueDayOfMonth, 10);
    if (!formData.dueDayOfMonth || isNaN(day) || day < 1 || day > 31) {
      newErrors.dueDayOfMonth = t('validation.dueDayInvalid');
    }

    const rfPct = parseFloat(formData.reserveFundPercentage);
    if (formData.reserveFundPercentage !== '' && (isNaN(rfPct) || rfPct < 0 || rfPct > 100)) {
      newErrors.reserveFundPercentage = t('validation.reserveFundPctInvalid');
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [formData, t]);

  // ---------------------------------------------------------------------------
  // Fetch distribution preview
  // ---------------------------------------------------------------------------

  const fetchDistribution = useCallback(async () => {
    const amount = parseFloat(formData.ordinaryAnnualAmount);
    const installments = parseInt(formData.installments, 10);
    const rfPct = parseFloat(formData.reserveFundPercentage) || 0;

    if (!amount || amount <= 0 || !formData.distributionMethod) return;

    setIsLoadingDistribution(true);
    setDistributionError(null);

    try {
      const result = await calculateBudgetDistributionAction(
        condominiumId,
        amount,
        installments,
        rfPct,
        formData.distributionMethod as DistributionMethod,
      );

      if (result.success) {
        setDistribution(result.data.distribution);
        setInactiveCount(result.data.inactiveCount);
      } else {
        setDistributionError(result.error);
        setDistribution([]);
      }
    } catch {
      setDistributionError(t('errors.fetchDistribution'));
      setDistribution([]);
    } finally {
      setIsLoadingDistribution(false);
    }
  }, [condominiumId, formData.ordinaryAnnualAmount, formData.installments, formData.reserveFundPercentage, formData.distributionMethod, t]);

  // ---------------------------------------------------------------------------
  // Step navigation
  // ---------------------------------------------------------------------------

  const handleNext = useCallback(async () => {
    if (currentStep === 0) {
      if (!validateStep1()) return;
      // Fetch distribution when moving to preview step
      setCurrentStep(1);
      setIsLoadingDistribution(true);
      setDistributionError(null);
      setDistribution([]);
      const amount = parseFloat(formData.ordinaryAnnualAmount);
      const installments = parseInt(formData.installments, 10);
      const rfPct = parseFloat(formData.reserveFundPercentage) || 0;

      try {
        const result = await calculateBudgetDistributionAction(
          condominiumId,
          amount,
          installments,
          rfPct,
          formData.distributionMethod as DistributionMethod,
        );

        if (result.success) {
          setDistribution(result.data.distribution);
          setInactiveCount(result.data.inactiveCount);
        } else {
          setDistributionError(result.error);
        }
      } catch {
        setDistributionError(t('errors.fetchDistribution'));
      } finally {
        setIsLoadingDistribution(false);
      }
    } else {
      setCurrentStep((prev) => Math.min(prev + 1, STEPS.length - 1));
    }
  }, [currentStep, validateStep1, formData, condominiumId, t, STEPS.length]);

  const handleBack = useCallback(() => {
    setCurrentStep((prev) => Math.max(prev - 1, 0));
    setSubmitError(null);
  }, []);

  // ---------------------------------------------------------------------------
  // Submit
  // ---------------------------------------------------------------------------

  const handleSubmit = useCallback(async () => {
    setIsSubmitting(true);
    setSubmitError(null);

    const sharedPayload = {
      ordinaryAnnualAmount: parseFloat(formData.ordinaryAnnualAmount),
      distributionMethod: formData.distributionMethod as DistributionMethod,
      installments: parseInt(formData.installments, 10),
      dueDayOfMonth: parseInt(formData.dueDayOfMonth, 10),
      penaltyEnabled: formData.penaltyEnabled,
      reserveFundPercentage:
        formData.reserveFundPercentage !== ''
          ? parseFloat(formData.reserveFundPercentage)
          : null,
      notes: formData.notes.trim() || null,
    };

    try {
      if (isEditMode && existingBudget) {
        const result = await updateBudgetDraftAction(existingBudget.id, sharedPayload);
        if (result.success) {
          router.push(`/${locale}/financial/budgets/${existingBudget.id}`);
        } else {
          setSubmitError(result.error);
        }
      } else {
        const result = await createBudgetDraftAction({
          fiscalYear: parseInt(formData.fiscalYear, 10),
          ...sharedPayload,
        });
        if (result.success) {
          const budgetId = result.data.budgetId;
          // Save planned expense categories (best-effort; budget is saved regardless)
          const validCategories = categoryDrafts.filter((c) => c.name.trim());
          for (let i = 0; i < validCategories.length; i++) {
            const c = validCategories[i]!;
            await createBudgetCategoryAction({
              budgetId,
              name: c.name.trim(),
              group: c.group.trim() || undefined,
              plannedAmount: parseFloat(c.plannedAmount) || 0,
              sortOrder: i,
            });
          }
          router.push(`/${locale}/financial/budgets/${budgetId}`);
        } else {
          setSubmitError(result.error);
        }
      }
    } catch {
      setSubmitError(t('errors.saveDraft'));
    } finally {
      setIsSubmitting(false);
    }
  }, [formData, isEditMode, existingBudget, router, locale, t]);

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className="flex flex-col h-full">
      <PageHeader title={isEditMode ? t('editTitle') : t('title')} />

      <StepIndicator currentStep={currentStep} totalSteps={STEPS.length} t={t} />

      {/* Step Content */}
      <div className="flex-1">
        {currentStep === 0 && (
          <StepBudgetDetails
            formData={formData}
            errors={errors}
            onChange={handleChange}
            t={t}
          />
        )}

        {currentStep === 1 && (
          <StepDistributionPreview
            distribution={distribution}
            inactiveCount={inactiveCount}
            isLoading={isLoadingDistribution}
            error={distributionError}
            t={t}
          />
        )}

        {currentStep === 2 && !isEditMode && (
          <StepPlannedExpenses
            categories={categoryDrafts}
            budgetTotal={parseFloat(formData.ordinaryAnnualAmount) || 0}
            condominiumId={condominiumId}
            fiscalYear={parseInt(formData.fiscalYear, 10) || new Date().getFullYear() + 1}
            onCategoriesChange={setCategoryDrafts}
            t={t}
            tCat={tCat}
          />
        )}

        {currentStep === STEPS.length - 1 && (
          <StepReview
            formData={formData}
            distribution={distribution}
            isSubmitting={isSubmitting}
            submitError={submitError}
            onSubmit={handleSubmit}
            t={t}
          />
        )}
      </div>

      {/* Navigation Buttons */}
      <div className="flex justify-between py-6 border-t border-border mt-6">
        <div>
          {currentStep === 0 ? (
            <Button
              variant="outline"
              onClick={() => router.push(`/${locale}/financial/budgets`)}
            >
              {t('cancel')}
            </Button>
          ) : (
            <Button variant="outline" onClick={handleBack} disabled={isSubmitting}>
              {t('back')}
            </Button>
          )}
        </div>
        <div>
          {currentStep < STEPS.length - 1 && (
            <Button onClick={handleNext} disabled={isLoadingDistribution}>
              {t('next')}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
