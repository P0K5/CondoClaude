"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { useRouter } from "@/src/navigation";
import { useTranslations } from "next-intl";
import type { DistributionMethod } from "@prisma/client";
import { PageHeader } from "@/components/common/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import {
  createBudgetDraftAction,
  updateBudgetDraftAction,
  calculateBudgetDistributionAction,
} from "../actions";
import {
  createBudgetCategoryAction,
  getPreviousBudgetsWithCategoriesAction,
  getPreviousBudgetCategoriesForWizardAction,
} from "../category-actions";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface WizardFormData {
  fiscalYear: string;
  ordinaryAnnualAmount: string;
  distributionMethod: DistributionMethod | "";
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

const DISTRIBUTION_METHODS: DistributionMethod[] = [
  "BY_PERMILAGE",
  "EQUAL",
  "CUSTOM",
];

const CREATE_STEPS = ["budget", "distribution", "preview", "review"] as const;
const EDIT_STEPS = ["budget", "distribution", "review"] as const;

const INSTALLMENT_OPTIONS = [1, 2, 3, 4, 6, 12];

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
    t("steps.budget"),
    t("steps.distribution"),
    t("steps.preview"),
    t("steps.review"),
  ];
  const stepLabels: string[] =
    totalSteps === 4
      ? allLabels
      : [allLabels[0]!, allLabels[1]!, allLabels[3]!];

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
                  total: stepLabels.length,
                  label,
                })}
                aria-current={isActive ? ("step" as const) : undefined}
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
// Step 1: Budget Setup — fiscal year + annual amount
// ---------------------------------------------------------------------------

