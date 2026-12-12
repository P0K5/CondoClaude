"use client";

import { useState, useMemo } from "react";
import { useRouter } from "@/src/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { createExtraordinaryFeeAction } from "../actions";
import type { DistributionMethod } from "@prisma/client";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface Installment {
  dueDate: string; // ISO date string
  amount: number;
}

interface WizardFormData {
  // Step 1
  description: string;
  totalAmount: string;
  periodStart: string;
  periodEnd: string;
  penaltyEnabled: boolean;
  // Step 2
  distributionMethod: DistributionMethod;
  // Step 3 — installments
  numberOfInstallments: number;
  schedulingMode: "equal" | "custom";
  firstInstallmentDate: string;
  installments: Installment[];
}

interface ExtraordinaryFeeWizardClientProps {
  condominiumId: string;
  activeUnitCount: number;
}

const STEPS = ["details", "distribution", "installments", "review"] as const;
type Step = (typeof STEPS)[number];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatCurrency(val: number): string {
  return val.toLocaleString("pt-PT", { style: "currency", currency: "EUR" });
}

function addMonths(isoDate: string, months: number): string {
  const d = new Date(isoDate);
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}

function generateEqualInstallments(
  firstDate: string,
  count: number,
  totalAmount: number,
): Installment[] {
  const baseAmount = Math.floor((totalAmount * 100) / count) / 100;
  const lastAmount =
    Math.round((totalAmount - baseAmount * (count - 1)) * 100) / 100;
  return Array.from({ length: count }, (_, i) => ({
    dueDate: addMonths(firstDate, i),
    amount: i === count - 1 ? lastAmount : baseAmount,
  }));
}

// ---------------------------------------------------------------------------
// Step Indicator
// ---------------------------------------------------------------------------

