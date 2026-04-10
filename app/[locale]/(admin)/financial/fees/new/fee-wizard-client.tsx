'use client';

import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { QuotaType, DistributionMethod } from '@prisma/client';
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
import { calculateDistributionAction, createQuotaAction } from '../actions';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface WizardFormData {
  type: QuotaType | '';
  description: string;
  totalAmount: string;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  isRecurring: boolean;
  distributionMethod: DistributionMethod | '';
}

interface DistributionRow {
  unitId: string;
  identifier: string;
  ownerName: string;
  permilage: string;
  amount: string;
  roundingAdjustment: string;
}

interface StepErrors {
  [key: string]: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const FEE_TYPES: QuotaType[] = ['ORDINARY', 'EXTRAORDINARY', 'RESERVE_FUND'];
const DISTRIBUTION_METHODS: DistributionMethod[] = ['BY_PERMILAGE', 'EQUAL', 'CUSTOM'];

const STEPS = ['details', 'distribution', 'review'] as const;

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
  t,
}: {
  currentStep: number;
  t: ReturnType<typeof useTranslations>;
}) {
  const stepLabels = [
    t('steps.details'),
    t('steps.distribution'),
    t('steps.review'),
  ];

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
                  total: 3,
                  label,
                })}
                aria-current={isActive ? 'step' : undefined}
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
// Step 1: Fee Details
// ---------------------------------------------------------------------------