function StepBudgetSetup({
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
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="fiscalYear"
              className="block text-sm font-medium text-foreground mb-1.5"
            >
              {t("fiscalYear")} *
            </label>
            <Input
              id="fiscalYear"
              type="number"
              min="2000"
              max="2100"
              value={formData.fiscalYear}
              onChange={(e) => onChange("fiscalYear", e.target.value)}
              placeholder="2027"
            />
            {errors.fiscalYear && (
              <p className="text-sm text-status-danger mt-1">
                {errors.fiscalYear}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="ordinaryAnnualAmount"
              className="block text-sm font-medium text-foreground mb-1.5"
            >
              {t("ordinaryAnnualAmount")} *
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
                onChange={(e) =>
                  onChange("ordinaryAnnualAmount", e.target.value)
                }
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
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Step 1B: Planned Expenses — rendered below StepBudgetSetup in create mode
// ---------------------------------------------------------------------------

let _draftIdCounter = 0;
function newDraftId() {
  return `draft-${++_draftIdCounter}`;
}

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
  onCategoriesChange: React.Dispatch<React.SetStateAction<CategoryDraftItem[]>>;
  t: ReturnType<typeof useTranslations>;
  tCat: ReturnType<typeof useTranslations>;
}) {
  const [previousBudgets, setPreviousBudgets] = useState<Array<{
    id: string;
    fiscalYear: number;
  }> | null>(null);
  const [isFetchingPrevious, setIsFetchingPrevious] = useState(false);
  const [previousBudgetsError, setPreviousBudgetsError] = useState(false);
  const [isCopying, setIsCopying] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const debounceTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isInitialMountRef = useRef(true);
  const [debouncedFiscalYear, setDebouncedFiscalYear] = useState(fiscalYear);

  // Debounce the fiscal year input (~300-500ms after last keystroke or on blur).
  // Prevents fetching on every digit typed. Skip debouncing on initial mount.
  useEffect(() => {
    // On initial mount, don't debounce — just set the fiscal year directly so
    // the fetch effect can run with the correct initial value.
    if (isInitialMountRef.current) {
      isInitialMountRef.current = false;
      return;
    }

    if (debounceTimeoutRef.current) {
      clearTimeout(debounceTimeoutRef.current);
    }

    debounceTimeoutRef.current = setTimeout(() => {
      setDebouncedFiscalYear(fiscalYear);
    }, 400); // Debounce at 400ms, within the 300-500ms requirement

    return () => {
      if (debounceTimeoutRef.current) {
        clearTimeout(debounceTimeoutRef.current);
      }
    };
  }, [fiscalYear]);

  // Load previous budgets after mount, not during render — calling a server
  // action from a `useState` lazy initializer runs it during the initial
  // render, which React rejects ("Server Functions cannot be called during
  // initial render"). `ignore` guards against setting state from a stale
  // request: it is only ever set by this effect's own cleanup, so if the
  // effect re-runs (deps change, or React StrictMode's mount→unmount→remount)
  // before the in-flight request resolves, that earlier request's result is
  // discarded instead of overwriting state applied by the newer run.
  useEffect(() => {
    let ignore = false;
    setIsFetchingPrevious(true);
    setPreviousBudgetsError(false);

    (async () => {
      try {
        const result = await getPreviousBudgetsWithCategoriesAction(
          condominiumId,
          debouncedFiscalYear,
        );
        if (!ignore && result.success) {
          setPreviousBudgets(result.data.budgets);
        } else if (!ignore) {
          setPreviousBudgetsError(true);
        }
      } catch (err) {
        // The "copy from previous budget" buttons are optional UX sugar, not
        // required to complete the wizard — swallow (after logging) rather
        // than let it escape as an unhandled rejection, the same class of
        // noise this effect exists to avoid.
        if (!ignore) {
          console.error("Failed to load previous budgets for wizard", err);
          setPreviousBudgetsError(true);
        }
      } finally {
        if (!ignore) setIsFetchingPrevious(false);
      }
    })();

    return () => {
      ignore = true;
    };
  }, [condominiumId, debouncedFiscalYear]);

  const categoryTotal = categories.reduce(
    (sum, c) => sum + (parseFloat(c.plannedAmount) || 0),
    0,
  );
  const diff = budgetTotal - categoryTotal;
  const overBudget = categoryTotal > budgetTotal + 0.005;

  const existingGroups = Array.from(
    new Set(categories.map((c) => c.group).filter(Boolean)),
  );

  function startAdd() {
    const id = newDraftId();
    onCategoriesChange((prev) => [
      ...prev,
      { draftId: id, name: "", group: "", plannedAmount: "" },
    ]);
  }

  function updateCategory(
    draftId: string,
    field: keyof Omit<CategoryDraftItem, "draftId">,
    value: string,
  ) {
    onCategoriesChange((prev) =>
      prev.map((c) => (c.draftId === draftId ? { ...c, [field]: value } : c)),
    );
  }

  function removeCategory(draftId: string) {
    onCategoriesChange((prev) => prev.filter((c) => c.draftId !== draftId));
  }

  async function handleCopyFrom(sourceBudgetId: string, year: number) {
    setIsCopying(true);
    setCopyError(null);
    try {
      const result =
        await getPreviousBudgetCategoriesForWizardAction(sourceBudgetId);
      if (result.success) {
        const copied = result.data.categories.map((c) => ({
          draftId: newDraftId(),
          name: c.name,
          group: c.group ?? "",
          plannedAmount: c.plannedAmount,
        }));
        onCategoriesChange(copied);
      } else {
        setCopyError(tCat("errors.copyFailed"));
      }
    } catch {
      setCopyError(tCat("errors.copyFailed"));
    } finally {
      setIsCopying(false);
    }
  }

  return (
    <Card>
      <CardContent className="p-6 space-y-4">
        <div>
          <p className="text-sm font-medium text-foreground">
            {tCat("stepDescription")}
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            {tCat("skipGuidance")}
          </p>
        </div>

        {categories.length === 0 ? (
          <div className="rounded-md bg-muted px-4 py-2 text-sm text-muted-foreground">
            {tCat("banner.noCategories")}
          </div>
        ) : overBudget ? (
          <div className="rounded-md bg-status-danger/10 border border-status-danger/30 px-4 py-2 text-sm text-status-danger">
            {tCat("banner.overBudget", {
              excess: formatCurrency(Math.abs(diff)),
            })}
          </div>
        ) : Math.abs(diff) < 0.005 ? (
          <div className="rounded-md bg-status-success/10 border border-status-success/30 px-4 py-2 text-sm text-status-success">
            {tCat("banner.fullyAllocated")}
          </div>
        ) : (
          <div className="rounded-md bg-amber-50 border border-amber-200 px-4 py-2 text-sm text-amber-700">
            {tCat("banner.mismatchWarning", {
              categoryTotal: formatCurrency(categoryTotal),
              budgetTotal: formatCurrency(budgetTotal),
            })}
          </div>
        )}

        <div className="flex items-center gap-2 flex-wrap">
          <Button type="button" size="sm" onClick={startAdd}>
            {tCat("addCategory")}
          </Button>
          {isFetchingPrevious && (
            <div className="animate-spin rounded-full border-b-2 border-primary w-5 h-5" />
          )}
          {!isFetchingPrevious &&
            previousBudgets &&
            previousBudgets.length > 0 &&
            previousBudgets.map((b) => (
              <Button
                key={b.id}
                type="button"
                size="sm"
                variant="outline"
                disabled={isCopying}
                onClick={() => handleCopyFrom(b.id, b.fiscalYear)}
              >
                {tCat("copyFrom", { year: b.fiscalYear })}
              </Button>
            ))}
        </div>

        {previousBudgetsError && (
          <p className="text-xs text-muted-foreground">
            {tCat("errors.previousBudgetsUnavailable")}
          </p>
        )}

        {copyError && <p className="text-sm text-status-danger">{copyError}</p>}

        {categories.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{tCat("tableHeaders.name")}</TableHead>
                <TableHead>{tCat("tableHeaders.group")}</TableHead>
                <TableHead className="text-right">
                  {tCat("tableHeaders.plannedAmount")}
                </TableHead>
                <TableHead className="w-16" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {categories.map((cat) => (
                <TableRow key={cat.draftId}>
                  <TableCell>
                    <Input
                      value={cat.name}
                      onChange={(e) =>
                        updateCategory(cat.draftId, "name", e.target.value)
                      }
                      placeholder={tCat("inlineEdit.namePlaceholder")}
                      className="h-8 text-sm"
                    />
                  </TableCell>
                  <TableCell>
                    <Input
                      list={`groups-${cat.draftId}`}
                      value={cat.group}
                      onChange={(e) =>
                        updateCategory(cat.draftId, "group", e.target.value)
                      }
                      placeholder={tCat("inlineEdit.groupPlaceholder")}
                      className="h-8 text-sm"
                    />
                    <datalist id={`groups-${cat.draftId}`}>
                      {existingGroups.map((g) => (
                        <option key={g} value={g} />
                      ))}
                    </datalist>
                  </TableCell>
                  <TableCell>
                    <div className="relative">
                      <span className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
                        €
                      </span>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        value={cat.plannedAmount}
                        onChange={(e) =>
                          updateCategory(
                            cat.draftId,
                            "plannedAmount",
                            e.target.value,
                          )
                        }
                        placeholder={tCat("inlineEdit.amountPlaceholder")}
                        className="h-8 text-sm pl-5 text-right"
                      />
                    </div>
                  </TableCell>
                  <TableCell>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs text-status-danger hover:text-status-danger"
                      onClick={() => removeCategory(cat.draftId)}
                    >
                      {t("actions.delete")}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={2} className="font-semibold">
                  {tCat("totals.categoryTotal")}
                </TableCell>
                <TableCell className="text-right font-semibold font-mono tabular-nums">
                  {formatCurrency(categoryTotal)}
                </TableCell>
                <TableCell />
              </TableRow>
            </TableFooter>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Step 2: Distribution Method + Collection Settings
// ---------------------------------------------------------------------------

function StepDistributionAndCollection({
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
        {/* Distribution Method */}
        <div>
          <label className="block text-sm font-medium text-foreground mb-3">
            {t("distributionMethod")} *
          </label>
          <div
            className="grid grid-cols-1 sm:grid-cols-3 gap-3"
            role="radiogroup"
            aria-label={t("distributionMethod")}
          >
            {DISTRIBUTION_METHODS.map((method) => (
              <button
                key={method}
                type="button"
                role="radio"
                aria-checked={formData.distributionMethod === method}
                className={cn(
                  "flex flex-col items-start p-4 rounded-lg border-2 transition-colors text-left cursor-pointer",
                  formData.distributionMethod === method
                    ? "border-primary bg-primary/5"
                    : "border-border hover:border-primary/50",
                )}
                onClick={() => onChange("distributionMethod", method)}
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

        {/* Installments + Due Day */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="installments"
              className="block text-sm font-medium text-foreground mb-1.5"
            >
              {t("installments")}
            </label>
            <select
              id="installments"
              value={formData.installments}
              onChange={(e) => onChange("installments", e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {INSTALLMENT_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            {errors.installments && (
              <p className="text-sm text-status-danger mt-1">
                {errors.installments}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="dueDayOfMonth"
              className="block text-sm font-medium text-foreground mb-1.5"
            >
              {t("dueDayOfMonth")} *
            </label>
            <Input
              id="dueDayOfMonth"
              type="number"
              min="1"
              max="31"
              value={formData.dueDayOfMonth}
              onChange={(e) => onChange("dueDayOfMonth", e.target.value)}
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
            {t("reserveFundPercentage")}
          </label>
          <div className="relative w-full sm:w-48">
            <Input
              id="reserveFundPercentage"
              type="number"
              step="0.1"
              min="0"
              max="100"
              value={formData.reserveFundPercentage}
              onChange={(e) =>
                onChange("reserveFundPercentage", e.target.value)
              }
              placeholder="10"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
              %
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            {t("reserveFundHelp")}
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
            onChange={(e) => onChange("penaltyEnabled", e.target.checked)}
            className="mt-1 h-4 w-4 rounded border-input text-primary focus:ring-primary"
          />
          <div>
            <label
              htmlFor="penaltyEnabled"
              className="text-sm font-medium text-foreground cursor-pointer"
            >
              {t("penaltyEnabled")}
            </label>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t("penaltyEnabledHelp")}
            </p>
          </div>
        </div>

        {/* Notes */}
        <div>
          <label
            htmlFor="notes"
            className="block text-sm font-medium text-foreground mb-1.5"
          >
            {t("notes")}
          </label>
          <textarea
            id="notes"
            rows={3}
            value={formData.notes}
            onChange={(e) => onChange("notes", e.target.value)}
            placeholder={t("notesPlaceholder")}
            className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 resize-none"
          />
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Step 3: Distribution Preview (owner breakdown)
// ---------------------------------------------------------------------------

function DistributionTable({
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
      <div className="flex items-center justify-center py-16">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  if (error) {
    return <p className="text-sm text-status-danger">{error}</p>;
  }

  if (distribution.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center gap-3">
        <p className="text-muted-foreground font-medium">
          {t("preview.noActiveUnits")}
        </p>
        <p className="text-sm text-muted-foreground">
          {t("preview.noActiveUnitsHelp")}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("preview.unit")}</TableHead>
            <TableHead className="text-right">
              {t("preview.annualShare")}
            </TableHead>
            <TableHead className="text-right">
              {t("preview.monthlyShare")}
            </TableHead>
            <TableHead className="text-right">
              {t("preview.rfMonthly")}
            </TableHead>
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
            <TableCell className="font-semibold">
              {t("preview.total")}
            </TableCell>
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
          {t("preview.inactiveNote", { count: inactiveCount })}
        </p>
      )}
    </div>
  );
}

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
  return (
    <Card>
      <CardContent className="p-6 space-y-4">
        <p className="text-sm text-muted-foreground">
          {t("preview.description")}
        </p>
        <DistributionTable
          distribution={distribution}
          inactiveCount={inactiveCount}
          isLoading={isLoading}
          error={error}
          t={t}
        />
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
  inactiveCount,
  isLoadingDistribution,
  distributionError,
  isSubmitting,
  submitError,
  onSubmit,
  t,
}: {
  formData: WizardFormData;
  distribution: DistributionRow[];
  inactiveCount: number;
  isLoadingDistribution: boolean;
  distributionError: string | null;
  isSubmitting: boolean;
  submitError: string | null;
  onSubmit: () => void;
  t: ReturnType<typeof useTranslations>;
}) {
  const methodLabels: Record<string, string> = {
    BY_PERMILAGE: t("methods.BY_PERMILAGE"),
    EQUAL: t("methods.EQUAL"),
    CUSTOM: t("methods.CUSTOM"),
  };

  const annualAmount = parseFloat(formData.ordinaryAnnualAmount) || 0;

  return (
    <Card>
      <CardContent className="p-6 space-y-6">
        <h2 className="text-lg font-semibold text-foreground">
          {t("review.title")}
        </h2>

        {/* Budget summary */}
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
          <div>
            <dt className="text-sm text-muted-foreground">
              {t("review.fiscalYear")}
            </dt>
            <dd className="text-sm font-medium text-foreground mt-0.5">
              {formData.fiscalYear}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">
              {t("review.annualAmount")}
            </dt>
            <dd className="text-sm font-medium text-foreground mt-0.5">
              {formatCurrency(annualAmount)}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">
              {t("review.distributionMethod")}
            </dt>
            <dd className="text-sm font-medium text-foreground mt-0.5">
              {formData.distributionMethod
                ? methodLabels[formData.distributionMethod]
                : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">
              {t("review.installments")}
            </dt>
            <dd className="text-sm font-medium text-foreground mt-0.5">
              {formData.installments}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">
              {t("review.dueDayOfMonth")}
            </dt>
            <dd className="text-sm font-medium text-foreground mt-0.5">
              {t("review.dueDayValue", { day: formData.dueDayOfMonth })}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">
              {t("review.reserveFundPercentage")}
            </dt>
            <dd className="text-sm font-medium text-foreground mt-0.5">
              {formData.reserveFundPercentage}%
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">
              {t("review.penaltyEnabled")}
            </dt>
            <dd className="text-sm font-medium text-foreground mt-0.5">
              {formData.penaltyEnabled ? t("review.yes") : t("review.no")}
            </dd>
          </div>
          {formData.notes && (
            <div className="sm:col-span-2">
              <dt className="text-sm text-muted-foreground">
                {t("review.notes")}
              </dt>
              <dd className="text-sm font-medium text-foreground mt-0.5 whitespace-pre-wrap">
                {formData.notes}
              </dd>
            </div>
          )}
        </dl>

        {/* Owner distribution */}
        <div className="border-t border-border pt-6">
          <h3 className="text-sm font-semibold text-foreground mb-4">
            {t("preview.description")}
          </h3>
          <DistributionTable
            distribution={distribution}
            inactiveCount={inactiveCount}
            isLoading={isLoadingDistribution}
            error={distributionError}
            t={t}
          />
        </div>

        {submitError && (
          <p className="text-sm text-status-danger">{submitError}</p>
        )}

        <div className="flex justify-end">
          <Button
            onClick={onSubmit}
            disabled={isSubmitting || isLoadingDistribution}
            size="lg"
          >
            {isSubmitting ? t("review.saving") : t("review.saveAsDraft")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Main Wizard Component
// ---------------------------------------------------------------------------

export interface ExistingBudget {
  id: string;
  fiscalYear: number;
  ordinaryAnnualAmount: string;
  distributionMethod: DistributionMethod;
  installments: number;
  dueDayOfMonth: number;
  penaltyEnabled: boolean;
  reserveFundPercentage: string;
  notes: string | null;
}

interface BudgetWizardClientProps {
  condominiumId: string;
  defaultReserveFundPercentage: number;
  existingBudget?: ExistingBudget;
}

export function BudgetWizardClient({
  condominiumId,
  defaultReserveFundPercentage,
  existingBudget,
}: BudgetWizardClientProps) {
  const t = useTranslations("budgets.wizard");
  const tCat = useTranslations("budgets.categories");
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
        notes: existingBudget.notes ?? "",
      };
    }
    return {
      fiscalYear: String(currentYear + 1),
      ordinaryAnnualAmount: "",
      distributionMethod: "",
      installments: "12",
      dueDayOfMonth: "10",
      penaltyEnabled: false,
      reserveFundPercentage: String(defaultReserveFundPercentage),
      notes: "",
    };
  });
  const [errors, setErrors] = useState<StepErrors>({});
  const [distribution, setDistribution] = useState<DistributionRow[]>([]);
  const [inactiveCount, setInactiveCount] = useState(0);
  const [isLoadingDistribution, setIsLoadingDistribution] = useState(false);
  const [distributionError, setDistributionError] = useState<string | null>(
    null,
  );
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
  // Step 1 validation — fiscal year + annual amount
  // ---------------------------------------------------------------------------

  const validateStep1 = useCallback((): boolean => {
    const newErrors: StepErrors = {};

    const year = parseInt(formData.fiscalYear, 10);
    if (!formData.fiscalYear || isNaN(year) || year < 2000 || year > 2100) {
      newErrors.fiscalYear = t("validation.fiscalYearInvalid");
    }

    if (!formData.ordinaryAnnualAmount) {
      newErrors.ordinaryAnnualAmount = t("validation.amountRequired");
    } else if (parseFloat(formData.ordinaryAnnualAmount) <= 0) {
      newErrors.ordinaryAnnualAmount = t("validation.amountPositive");
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [formData, t]);

  // ---------------------------------------------------------------------------
  // Step 2 validation — distribution method + collection settings
  // ---------------------------------------------------------------------------

  const validateStep2 = useCallback((): boolean => {
    const newErrors: StepErrors = {};

    if (!formData.distributionMethod) {
      newErrors.distributionMethod = t("validation.distributionMethodRequired");
    }

    const day = parseInt(formData.dueDayOfMonth, 10);
    if (!formData.dueDayOfMonth || isNaN(day) || day < 1 || day > 31) {
      newErrors.dueDayOfMonth = t("validation.dueDayInvalid");
    }

    const rfPct = parseFloat(formData.reserveFundPercentage);
    if (
      formData.reserveFundPercentage !== "" &&
      (isNaN(rfPct) || rfPct < 0 || rfPct > 100)
    ) {
      newErrors.reserveFundPercentage = t("validation.reserveFundPctInvalid");
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [formData, t]);

  // ---------------------------------------------------------------------------
  // Fetch distribution (called when leaving step 2)
  // ---------------------------------------------------------------------------

  const fetchDistribution = useCallback(async () => {
    const amount = parseFloat(formData.ordinaryAnnualAmount);
    const installments = parseInt(formData.installments, 10);
    const rfPct = parseFloat(formData.reserveFundPercentage) || 0;

    setIsLoadingDistribution(true);
    setDistributionError(null);
    setDistribution([]);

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
      setDistributionError(t("errors.fetchDistribution"));
    } finally {
      setIsLoadingDistribution(false);
    }
  }, [
    condominiumId,
    formData.ordinaryAnnualAmount,
    formData.installments,
    formData.reserveFundPercentage,
    formData.distributionMethod,
    t,
  ]);

  // ---------------------------------------------------------------------------
  // Step navigation
  // ---------------------------------------------------------------------------

  const handleNext = useCallback(async () => {
    if (currentStep === 0) {
      if (!validateStep1()) return;
      setCurrentStep(1);
    } else if (currentStep === 1) {
      if (!validateStep2()) return;
      // Always fetch distribution when leaving step 2 — needed for preview (step 3)
      // and for the distribution table shown in the review step.
      setCurrentStep(2);
      fetchDistribution();
    } else {
      setCurrentStep((prev) => Math.min(prev + 1, STEPS.length - 1));
    }
  }, [
    currentStep,
    validateStep1,
    validateStep2,
    fetchDistribution,
    STEPS.length,
  ]);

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
        formData.reserveFundPercentage !== ""
          ? parseFloat(formData.reserveFundPercentage)
          : null,
      notes: formData.notes.trim() || null,
    };

    try {
      if (isEditMode && existingBudget) {
        const result = await updateBudgetDraftAction(
          existingBudget.id,
          sharedPayload,
        );
        if (result.success) {
          router.push(`/financial/budgets/${existingBudget.id}`);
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
          router.push(`/financial/budgets/${budgetId}`);
        } else {
          setSubmitError(result.error);
        }
      }
    } catch {
      setSubmitError(t("errors.saveDraft"));
    } finally {
      setIsSubmitting(false);
    }
  }, [formData, isEditMode, existingBudget, router, t, categoryDrafts]);

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className="flex flex-col h-full">
      <PageHeader title={isEditMode ? t("editTitle") : t("title")} />

      <StepIndicator
        currentStep={currentStep}
        totalSteps={STEPS.length}
        t={t}
      />

      <div className="flex-1">
        {STEPS[currentStep] === "budget" && (
          <>
            <StepBudgetSetup
              formData={formData}
              errors={errors}
              onChange={handleChange}
              t={t}
            />
            {!isEditMode && (
              <div className="mt-4">
                <StepPlannedExpenses
                  categories={categoryDrafts}
                  budgetTotal={parseFloat(formData.ordinaryAnnualAmount) || 0}
                  condominiumId={condominiumId}
                  fiscalYear={
                    parseInt(formData.fiscalYear, 10) || currentYear + 1
                  }
                  onCategoriesChange={setCategoryDrafts}
                  t={t}
                  tCat={tCat}
                />
              </div>
            )}
          </>
        )}

        {STEPS[currentStep] === "distribution" && (
          <StepDistributionAndCollection
            formData={formData}
            errors={errors}
            onChange={handleChange}
            t={t}
          />
        )}

        {STEPS[currentStep] === "preview" && (
          <StepDistributionPreview
            distribution={distribution}
            inactiveCount={inactiveCount}
            isLoading={isLoadingDistribution}
            error={distributionError}
            t={t}
          />
        )}

        {STEPS[currentStep] === "review" && (
          <StepReview
            formData={formData}
            distribution={distribution}
            inactiveCount={inactiveCount}
            isLoadingDistribution={isLoadingDistribution}
            distributionError={distributionError}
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
              onClick={() => router.push("/financial/budgets")}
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
            <Button onClick={handleNext} disabled={isLoadingDistribution}>
              {t("next")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
