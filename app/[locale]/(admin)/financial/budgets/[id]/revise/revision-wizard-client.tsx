"use client";

import { useState, useCallback } from "react";
import { useRouter, getPathname } from "@/src/navigation";
import { useTranslations, useLocale } from "next-intl";
import { PageHeader } from "@/components/common/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { reviseBudgetAction } from "../../actions";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface SerialisedBudget {
  id: string;
  fiscalYear: number;
  ordinaryAnnualAmount: string;
  installments: number;
}

interface RevisionWizardClientProps {
  budget: SerialisedBudget;
}

interface WizardFormData {
  newOrdinaryAnnualAmount: string;
  effectiveFromMonth: string;
  reason: string;
}

interface StepErrors {
  [key: string]: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const STEPS = ["details", "preview", "confirm"] as const;

const MONTH_KEYS = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "11",
  "12",
] as const;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatCurrency(amount: number): string {
  return Number(amount).toLocaleString("pt-PT", {
    style: "currency",
    currency: "EUR",
  });
}

// ---------------------------------------------------------------------------
// Step Indicator (copied from budget-wizard-client.tsx pattern)
// ---------------------------------------------------------------------------

function StepIndicator({
  currentStep,
  t,
}: {
  currentStep: number;
  t: ReturnType<typeof useTranslations>;
}) {
  const stepLabels = [
    t("steps.details"),
    t("steps.preview"),
    t("steps.confirm"),
  ];

  return (
    <div
      className="flex items-center justify-center py-6"
      data-testid="step-indicator"
    >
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
                  "flex items-center justify-center w-10 h-10 rounded-full text-sm font-semibold transition-colors",
                  isActive && "bg-primary text-primary-foreground",
                  isCompleted && "bg-status-success text-white",
                  !isActive && !isCompleted && "bg-muted text-muted-foreground",
                )}
                aria-label={t("stepIndicator", {
                  current: stepNumber,
                  total: 3,
                  label,
                })}
                aria-current={isActive ? "step" : undefined}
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
                  "text-xs mt-1.5 font-medium",
                  isActive && "text-primary",
                  isCompleted && "text-status-success",
                  !isActive && !isCompleted && "text-muted-foreground",
                )}
              >
                {label}
              </span>
            </div>

            {/* Connector line */}
            {index < stepLabels.length - 1 && (
              <div
                className={cn(
                  "w-16 sm:w-24 h-0.5 mx-2 mb-5",
                  index < currentStep ? "bg-status-success" : "bg-muted",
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
// Step 1: Revision Details
// ---------------------------------------------------------------------------

function StepRevisionDetails({
  formData,
  errors,
  onChange,
  t,
}: {
  formData: WizardFormData;
  errors: StepErrors;
  onChange: (field: keyof WizardFormData, value: string) => void;
  t: ReturnType<typeof useTranslations>;
}) {
  return (
    <Card>
      <CardContent className="p-6 space-y-6">
        <h2 className="text-lg font-semibold text-foreground">
          {t("step1.title")}
        </h2>

        {/* New Annual Amount */}
        <div>
          <label
            htmlFor="newOrdinaryAnnualAmount"
            className="block text-sm font-medium text-foreground mb-1.5"
          >
            {t("step1.newAmount")} *
          </label>
          <div className="relative w-full sm:w-72">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
              &euro;
            </span>
            <Input
              id="newOrdinaryAnnualAmount"
              type="number"
              step="0.01"
              min="0.01"
              className="pl-8"
              value={formData.newOrdinaryAnnualAmount}
              onChange={(e) =>
                onChange("newOrdinaryAnnualAmount", e.target.value)
              }
              placeholder="12000.00"
            />
          </div>
          {errors.newOrdinaryAnnualAmount && (
            <p className="text-sm text-status-danger mt-1">
              {errors.newOrdinaryAnnualAmount}
            </p>
          )}
        </div>

        {/* Effective From Month */}
        <div>
          <label
            htmlFor="effectiveFromMonth"
            className="block text-sm font-medium text-foreground mb-1.5"
          >
            {t("step1.effectiveFromMonth")} *
          </label>
          <select
            id="effectiveFromMonth"
            value={formData.effectiveFromMonth}
            onChange={(e) => onChange("effectiveFromMonth", e.target.value)}
            className="flex h-10 w-full sm:w-72 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            {MONTH_KEYS.map((key) => (
              <option key={key} value={key}>
                {t(`step1.months.${key}`)}
              </option>
            ))}
          </select>
          {errors.effectiveFromMonth && (
            <p className="text-sm text-status-danger mt-1">
              {errors.effectiveFromMonth}
            </p>
          )}
        </div>

        {/* Reason */}
        <div>
          <label
            htmlFor="reason"
            className="block text-sm font-medium text-foreground mb-1.5"
          >
            {t("step1.reason")} *
          </label>
          <textarea
            id="reason"
            rows={4}
            value={formData.reason}
            onChange={(e) => onChange("reason", e.target.value)}
            placeholder={t("step1.reasonPlaceholder")}
            className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 resize-none"
          />
          {errors.reason && (
            <p className="text-sm text-status-danger mt-1">{errors.reason}</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Step 2: Preview Impact
// ---------------------------------------------------------------------------

function StepPreviewImpact({
  formData,
  budget,
  t,
}: {
  formData: WizardFormData;
  budget: SerialisedBudget;
  t: ReturnType<typeof useTranslations>;
}) {
  const [showUnits, setShowUnits] = useState(false);

  const newAmount = parseFloat(formData.newOrdinaryAnnualAmount) || 0;
  const oldAmount = parseFloat(budget.ordinaryAnnualAmount);
  const installments = budget.installments;
  const effectiveFromMonth = parseInt(formData.effectiveFromMonth, 10);

  const newMonthlyAmount = newAmount / installments;
  const oldMonthlyAmount = oldAmount / installments;
  const delta = newMonthlyAmount - oldMonthlyAmount;

  const pastMonths = effectiveFromMonth - 1;
  const futureMonths = installments - effectiveFromMonth + 1;

  const noChange = Math.abs(delta) < 0.005;
  const isCredit = delta < 0;

  return (
    <Card>
      <CardContent className="p-6 space-y-6">
        <h2 className="text-lg font-semibold text-foreground">
          {t("step2.title")}
        </h2>

        {noChange ? (
          <div className="rounded-lg bg-muted p-4">
            <p className="text-sm text-muted-foreground">
              {t("step2.noChange")}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Past months */}
            {pastMonths > 0 && (
              <div className="rounded-lg border border-border p-4 space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  {t("step2.pastSection")}
                </p>
                <p className="text-sm text-muted-foreground">
                  {isCredit
                    ? t("step2.pastDescriptionCredit", {
                        count: pastMonths,
                        delta: formatCurrency(Math.abs(delta)),
                      })
                    : t("step2.pastDescription", {
                        count: pastMonths,
                        delta: formatCurrency(delta),
                      })}
                </p>
              </div>
            )}

            {/* Future months */}
            <div className="rounded-lg border border-border p-4 space-y-1">
              <p className="text-sm font-semibold text-foreground">
                {t("step2.futureSection")}
              </p>
              <p className="text-sm text-muted-foreground">
                {t("step2.futureDescription", { count: futureMonths })}
              </p>
            </div>
          </div>
        )}

        {/* Expandable per-unit breakdown toggle */}
        <div>
          <button
            type="button"
            onClick={() => setShowUnits((prev) => !prev)}
            className="text-sm text-primary underline-offset-4 hover:underline focus-visible:outline-none"
          >
            {showUnits ? t("step2.collapseUnits") : t("step2.expandUnits")}
          </button>

          {showUnits && (
            <div className="mt-3 rounded-lg border border-border p-4 space-y-2">
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div className="text-muted-foreground">
                  Old monthly / unit (avg)
                </div>
                <div className="font-mono text-right">
                  {formatCurrency(oldMonthlyAmount)}
                </div>
                <div className="text-muted-foreground">
                  New monthly / unit (avg)
                </div>
                <div className="font-mono text-right">
                  {formatCurrency(newMonthlyAmount)}
                </div>
                <div className="text-muted-foreground">
                  Delta / unit / month
                </div>
                <div
                  className={cn(
                    "font-mono text-right font-semibold",
                    delta > 0
                      ? "text-status-danger"
                      : delta < 0
                        ? "text-status-success"
                        : "",
                  )}
                >
                  {delta >= 0 ? "+" : ""}
                  {formatCurrency(delta)}
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-2">
                * Amounts shown are averages. Exact per-unit amounts depend on
                distribution method and permilage.
              </p>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Step 3: Confirm
// ---------------------------------------------------------------------------

function StepConfirm({
  isSubmitting,
  submitError,
  onSubmit,
  t,
}: {
  isSubmitting: boolean;
  submitError: string | null;
  onSubmit: () => void;
  t: ReturnType<typeof useTranslations>;
}) {
  return (
    <Card>
      <CardContent className="p-6 space-y-6">
        <h2 className="text-lg font-semibold text-foreground">
          {t("step3.title")}
        </h2>

        {/* Warning banner */}
        <div className="rounded-lg border border-status-warning bg-status-warning/10 p-4">
          <p className="text-sm text-status-warning font-medium">
            {t("step3.warning")}
          </p>
        </div>

        {submitError && (
          <div className="rounded-lg border border-status-danger bg-status-danger/10 p-4">
            <p className="text-sm text-status-danger">{submitError}</p>
          </div>
        )}

        <div className="flex justify-end">
          <Button
            onClick={onSubmit}
            disabled={isSubmitting}
            size="lg"
            variant="destructive"
          >
            {isSubmitting ? "..." : t("step3.applyButton")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Main Wizard Component
// ---------------------------------------------------------------------------

export function RevisionWizardClient({ budget }: RevisionWizardClientProps) {
  const t = useTranslations("budgets.revision");
  const locale = useLocale();
  const router = useRouter();

  const currentMonth = new Date().getMonth() + 1; // 1-based

  const [currentStep, setCurrentStep] = useState(0);
  const [formData, setFormData] = useState<WizardFormData>({
    newOrdinaryAnnualAmount: budget.ordinaryAnnualAmount,
    effectiveFromMonth: String(currentMonth),
    reason: "",
  });
  const [errors, setErrors] = useState<StepErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // ---------------------------------------------------------------------------
  // Form field handler
  // ---------------------------------------------------------------------------

  const handleChange = useCallback(
    (field: keyof WizardFormData, value: string) => {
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

    if (!formData.newOrdinaryAnnualAmount) {
      newErrors.newOrdinaryAnnualAmount = t("validation.newAmountRequired");
    } else if (parseFloat(formData.newOrdinaryAnnualAmount) <= 0) {
      newErrors.newOrdinaryAnnualAmount = t("validation.newAmountPositive");
    }

    const month = parseInt(formData.effectiveFromMonth, 10);
    if (
      !formData.effectiveFromMonth ||
      isNaN(month) ||
      month < 1 ||
      month > 12
    ) {
      newErrors.effectiveFromMonth = t("validation.monthRange");
    }

    if (!formData.reason.trim()) {
      newErrors.reason = t("validation.reasonRequired");
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [formData, t]);

  // ---------------------------------------------------------------------------
  // Step navigation
  // ---------------------------------------------------------------------------

  const handleNext = useCallback(() => {
    if (currentStep === 0) {
      if (!validateStep1()) return;
    }
    setCurrentStep((prev) => Math.min(prev + 1, STEPS.length - 1));
  }, [currentStep, validateStep1]);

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

    try {
      const result = await reviseBudgetAction(budget.id, {
        newOrdinaryAnnualAmount: parseFloat(formData.newOrdinaryAnnualAmount),
        effectiveFromMonth: parseInt(formData.effectiveFromMonth, 10),
        reason: formData.reason.trim() || null,
      });

      if (result.success) {
        // Deliberate hard navigation via window.location to bypass Next.js App Router
        // cache issues after a server-side mutation with revalidatePath (see commit 6a87760).
        window.location.href = getPathname({
          href: `/financial/budgets/${result.data.newBudgetId}`,
          locale,
        });
        // Keep isSubmitting=true while the browser navigates away.
        return;
      } else {
        setSubmitError(result.error);
      }
    } catch {
      setSubmitError("An unexpected error occurred. Please try again.");
    }

    setIsSubmitting(false);
  }, [budget.id, formData, router, locale]);

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className="flex flex-col h-full">
      <PageHeader
        title={t("title")}
        description={t("subtitle", { year: budget.fiscalYear })}
      />

      <StepIndicator currentStep={currentStep} t={t} />

      {/* Step Content */}
      <div className="flex-1">
        {currentStep === 0 && (
          <StepRevisionDetails
            formData={formData}
            errors={errors}
            onChange={handleChange}
            t={t}
          />
        )}

        {currentStep === 1 && (
          <StepPreviewImpact formData={formData} budget={budget} t={t} />
        )}

        {currentStep === 2 && (
          <StepConfirm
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
              onClick={() => router.push(`/financial/budgets/${budget.id}`)}
            >
              {t("cancel")}
            </Button>
          ) : (
            <Button
              variant="outline"
              onClick={handleBack}
              disabled={isSubmitting}
            >
              {t("back")}
            </Button>
          )}
        </div>
        <div>
          {currentStep < STEPS.length - 1 && (
            <Button onClick={handleNext}>{t("next")}</Button>
          )}
        </div>
      </div>
    </div>
  );
}