function StepFeeDetails({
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
        {/* Fee Type Radio Cards */}
        <div>
          <label className="block text-sm font-medium text-foreground mb-3">
            {t('feeType')} *
          </label>
          <div
            className="grid grid-cols-1 sm:grid-cols-3 gap-3"
            role="radiogroup"
            aria-label={t('feeType')}
          >
            {FEE_TYPES.map((type) => (
              <button
                key={type}
                type="button"
                role="radio"
                aria-checked={formData.type === type}
                className={cn(
                  'flex flex-col items-start p-4 rounded-lg border-2 transition-colors text-left cursor-pointer',
                  formData.type === type
                    ? 'border-primary bg-primary/5'
                    : 'border-border hover:border-primary/50',
                )}
                onClick={() => onChange('type', type)}
              >
                <span className="text-sm font-semibold text-foreground">
                  {t(`types.${type}`)}
                </span>
                <span className="text-xs text-muted-foreground mt-1">
                  {t(`types.${type}_description`)}
                </span>
              </button>
            ))}
          </div>
          {errors.type && (
            <p className="text-sm text-status-danger mt-1">{errors.type}</p>
          )}
        </div>

        {/* Description */}
        <div>
          <label
            htmlFor="description"
            className="block text-sm font-medium text-foreground mb-1.5"
          >
            {t('description')} *
          </label>
          <Input
            id="description"
            value={formData.description}
            onChange={(e) => onChange('description', e.target.value)}
            placeholder={t('descriptionPlaceholder')}
          />
          {errors.description && (
            <p className="text-sm text-status-danger mt-1">
              {errors.description}
            </p>
          )}
        </div>

        {/* Total Amount */}
        <div>
          <label
            htmlFor="totalAmount"
            className="block text-sm font-medium text-foreground mb-1.5"
          >
            {t('totalAmount')} *
          </label>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
              &euro;
            </span>
            <Input
              id="totalAmount"
              type="number"
              step="0.01"
              min="0.01"
              className="pl-8"
              value={formData.totalAmount}
              onChange={(e) => onChange('totalAmount', e.target.value)}
              placeholder={t('totalAmountPlaceholder')}
            />
          </div>
          {errors.totalAmount && (
            <p className="text-sm text-status-danger mt-1">
              {errors.totalAmount}
            </p>
          )}
        </div>

        {/* Period and Due Date */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="periodStart"
              className="block text-sm font-medium text-foreground mb-1.5"
            >
              {t('periodStart')} *
            </label>
            <Input
              id="periodStart"
              type="date"
              value={formData.periodStart}
              onChange={(e) => onChange('periodStart', e.target.value)}
            />
            {errors.periodStart && (
              <p className="text-sm text-status-danger mt-1">
                {errors.periodStart}
              </p>
            )}
          </div>
          <div>
            <label
              htmlFor="periodEnd"
              className="block text-sm font-medium text-foreground mb-1.5"
            >
              {t('periodEnd')} *
            </label>
            <Input
              id="periodEnd"
              type="date"
              value={formData.periodEnd}
              onChange={(e) => onChange('periodEnd', e.target.value)}
            />
            {errors.periodEnd && (
              <p className="text-sm text-status-danger mt-1">
                {errors.periodEnd}
              </p>
            )}
          </div>
          <div>
            <label
              htmlFor="dueDate"
              className="block text-sm font-medium text-foreground mb-1.5"
            >
              {t('dueDate')} *
            </label>
            <Input
              id="dueDate"
              type="date"
              value={formData.dueDate}
              onChange={(e) => onChange('dueDate', e.target.value)}
            />
            {errors.dueDate && (
              <p className="text-sm text-status-danger mt-1">
                {errors.dueDate}
              </p>
            )}
          </div>
        </div>

        {/* Recurring toggle */}
        <div className="flex items-start gap-3">
          <input
            id="recurring"
            type="checkbox"
            checked={formData.isRecurring}
            onChange={(e) => onChange('isRecurring', e.target.checked)}
            className="mt-1 h-4 w-4 rounded border-input text-primary focus:ring-primary"
          />
          <div>
            <label
              htmlFor="recurring"
              className="text-sm font-medium text-foreground cursor-pointer"
            >
              {t('recurring')}
            </label>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t('recurringHelp')}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Step 2: Distribution
// ---------------------------------------------------------------------------

function StepDistribution({
  formData,
  errors,
  distribution,
  customAmounts,
  inactiveCount,
  isLoading,
  onMethodChange,
  onCustomAmountChange,
  t,
}: {
  formData: WizardFormData;
  errors: StepErrors;
  distribution: DistributionRow[];
  customAmounts: Record<string, string>;
  inactiveCount: number;
  isLoading: boolean;
  onMethodChange: (method: DistributionMethod) => void;
  onCustomAmountChange: (unitId: string, amount: string) => void;
  t: ReturnType<typeof useTranslations>;
}) {
  const isCustom = formData.distributionMethod === 'CUSTOM';
  const totalAmount = parseFloat(formData.totalAmount) || 0;

  // Calculate running total for custom
  const runningTotal = isCustom
    ? distribution.reduce((sum, row) => {
        const customVal = parseFloat(customAmounts[row.unitId] ?? row.amount);
        return sum + (isNaN(customVal) ? 0 : customVal);
      }, 0)
    : distribution.reduce((sum, row) => sum + parseFloat(row.amount), 0);

  const totalMatches = Math.abs(runningTotal - totalAmount) < 0.01;
  const hasRounding = distribution.some(
    (row) => parseFloat(row.roundingAdjustment) !== 0,
  );

  return (
    <Card>
      <CardContent className="p-6 space-y-6">
        {/* Distribution Method Cards */}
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
                onClick={() => onMethodChange(method)}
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

        {/* Preview Table */}
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
          </div>
        ) : distribution.length > 0 ? (
          <div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('preview.unit')}</TableHead>
                  <TableHead>{t('preview.owner')}</TableHead>
                  <TableHead className="text-right">
                    {t('preview.permilage')}
                  </TableHead>
                  <TableHead className="text-right">
                    {t('preview.amount')}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {distribution.map((row) => (
                  <TableRow key={row.unitId}>
                    <TableCell className="font-medium">
                      {row.identifier}
                    </TableCell>
                    <TableCell>{row.ownerName}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {row.permilage}
                    </TableCell>
                    <TableCell className="text-right">
                      {isCustom ? (
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          className="w-28 text-right ml-auto"
                          value={customAmounts[row.unitId] ?? row.amount}
                          onChange={(e) =>
                            onCustomAmountChange(row.unitId, e.target.value)
                          }
                          aria-label={t('preview.amountFor', {
                            unit: row.identifier,
                          })}
                        />
                      ) : (
                        <span className="font-mono tabular-nums">
                          {formatCurrency(parseFloat(row.amount))}
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={3} className="font-semibold text-right">
                    {t('preview.total')}
                  </TableCell>
                  <TableCell className="text-right font-semibold font-mono tabular-nums">
                    {isCustom
                      ? formatCurrency(runningTotal)
                      : formatCurrency(
                          distribution.reduce(
                            (sum, row) => sum + parseFloat(row.amount),
                            0,
                          ),
                        )}
                    {totalMatches ? (
                      <span className="ml-2 text-status-success">&#10003;</span>
                    ) : null}
                  </TableCell>
                </TableRow>
              </TableFooter>
            </Table>

            {/* Warnings and notes */}
            {!totalMatches && isCustom && (
              <p className="text-sm text-status-warning mt-3 flex items-center gap-2">
                <span>&#9888;</span>
                {t('totalMismatchWarning', {
                  actual: formatCurrency(runningTotal),
                  expected: formatCurrency(totalAmount),
                })}
              </p>
            )}

            {hasRounding && !isCustom && (
              <p className="text-xs text-muted-foreground mt-3">
                {t('roundingNote', {
                  method:
                    formData.distributionMethod === 'BY_PERMILAGE'
                      ? t('methods.BY_PERMILAGE')
                      : t('methods.EQUAL'),
                })}
              </p>
            )}

            {isCustom && (
              <p className="text-xs text-muted-foreground mt-3">
                {t('customNote')}
              </p>
            )}

            {inactiveCount > 0 && (
              <p className="text-xs text-muted-foreground mt-2">
                {t('inactiveNote', { count: inactiveCount })}
              </p>
            )}
          </div>
        ) : null}

        {errors.distribution && (
          <p className="text-sm text-status-danger">{errors.distribution}</p>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Step 3: Review & Confirm
// ---------------------------------------------------------------------------

function StepReview({
  formData,
  distribution,
  customAmounts,
  isSubmitting,
  onSubmit,
  t,
  tFeeTypes,
}: {
  formData: WizardFormData;
  distribution: DistributionRow[];
  customAmounts: Record<string, string>;
  isSubmitting: boolean;
  onSubmit: () => void;
  t: ReturnType<typeof useTranslations>;
  tFeeTypes: ReturnType<typeof useTranslations>;
}) {
  const totalAmount = parseFloat(formData.totalAmount) || 0;

  const methodLabels: Record<string, string> = {
    BY_PERMILAGE: t('methods.BY_PERMILAGE'),
    EQUAL: t('methods.EQUAL'),
    CUSTOM: t('methods.CUSTOM'),
  };

  return (
    <Card>
      <CardContent className="p-6 space-y-6">
        <h2 className="text-lg font-semibold text-foreground">
          {t('review.title')}
        </h2>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
          <div>
            <dt className="text-sm text-muted-foreground">
              {t('review.type')}
            </dt>
            <dd className="text-sm font-medium text-foreground mt-0.5">
              {formData.type ? tFeeTypes(formData.type) : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">
              {t('review.description')}
            </dt>
            <dd className="text-sm font-medium text-foreground mt-0.5">
              {formData.description}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">
              {t('review.total')}
            </dt>
            <dd className="text-sm font-medium text-foreground mt-0.5">
              {formatCurrency(totalAmount)}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">
              {t('review.distribution')}
            </dt>
            <dd className="text-sm font-medium text-foreground mt-0.5">
              {formData.distributionMethod
                ? methodLabels[formData.distributionMethod]
                : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">
              {t('review.period')}
            </dt>
            <dd className="text-sm font-medium text-foreground mt-0.5">
              {formData.periodStart} &ndash; {formData.periodEnd}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">
              {t('review.dueDate')}
            </dt>
            <dd className="text-sm font-medium text-foreground mt-0.5">
              {formData.dueDate}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">
              {t('review.recurring')}
            </dt>
            <dd className="text-sm font-medium text-foreground mt-0.5">
              {formData.isRecurring
                ? t('review.recurringYes')
                : t('review.recurringNo')}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{t('review.unitsLabel')}</dt>
            <dd className="text-sm font-medium text-foreground mt-0.5">
              {t('review.units', { count: distribution.length })}
            </dd>
          </div>
        </dl>

        {/* Warning */}
        <div className="flex items-start gap-3 p-4 rounded-lg bg-status-warning/10 border border-status-warning/30">
          <span className="text-status-warning text-lg">&#9888;</span>
          <p className="text-sm text-foreground">
            {t('review.warning', { count: distribution.length })}
          </p>
        </div>

        {/* Submit */}
        <div className="flex justify-end">
          <Button
            onClick={onSubmit}
            disabled={isSubmitting}
            size="lg"
          >
            {isSubmitting ? t('review.creating') : t('review.createFee')}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Main Wizard Component
// ---------------------------------------------------------------------------

interface FeeWizardClientProps {
  condominiumId: string;
  locale: string;
}

export function FeeWizardClient({
  condominiumId,
  locale,
}: FeeWizardClientProps) {
  const t = useTranslations('fees.wizard');
  const tFeeTypes = useTranslations('fees.types');
  const router = useRouter();

  const [currentStep, setCurrentStep] = useState(0);
  const [formData, setFormData] = useState<WizardFormData>({
    type: '',
    description: '',
    totalAmount: '',
    periodStart: '',
    periodEnd: '',
    dueDate: '',
    isRecurring: false,
    distributionMethod: '',
  });
  const [errors, setErrors] = useState<StepErrors>({});
  const [distribution, setDistribution] = useState<DistributionRow[]>([]);
  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>(
    {},
  );
  const [inactiveCount, setInactiveCount] = useState(0);
  const [isLoadingDistribution, setIsLoadingDistribution] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // ---------------------------------------------------------------------------
  // Form field handler
  // ---------------------------------------------------------------------------

  const handleChange = useCallback(
    (field: keyof WizardFormData, value: string | boolean) => {
      setFormData((prev) => ({ ...prev, [field]: value }));
      // Clear field error on change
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

    if (!formData.type) {
      newErrors.type = t('validation.typeRequired');
    }
    if (!formData.description.trim()) {
      newErrors.description = t('validation.descriptionRequired');
    }
    if (!formData.totalAmount) {
      newErrors.totalAmount = t('validation.amountRequired');
    } else if (parseFloat(formData.totalAmount) <= 0) {
      newErrors.totalAmount = t('validation.amountPositive');
    }
    if (!formData.periodStart) {
      newErrors.periodStart = t('validation.periodStartRequired');
    }
    if (!formData.periodEnd) {
      newErrors.periodEnd = t('validation.periodEndRequired');
    }
    if (!formData.dueDate) {
      newErrors.dueDate = t('validation.dueDateRequired');
    }
    if (
      formData.periodStart &&
      formData.periodEnd &&
      formData.periodStart >= formData.periodEnd
    ) {
      newErrors.periodEnd = t('validation.periodEndAfterStart');
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [formData, t]);

  // ---------------------------------------------------------------------------
  // Fetch distribution
  // ---------------------------------------------------------------------------

  const fetchDistribution = useCallback(
    async (method: DistributionMethod) => {
      const totalAmount = parseFloat(formData.totalAmount);
      if (!totalAmount || totalAmount <= 0) return;

      setIsLoadingDistribution(true);
      setErrors((prev) => {
        const next = { ...prev };
        delete next.distribution;
        return next;
      });

      try {
        const result = await calculateDistributionAction(
          condominiumId,
          totalAmount,
          method,
        );

        if (result.success) {
          setDistribution(result.data.distribution);
          setInactiveCount(result.data.inactiveCount);
          // Initialize custom amounts from calculated values
          if (method === 'CUSTOM') {
            const initial: Record<string, string> = {};
            result.data.distribution.forEach((row) => {
              initial[row.unitId] = row.amount;
            });
            setCustomAmounts(initial);
          }
        } else {
          setErrors((prev) => ({
            ...prev,
            distribution: result.error,
          }));
        }
      } catch {
        setErrors((prev) => ({
          ...prev,
          distribution: t('errors.fetchDistribution'),
        }));
      } finally {
        setIsLoadingDistribution(false);
      }
    },
    [condominiumId, formData.totalAmount, t],
  );

  // ---------------------------------------------------------------------------
  // Distribution method change
  // ---------------------------------------------------------------------------

  const handleMethodChange = useCallback(
    (method: DistributionMethod) => {
      setFormData((prev) => ({ ...prev, distributionMethod: method }));
      setErrors((prev) => {
        const next = { ...prev };
        delete next.distributionMethod;
        return next;
      });
      fetchDistribution(method);
    },
    [fetchDistribution],
  );

  // ---------------------------------------------------------------------------
  // Custom amount change
  // ---------------------------------------------------------------------------

  const handleCustomAmountChange = useCallback(
    (unitId: string, amount: string) => {
      setCustomAmounts((prev) => ({ ...prev, [unitId]: amount }));
    },
    [],
  );

  // ---------------------------------------------------------------------------
  // Step 2 validation
  // ---------------------------------------------------------------------------

  const validateStep2 = useCallback((): boolean => {
    const newErrors: StepErrors = {};

    if (!formData.distributionMethod) {
      newErrors.distributionMethod = t(
        'validation.distributionMethodRequired',
      );
    }

    if (distribution.length === 0 && formData.distributionMethod) {
      newErrors.distribution = t('errors.fetchDistribution');
    }

    // For custom method, validate total matches
    if (formData.distributionMethod === 'CUSTOM') {
      const totalAmount = parseFloat(formData.totalAmount) || 0;
      const customTotal = distribution.reduce((sum, row) => {
        const val = parseFloat(customAmounts[row.unitId] ?? row.amount);
        return sum + (isNaN(val) ? 0 : val);
      }, 0);

      if (Math.abs(customTotal - totalAmount) >= 0.01) {
        newErrors.distribution = t('totalMismatchWarning', {
          actual: formatCurrency(customTotal),
          expected: formatCurrency(totalAmount),
        });
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [formData, distribution, customAmounts, t]);

  // ---------------------------------------------------------------------------
  // Step navigation
  // ---------------------------------------------------------------------------

  const handleNext = useCallback(() => {
    if (currentStep === 0) {
      if (!validateStep1()) return;
    } else if (currentStep === 1) {
      if (!validateStep2()) return;
    }
    setCurrentStep((prev) => Math.min(prev + 1, STEPS.length - 1));
  }, [currentStep, validateStep1, validateStep2]);

  const handleBack = useCallback(() => {
    setCurrentStep((prev) => Math.max(prev - 1, 0));
  }, []);

  // ---------------------------------------------------------------------------
  // Submit
  // ---------------------------------------------------------------------------

  const handleSubmit = useCallback(async () => {
    setIsSubmitting(true);

    try {
      const totalAmount = parseFloat(formData.totalAmount);

      // Build custom distribution entries if using CUSTOM method
      let customDistribution: Array<{ unitId: string; amount: number }> | undefined;
      if (formData.distributionMethod === 'CUSTOM') {
        customDistribution = distribution.map((row) => ({
          unitId: row.unitId,
          amount: parseFloat(customAmounts[row.unitId] ?? row.amount),
        }));
      }

      const result = await createQuotaAction({
        condominiumId,
        type: formData.type as QuotaType,
        description: formData.description.trim(),
        totalAmount,
        distributionMethod: formData.distributionMethod as DistributionMethod,
        periodStart: new Date(formData.periodStart),
        periodEnd: new Date(formData.periodEnd),
        dueDate: new Date(formData.dueDate),
        isRecurring: formData.isRecurring,
        customDistribution,
      });

      if (result.success) {
        router.push(`/${locale}/financial/fees/${result.data.quotaId}`);
      } else {
        setErrors({ submit: result.error });
      }
    } catch {
      setErrors({ submit: t('errors.createFee') });
    } finally {
      setIsSubmitting(false);
    }
  }, [formData, distribution, customAmounts, condominiumId, router, t]);

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className="flex flex-col h-full">
      <PageHeader title={t('title')} />

      <StepIndicator currentStep={currentStep} t={t} />

      {/* Step Content */}
      <div className="flex-1">
        {currentStep === 0 && (
          <StepFeeDetails
            formData={formData}
            errors={errors}
            onChange={handleChange}
            t={t}
          />
        )}

        {currentStep === 1 && (
          <StepDistribution
            formData={formData}
            errors={errors}
            distribution={distribution}
            customAmounts={customAmounts}
            inactiveCount={inactiveCount}
            isLoading={isLoadingDistribution}
            onMethodChange={handleMethodChange}
            onCustomAmountChange={handleCustomAmountChange}
            t={t}
          />
        )}

        {currentStep === 2 && (
          <StepReview
            formData={formData}
            distribution={distribution}
            customAmounts={customAmounts}
            isSubmitting={isSubmitting}
            onSubmit={handleSubmit}
            t={t}
            tFeeTypes={tFeeTypes}
          />
        )}
      </div>

      {/* Submit error */}
      {errors.submit && (
        <p className="text-sm text-status-danger mt-2 text-center">
          {errors.submit}
        </p>
      )}

      {/* Navigation Buttons */}
      <div className="flex justify-between py-6 border-t border-border mt-6">
        <div>
          {currentStep === 0 ? (
            <Button
              variant="outline"
              onClick={() => router.push(`/${locale}/financial/fees`)}
            >
              {t('cancel')}
            </Button>
          ) : (
            <Button variant="outline" onClick={handleBack}>
              {t('back')}
            </Button>
          )}
        </div>
        <div>
          {currentStep < STEPS.length - 1 && (
            <Button onClick={handleNext}>{t('next')}</Button>
          )}
        </div>
      </div>
    </div>
  );
}
