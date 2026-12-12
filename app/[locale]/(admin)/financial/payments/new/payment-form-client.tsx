"use client";

import { useState, useEffect, useCallback, useTransition, useId } from "react";
import { useRouter } from "@/src/navigation";
import {
  Landmark,
  Smartphone,
  Banknote,
  FileCheck,
  MoreHorizontal,
} from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { UnitForPayment, ChargeForForm } from "../actions";
import {
  getOutstandingChargesForFormAction,
  registerPaymentAction,
} from "../actions";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type PaymentMethod = "TRANSFER" | "MBWAY" | "CASH" | "CHECK" | "OTHER";

interface PaymentFormClientProps {
  condominiumId: string;
  initialUnits: UnitForPayment[];
  preselectedUnitId?: string;
  preselectedChargeId?: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const PAYMENT_METHODS: {
  value: PaymentMethod;
  label: string;
  Icon: React.ElementType;
}[] = [
  { value: "TRANSFER", label: "Bank Transfer", Icon: Landmark },
  { value: "MBWAY", label: "MB WAY", Icon: Smartphone },
  { value: "CASH", label: "Cash", Icon: Banknote },
  { value: "CHECK", label: "Check", Icon: FileCheck },
  { value: "OTHER", label: "Other", Icon: MoreHorizontal },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const fmt = (v: number | string) =>
  new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" }).format(
    Number(v),
  );

function formatDate(isoString: string): string {
  return new Date(isoString).toLocaleDateString("pt-PT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function todayString(): string {
  return new Date().toISOString().split("T")[0] ?? "";
}

// ---------------------------------------------------------------------------
// Amount validation helper
// ---------------------------------------------------------------------------

type AmountValidationState = "match" | "partial" | "over" | "empty";

function getAmountValidation(
  amount: string,
  selectedTotal: number,
): AmountValidationState {
  const val = Number(amount);
  if (!amount || isNaN(val) || val <= 0) return "empty";
  if (Math.abs(val - selectedTotal) < 0.005) return "match";
  if (val < selectedTotal) return "partial";
  return "over";
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function PaymentFormClient({
  condominiumId,
  initialUnits,
  preselectedUnitId,
  preselectedChargeId,
}: PaymentFormClientProps) {
  const router = useRouter();
  const amountHelpId = useId();
  const [isPending, startTransition] = useTransition();

  // ---- Section 1: Unit selection ----
  const [unitSearch, setUnitSearch] = useState("");
  const [showAllUnits, setShowAllUnits] = useState(false);
  const [selectedUnitId, setSelectedUnitId] = useState(preselectedUnitId ?? "");

  // ---- Section 2: Outstanding charges ----
  const [charges, setCharges] = useState<ChargeForForm[]>([]);
  const [loadingCharges, setLoadingCharges] = useState(false);
  const [chargesError, setChargesError] = useState<string | null>(null);
  const [selectedChargeIds, setSelectedChargeIds] = useState<Set<string>>(
    new Set(),
  );

  // ---- Section 3: Payment details ----
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("TRANSFER");
  const [reference, setReference] = useState("");
  const [paymentDate, setPaymentDate] = useState(todayString());
  const [notes, setNotes] = useState("");

  // ---- Form feedback ----
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // ---- Derived values ----
  const selectedUnit =
    initialUnits.find((u) => u.id === selectedUnitId) ?? null;

  const filteredUnits = initialUnits.filter((u) => {
    const matchesSearch =
      !unitSearch ||
      u.identifier.toLowerCase().includes(unitSearch.toLowerCase()) ||
      (u.ownerName ?? "").toLowerCase().includes(unitSearch.toLowerCase());
    const matchesFilter = showAllUnits || u.hasOutstandingCharges;
    return matchesSearch && matchesFilter;
  });

  const selectedTotal = charges
    .filter((c) => selectedChargeIds.has(c.id))
    .reduce((sum, c) => sum + (c.amount - c.paidAmount), 0);

  const amountValidation = getAmountValidation(amount, selectedTotal);

  // ---- Load charges when unit changes ----
  const loadCharges = useCallback(
    async (unitId: string) => {
      if (!unitId) {
        setCharges([]);
        setSelectedChargeIds(new Set());
        setChargesError(null);
        return;
      }
      setLoadingCharges(true);
      setChargesError(null);
      try {
        const result = await getOutstandingChargesForFormAction(unitId);
        if (result.success) {
          setCharges(result.data);
          // Pre-check all charges by default, or specific charge from query param
          if (
            preselectedChargeId &&
            result.data.some((c) => c.id === preselectedChargeId)
          ) {
            setSelectedChargeIds(new Set([preselectedChargeId]));
          } else {
            setSelectedChargeIds(new Set(result.data.map((c) => c.id)));
          }
        } else {
          setChargesError(result.error);
          setCharges([]);
        }
      } catch {
        setChargesError("Failed to load outstanding charges.");
        setCharges([]);
      } finally {
        setLoadingCharges(false);
      }
    },
    [preselectedChargeId],
  );

  // ---- Initial load for preselected unit ----
  useEffect(() => {
    if (preselectedUnitId) {
      loadCharges(preselectedUnitId);
    }
  }, [preselectedUnitId, loadCharges]);

  // ---- Sync amount when selected charges change ----
  useEffect(() => {
    if (selectedChargeIds.size > 0) {
      const total = charges
        .filter((c) => selectedChargeIds.has(c.id))
        .reduce((sum, c) => sum + (c.amount - c.paidAmount), 0);
      setAmount(total.toFixed(2));
    } else {
      setAmount("");
    }
  }, [selectedChargeIds, charges]);

  // ---- Handlers ----

  function handleUnitChange(unitId: string) {
    setSelectedUnitId(unitId);
    setAmount("");
    setSubmitError(null);
    loadCharges(unitId);
  }

  function handleChargeToggle(chargeId: string) {
    setSelectedChargeIds((prev) => {
      const next = new Set(prev);
      if (next.has(chargeId)) {
        next.delete(chargeId);
      } else {
        next.add(chargeId);
      }
      return next;
    });
  }

  function handleSubmit() {
    setSubmitError(null);
    setSuccessMessage(null);

    if (!selectedUnitId) {
      setSubmitError("Please select a unit.");
      return;
    }
    if (selectedChargeIds.size === 0) {
      setSubmitError("Please select at least one charge.");
      return;
    }
    if (!amount || Number(amount) <= 0) {
      setSubmitError("Please enter a valid amount.");
      return;
    }
    if (!paymentDate) {
      setSubmitError("Please enter a payment date.");
      return;
    }

    startTransition(async () => {
      const result = await registerPaymentAction({
        condominiumId,
        unitId: selectedUnitId,
        amount: Number(amount),
        method,
        reference: reference || null,
        paymentDate: new Date(paymentDate),
        chargeIds: Array.from(selectedChargeIds),
        notes: notes || null,
      });

      if (result.success) {
        setSuccessMessage(
          `Payment registered. Receipt ${result.data.receiptNumber} created.`,
        );
        setTimeout(() => {
          router.push("/financial/payments");
        }, 1500);
      } else {
        setSubmitError(result.error);
      }
    });
  }

  // ---- Amount validation helper text ----
  function renderAmountHelper() {
    if (!amount || selectedTotal === 0) return null;

    if (amountValidation === "match") {
      return (
        <p id={amountHelpId} className="text-sm text-status-success mt-1">
          &#10003; Matches selected charges
        </p>
      );
    }
    if (amountValidation === "partial") {
      return (
        <p id={amountHelpId} className="text-sm text-status-warning mt-1">
          Partial payment — {fmt(amount)} of {fmt(selectedTotal)}
        </p>
      );
    }
    if (amountValidation === "over") {
      return (
        <p id={amountHelpId} className="text-sm text-status-danger mt-1">
          &#9888; Amount exceeds outstanding balance ({fmt(selectedTotal)})
        </p>
      );
    }
    return null;
  }

  // ---- Render ----
  return (
    <div className="flex flex-col h-full">
      <PageHeader
        title="Register Payment"
        description="Record a payment from a unit owner"
      />

      <div className="space-y-6 py-6">
        {/* ------------------------------------------------------------------ */}
        {/* Section 1 — Select Unit                                             */}
        {/* ------------------------------------------------------------------ */}
        <Card>
          <CardContent className="p-6 space-y-4">
            <h2 className="text-base font-semibold text-foreground">
              1. Select Unit
            </h2>

            {/* Search input */}
            <div>
              <label
                htmlFor="unit-search"
                className="block text-sm font-medium text-foreground mb-1.5"
              >
                Search units
              </label>
              <Input
                id="unit-search"
                type="text"
                placeholder="Search by identifier or owner name..."
                value={unitSearch}
                onChange={(e) => setUnitSearch(e.target.value)}
              />
            </div>

            {/* Show all toggle */}
            <div className="flex items-center gap-2">
              <input
                id="show-all-units"
                type="checkbox"
                checked={showAllUnits}
                onChange={(e) => setShowAllUnits(e.target.checked)}
                className="h-4 w-4 rounded border-input text-primary focus:ring-primary"
              />
              <label
                htmlFor="show-all-units"
                className="text-sm text-muted-foreground cursor-pointer"
              >
                Show all units (including those without outstanding charges)
              </label>
            </div>

            {/* Unit select */}
            <div>
              <label
                htmlFor="unit-select"
                className="block text-sm font-medium text-foreground mb-1.5"
              >
                Unit *
              </label>
              <select
                id="unit-select"
                value={selectedUnitId}
                onChange={(e) => handleUnitChange(e.target.value)}
                className="w-full h-10 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
              >
                <option value="">Select a unit...</option>
                {filteredUnits.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.identifier}
                    {unit.ownerName ? ` — ${unit.ownerName}` : ""}
                    {!unit.hasOutstandingCharges
                      ? " (no outstanding charges)"
                      : ""}
                  </option>
                ))}
              </select>
              {filteredUnits.length === 0 && unitSearch && (
                <p className="text-sm text-muted-foreground mt-1">
                  No units match your search.
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* ------------------------------------------------------------------ */}
        {/* Section 2 — Outstanding Charges                                     */}
        {/* ------------------------------------------------------------------ */}
        <Card>
          <CardContent className="p-6 space-y-4">
            <h2 className="text-base font-semibold text-foreground">
              2. Outstanding Charges
            </h2>

            {!selectedUnitId && (
              <p className="text-sm text-muted-foreground">
                Select a unit to see its outstanding charges.
              </p>
            )}

            {selectedUnitId && loadingCharges && (
              <div className="space-y-3">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            )}

            {selectedUnitId && !loadingCharges && chargesError && (
              <p className="text-sm text-status-danger">{chargesError}</p>
            )}

            {selectedUnitId &&
              !loadingCharges &&
              !chargesError &&
              charges.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  No outstanding charges found for this unit.
                </p>
              )}

            {selectedUnitId && !loadingCharges && charges.length > 0 && (
              <>
                <div
                  className="space-y-2"
                  role="group"
                  aria-label="Outstanding charges"
                >
                  {charges.map((charge) => {
                    const outstanding = charge.amount - charge.paidAmount;
                    const isChecked = selectedChargeIds.has(charge.id);
                    const checkboxId = `charge-${charge.id}`;
                    const ariaLabel = `${charge.description}, ${fmt(outstanding)}, due ${formatDate(charge.dueDate)}, status ${charge.status}`;

                    return (
                      <div
                        key={charge.id}
                        className="flex items-center gap-3 p-3 rounded-md border border-border hover:bg-muted/50 transition-colors"
                      >
                        <input
                          id={checkboxId}
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleChargeToggle(charge.id)}
                          aria-label={ariaLabel}
                          className="h-4 w-4 rounded border-input text-primary focus:ring-primary flex-shrink-0"
                        />
                        <label
                          htmlFor={checkboxId}
                          className="flex-1 flex items-center justify-between gap-4 cursor-pointer"
                        >
                          <span className="text-sm font-medium text-foreground">
                            {charge.description}
                          </span>
                          <div className="flex items-center gap-3 flex-shrink-0">
                            <span className="text-sm font-mono tabular-nums text-foreground">
                              {fmt(outstanding)}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              Due {formatDate(charge.dueDate)}
                            </span>
                            <StatusBadge status={charge.status} size="sm" />
                          </div>
                        </label>
                      </div>
                    );
                  })}
                </div>

                <div className="flex justify-end pt-2 border-t border-border">
                  <span className="text-sm font-semibold text-foreground">
                    Selected total: {fmt(selectedTotal)}
                  </span>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* ------------------------------------------------------------------ */}
        {/* Section 3 — Payment Details                                         */}
        {/* ------------------------------------------------------------------ */}
        <Card>
          <CardContent className="p-6 space-y-5">
            <h2 className="text-base font-semibold text-foreground">
              3. Payment Details
            </h2>

            {/* Amount */}
            <div>
              <label
                htmlFor="amount"
                className="block text-sm font-medium text-foreground mb-1.5"
              >
                Amount *
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
                  &euro;
                </span>
                <Input
                  id="amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  className="pl-8"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  aria-describedby={amountHelpId}
                  placeholder="0.00"
                />
              </div>
              {renderAmountHelper()}
            </div>

            {/* Payment Method */}
            <div>
              <label
                htmlFor="payment-method"
                className="block text-sm font-medium text-foreground mb-1.5"
              >
                Payment Method *
              </label>
              <div className="relative">
                <select
                  id="payment-method"
                  value={method}
                  onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                  className="w-full h-10 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                >
                  {PAYMENT_METHODS.map(({ value, label }) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              {/* Icon indicator for selected method */}
              {(() => {
                const selected = PAYMENT_METHODS.find(
                  (m) => m.value === method,
                );
                if (!selected) return null;
                const { Icon, label } = selected;
                return (
                  <div className="flex items-center gap-1.5 mt-1.5 text-sm text-muted-foreground">
                    <Icon size={14} />
                    <span>{label} selected</span>
                  </div>
                );
              })()}
            </div>

            {/* Reference */}
            <div>
              <label
                htmlFor="reference"
                className="block text-sm font-medium text-foreground mb-1.5"
              >
                Reference{" "}
                <span className="text-muted-foreground font-normal">
                  (optional)
                </span>
              </label>
              <Input
                id="reference"
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="e.g. PT50 0035 0000 1234 5678 9012 3"
              />
            </div>

            {/* Payment Date */}
            <div>
              <label
                htmlFor="payment-date"
                className="block text-sm font-medium text-foreground mb-1.5"
              >
                Payment Date *
              </label>
              <Input
                id="payment-date"
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
              />
            </div>

            {/* Notes */}
            <div>
              <label
                htmlFor="notes"
                className="block text-sm font-medium text-foreground mb-1.5"
              >
                Notes{" "}
                <span className="text-muted-foreground font-normal">
                  (optional)
                </span>
              </label>
              <textarea
                id="notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Any additional notes..."
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 resize-none"
              />
            </div>
          </CardContent>
        </Card>

        {/* ------------------------------------------------------------------ */}
        {/* Receipt Preview                                                      */}
        {/* ------------------------------------------------------------------ */}
        <Card>
          <CardContent className="p-6 space-y-3">
            <h2 className="text-base font-semibold text-foreground">
              Receipt Preview
            </h2>
            <dl className="space-y-1">
              <div className="flex gap-2">
                <dt className="text-sm text-muted-foreground">Receipt:</dt>
                <dd className="text-sm font-medium text-foreground font-mono">
                  Will be assigned on registration
                </dd>
              </div>
              <div className="flex gap-2">
                <dt className="text-sm text-muted-foreground">
                  Will be sent to:
                </dt>
                <dd className="text-sm font-medium text-foreground">
                  {selectedUnit?.ownerEmail ?? "—"}
                </dd>
              </div>
            </dl>

            {/* Error message */}
            {submitError && (
              <div
                className="p-3 rounded-md bg-status-danger/10 border border-status-danger/30"
                role="alert"
              >
                <p className="text-sm text-status-danger">{submitError}</p>
              </div>
            )}

            {/* Success message */}
            {successMessage && (
              <div
                className="p-3 rounded-md bg-status-success/10 border border-status-success/30"
                role="status"
              >
                <p className="text-sm text-status-success">{successMessage}</p>
              </div>
            )}

            {/* Actions */}
            <div className="flex justify-end gap-3 pt-2 border-t border-border">
              <Button
                type="button"
                variant="outline"
                onClick={() => router.push("/financial/payments")}
                disabled={isPending}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleSubmit}
                disabled={
                  isPending ||
                  !selectedUnitId ||
                  selectedChargeIds.size === 0 ||
                  !amount ||
                  Number(amount) <= 0 ||
                  !paymentDate
                }
              >
                {isPending ? (
                  <span className="flex items-center gap-2">
                    <span
                      className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                      aria-hidden="true"
                    />
                    Registering...
                  </span>
                ) : (
                  "Register Payment"
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