function StepIndicator({ currentStep }: { currentStep: number }) {
  const t = useTranslations("fees.extraordinary.wizard.steps");
  const labels = ["details", "distribution", "installments", "review"];
  return (
    <div className="flex items-center justify-center gap-0 mb-8">
      {labels.map((label, idx) => {
        const done = idx < currentStep;
        const active = idx === currentStep;
        return (
          <div key={label} className="flex items-center">
            <div className="flex flex-col items-center gap-1">
              <div
                className={cn(
                  "w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold",
                  {
                    "bg-primary text-primary-foreground": active,
                    "bg-primary/80 text-primary-foreground": done,
                    "bg-secondary text-muted-foreground": !active && !done,
                  },
                )}
              >
                {done ? "✓" : idx + 1}
              </div>
              <span className="text-xs text-muted-foreground capitalize">
                {t(label as never)}
              </span>
            </div>
            {idx < labels.length - 1 && (
              <div
                className={cn(
                  "w-12 h-0.5 mx-1 mt-[-1rem]",
                  done ? "bg-primary" : "bg-secondary",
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
// Main wizard
// ---------------------------------------------------------------------------

export function ExtraordinaryFeeWizardClient({
  condominiumId,
  activeUnitCount,
}: ExtraordinaryFeeWizardClientProps) {
  const t = useTranslations("fees.extraordinary.wizard");
  const router = useRouter();

  const today = new Date().toISOString().slice(0, 10);

  const [currentStep, setCurrentStep] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [form, setForm] = useState<WizardFormData>({
    description: "",
    totalAmount: "",
    periodStart: today,
    periodEnd: today,
    penaltyEnabled: false,
    distributionMethod: "BY_PERMILAGE",
    numberOfInstallments: 1,
    schedulingMode: "equal",
    firstInstallmentDate: today,
    installments: [{ dueDate: today, amount: 0 }],
  });

  // Recompute installments when scheduling mode or count changes
  const computedInstallments = useMemo<Installment[]>(() => {
    const total = parseFloat(form.totalAmount) || 0;
    const n = form.numberOfInstallments;
    if (form.schedulingMode === "equal") {
      return generateEqualInstallments(form.firstInstallmentDate, n, total);
    }
    // custom: ensure array length matches
    const existing = form.installments.slice(0, n);
    const baseAmount = total > 0 ? Math.floor((total * 100) / n) / 100 : 0;
    const lastAmount =
      total > 0 ? Math.round((total - baseAmount * (n - 1)) * 100) / 100 : 0;
    while (existing.length < n) {
      existing.push({
        dueDate: today,
        amount: existing.length === n - 1 ? lastAmount : baseAmount,
      });
    }
    // Recompute amounts
    return existing.map((inst, i) => ({
      dueDate: inst.dueDate,
      amount: i === n - 1 ? lastAmount : baseAmount,
    }));
  }, [
    form.schedulingMode,
    form.numberOfInstallments,
    form.firstInstallmentDate,
    form.totalAmount,
    form.installments,
    today,
  ]);

  function updateInstallmentDate(index: number, date: string) {
    const updated = [...computedInstallments];
    const existing = updated[index];
    if (existing) {
      updated[index] = { ...existing, dueDate: date };
    }
    setForm((f) => ({ ...f, installments: updated }));
  }

  // ---------------------------------------------------------------------------
  // Step validation
  // ---------------------------------------------------------------------------

  function validateStep(step: number): string | null {
    if (step === 0) {
      if (!form.description.trim()) return "Description is required.";
      if (!form.totalAmount || parseFloat(form.totalAmount) <= 0)
        return "Amount must be greater than 0.";
      if (!form.periodStart) return "Period start is required.";
      if (!form.periodEnd) return "Period end is required.";
    }
    if (step === 2) {
      if (form.numberOfInstallments < 1 || form.numberOfInstallments > 12)
        return "Number of installments must be between 1 and 12.";
      if (form.schedulingMode === "equal" && !form.firstInstallmentDate)
        return "First installment date is required.";
      if (form.schedulingMode === "custom") {
        const anyMissing = computedInstallments.some((inst) => !inst.dueDate);
        if (anyMissing) return "All installment dates are required.";
      }
    }
    return null;
  }

  function handleNext() {
    const err = validateStep(currentStep);
    if (err) {
      setSubmitError(err);
      return;
    }
    setSubmitError(null);
    setCurrentStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  function handleBack() {
    setSubmitError(null);
    setCurrentStep((s) => Math.max(s - 1, 0));
  }

  async function handleSubmit() {
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const result = await createExtraordinaryFeeAction({
        condominiumId,
        description: form.description.trim(),
        totalAmount: parseFloat(form.totalAmount),
        periodStart: new Date(form.periodStart),
        periodEnd: new Date(form.periodEnd),
        penaltyEnabled: form.penaltyEnabled,
        distributionMethod: form.distributionMethod,
        installments: computedInstallments.map((inst) => ({
          dueDate: new Date(inst.dueDate),
          amount: inst.amount,
        })),
      });
      if (!result.success) {
        setSubmitError(result.error);
      } else {
        router.push(`/financial/fees/${result.data.quotaId}`);
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Unexpected error.");
    } finally {
      setIsSubmitting(false);
    }
  }

  // ---------------------------------------------------------------------------
  // Render steps
  // ---------------------------------------------------------------------------

  function renderStep() {
    switch (currentStep) {
      case 0:
        return <StepDetails form={form} setForm={setForm} />;
      case 1:
        return <StepDistribution form={form} setForm={setForm} />;
      case 2:
        return (
          <StepInstallments
            form={form}
            setForm={setForm}
            computedInstallments={computedInstallments}
            onUpdateDate={updateInstallmentDate}
            activeUnitCount={activeUnitCount}
          />
        );
      case 3:
        return (
          <StepReview
            form={form}
            computedInstallments={computedInstallments}
            activeUnitCount={activeUnitCount}
          />
        );
      default:
        return null;
    }
  }

  return (
    <div className="max-w-2xl mx-auto py-8 px-4">
      <StepIndicator currentStep={currentStep} />

      <Card>
        <CardContent className="pt-6">
          {renderStep()}
          {submitError && (
            <p className="mt-4 text-sm text-destructive">{submitError}</p>
          )}
        </CardContent>
      </Card>

      <div className="flex justify-between mt-6">
        <div>
          {currentStep === 0 ? (
            <Button
              variant="outline"
              onClick={() => router.back()}
              disabled={isSubmitting}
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
          {currentStep < STEPS.length - 1 ? (
            <Button onClick={handleNext}>{t("next")}</Button>
          ) : (
            <Button onClick={handleSubmit} disabled={isSubmitting}>
              {isSubmitting ? t("submitting") : t("confirm")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step 1 — Details
// ---------------------------------------------------------------------------

function StepDetails({
  form,
  setForm,
}: {
  form: WizardFormData;
  setForm: React.Dispatch<React.SetStateAction<WizardFormData>>;
}) {
  const t = useTranslations("fees.extraordinary.wizard.details");
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">{t("title")}</h2>
      <div className="space-y-1">
        <Label htmlFor="description">{t("description")}</Label>
        <Input
          id="description"
          value={form.description}
          onChange={(e) =>
            setForm((f) => ({ ...f, description: e.target.value }))
          }
          placeholder={t("descriptionPlaceholder")}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="totalAmount">{t("totalAmount")}</Label>
        <div className="relative">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
            €
          </span>
          <Input
            id="totalAmount"
            type="number"
            min="0.01"
            step="0.01"
            className="pl-7"
            value={form.totalAmount}
            onChange={(e) =>
              setForm((f) => ({ ...f, totalAmount: e.target.value }))
            }
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1">
          <Label htmlFor="periodStart">{t("periodStart")}</Label>
          <Input
            id="periodStart"
            type="date"
            value={form.periodStart}
            onChange={(e) =>
              setForm((f) => ({ ...f, periodStart: e.target.value }))
            }
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="periodEnd">{t("periodEnd")}</Label>
          <Input
            id="periodEnd"
            type="date"
            value={form.periodEnd}
            onChange={(e) =>
              setForm((f) => ({ ...f, periodEnd: e.target.value }))
            }
          />
        </div>
      </div>
      <div className="flex items-center gap-3">
        <input
          id="penaltyEnabled"
          type="checkbox"
          checked={form.penaltyEnabled}
          onChange={(e) =>
            setForm((f) => ({ ...f, penaltyEnabled: e.target.checked }))
          }
          className="h-4 w-4 accent-primary"
        />
        <Label htmlFor="penaltyEnabled">{t("penaltyEnabled")}</Label>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step 2 — Distribution
// ---------------------------------------------------------------------------

const DISTRIBUTION_METHODS: {
  value: DistributionMethod;
  labelKey: string;
  descKey: string;
}[] = [
  {
    value: "BY_PERMILAGE",
    labelKey: "byPermilage",
    descKey: "byPermilageDesc",
  },
  { value: "EQUAL", labelKey: "equal", descKey: "equalDesc" },
  { value: "CUSTOM", labelKey: "custom", descKey: "customDesc" },
];

function StepDistribution({
  form,
  setForm,
}: {
  form: WizardFormData;
  setForm: React.Dispatch<React.SetStateAction<WizardFormData>>;
}) {
  const t = useTranslations("fees.extraordinary.wizard.distribution");
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">{t("title")}</h2>
      <div className="grid gap-3">
        {DISTRIBUTION_METHODS.map(({ value, labelKey, descKey }) => (
          <button
            key={value}
            type="button"
            onClick={() =>
              setForm((f) => ({ ...f, distributionMethod: value }))
            }
            className={cn(
              "text-left p-4 rounded-lg border-2 transition-colors",
              form.distributionMethod === value
                ? "border-primary bg-primary/5"
                : "border-border hover:border-primary/50",
            )}
          >
            <p className="font-medium">{t(labelKey as never)}</p>
            <p className="text-sm text-muted-foreground mt-0.5">
              {t(descKey as never)}
            </p>
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step 3 — Installments
// ---------------------------------------------------------------------------

function StepInstallments({
  form,
  setForm,
  computedInstallments,
  onUpdateDate,
  activeUnitCount,
}: {
  form: WizardFormData;
  setForm: React.Dispatch<React.SetStateAction<WizardFormData>>;
  computedInstallments: Installment[];
  onUpdateDate: (index: number, date: string) => void;
  activeUnitCount: number;
}) {
  const t = useTranslations("fees.extraordinary.wizard.installments");
  const totalCharges = computedInstallments.length * activeUnitCount;

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">{t("title")}</h2>
      <div className="space-y-1">
        <Label htmlFor="numberOfInstallments">
          {t("numberOfInstallments")}
        </Label>
        <Input
          id="numberOfInstallments"
          type="number"
          min="1"
          max="12"
          value={form.numberOfInstallments}
          onChange={(e) =>
            setForm((f) => ({
              ...f,
              numberOfInstallments: Math.min(
                12,
                Math.max(1, parseInt(e.target.value) || 1),
              ),
            }))
          }
        />
      </div>
      <div className="flex gap-3">
        {(["equal", "custom"] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            onClick={() => setForm((f) => ({ ...f, schedulingMode: mode }))}
            className={cn(
              "flex-1 py-2 px-4 rounded-lg border-2 text-sm font-medium transition-colors",
              form.schedulingMode === mode
                ? "border-primary bg-primary/5"
                : "border-border hover:border-primary/50",
            )}
          >
            {t(mode === "equal" ? "equalMonthly" : "customDates")}
          </button>
        ))}
      </div>
      {form.schedulingMode === "equal" && (
        <div className="space-y-1">
          <Label htmlFor="firstInstallmentDate">
            {t("firstInstallmentDate")}
          </Label>
          <Input
            id="firstInstallmentDate"
            type="date"
            value={form.firstInstallmentDate}
            onChange={(e) =>
              setForm((f) => ({ ...f, firstInstallmentDate: e.target.value }))
            }
          />
        </div>
      )}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>#</TableHead>
            <TableHead>{t("dueDate")}</TableHead>
            <TableHead className="text-right">{t("amount")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {computedInstallments.map((inst, i) => (
            <TableRow key={i}>
              <TableCell>{i + 1}</TableCell>
              <TableCell>
                {form.schedulingMode === "custom" ? (
                  <Input
                    type="date"
                    value={inst.dueDate}
                    onChange={(e) => onUpdateDate(i, e.target.value)}
                    className="h-8 w-36"
                  />
                ) : (
                  new Date(inst.dueDate).toLocaleDateString("pt-PT")
                )}
              </TableCell>
              <TableCell className="text-right">
                {formatCurrency(inst.amount)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="text-sm text-muted-foreground">
        {t("warningCharges", {
          n: computedInstallments.length,
          m: totalCharges,
        })}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step 4 — Review
// ---------------------------------------------------------------------------

function StepReview({
  form,
  computedInstallments,
  activeUnitCount,
}: {
  form: WizardFormData;
  computedInstallments: Installment[];
  activeUnitCount: number;
}) {
  const t = useTranslations("fees.extraordinary.wizard.review");
  const totalCharges = computedInstallments.length * activeUnitCount;

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">{t("title")}</h2>
      <div className="space-y-2 text-sm">
        <div className="flex justify-between">
          <span className="text-muted-foreground">{t("description")}</span>
          <span className="font-medium">{form.description}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">{t("totalAmount")}</span>
          <span className="font-medium">
            {formatCurrency(parseFloat(form.totalAmount) || 0)}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">{t("distribution")}</span>
          <span className="font-medium">{form.distributionMethod}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">{t("installments")}</span>
          <span className="font-medium">{computedInstallments.length}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">{t("penalty")}</span>
          <span className="font-medium">
            {form.penaltyEnabled ? t("yes") : t("no")}
          </span>
        </div>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>#</TableHead>
            <TableHead>{t("dueDate")}</TableHead>
            <TableHead className="text-right">{t("amount")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {computedInstallments.map((inst, i) => (
            <TableRow key={i}>
              <TableCell>{i + 1}</TableCell>
              <TableCell>
                {new Date(inst.dueDate).toLocaleDateString("pt-PT")}
              </TableCell>
              <TableCell className="text-right">
                {formatCurrency(inst.amount)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-sm text-amber-800">
        {t("warning", { n: computedInstallments.length, m: totalCharges })}
      </div>
    </div>
  );
}
