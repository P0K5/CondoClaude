"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/src/navigation";
import {
  FileDown,
  Mail,
  Landmark,
  Smartphone,
  Banknote,
  FileCheck,
  MoreHorizontal,
} from "lucide-react";
import type {
  SerializedPaymentWithDetails,
  SerializedPaymentWithCharge,
} from "@/services/payment.service";
import { describeCharge } from "@/lib/charge-description";
import { resendReceiptAction } from "../actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Prisma } from "@prisma/client";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface AuditLogWithUser {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  userId: string | null;
  timestamp: Date;
  details: Prisma.JsonValue;
  condominiumId: string;
  user: {
    name: string | null;
    email: string | null;
  } | null;
}

/** Shape of the `AuditLog.details` JSON blob for receipt-related actions. */
interface AuditLogDetails {
  receiptNumber?: string;
  email?: string;
  error?: string;
}

/** Narrow `AuditLog.details` (Prisma JsonValue) to the shape we read from it. */
function parseAuditDetails(details: Prisma.JsonValue): AuditLogDetails {
  if (details && typeof details === "object" && !Array.isArray(details)) {
    return details as AuditLogDetails;
  }
  return {};
}

interface PaymentDetailClientProps {
  payment: SerializedPaymentWithDetails;
  allPaymentsForReceipt: SerializedPaymentWithCharge[];
  auditLogs: AuditLogWithUser[];
}

// ---------------------------------------------------------------------------
// Helper functions
// ---------------------------------------------------------------------------

function formatCurrency(
  amount: string | number | { toString(): string },
): string {
  return Number(amount).toLocaleString("pt-PT", {
    style: "currency",
    currency: "EUR",
  });
}

function formatDate(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleDateString("pt-PT");
}

function formatDateTime(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const dateStr = d.toLocaleDateString("pt-PT");
  const timeStr = d.toLocaleTimeString("pt-PT", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${dateStr} ${timeStr}`;
}

function getPaymentMethodIcon(method: string) {
  switch (method) {
    case "TRANSFER":
      return <Landmark size={16} />;
    case "MBWAY":
      return <Smartphone size={16} />;
    case "CASH":
      return <Banknote size={16} />;
    case "CHECK":
      return <FileCheck size={16} />;
    default:
      return <MoreHorizontal size={16} />;
  }
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function PaymentDetailClient({
  payment,
  allPaymentsForReceipt,
  auditLogs,
}: PaymentDetailClientProps) {
  const t = useTranslations("payments.detail");
  const tCommon = useTranslations("common.buttons");
  const tMethods = useTranslations("payments.methods");
  const tCharge = useTranslations("payments.charge");

  const [resendLoading, setResendLoading] = useState(false);
  const [resendMessage, setResendMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // ---------------------------------------------------------------------------
  // Handlers
  // ---------------------------------------------------------------------------

  const handleResendEmail = async () => {
    setResendLoading(true);
    setResendMessage(null);
    try {
      const result = await resendReceiptAction({ paymentId: payment.id });
      if (result.success) {
        setResendMessage({
          type: "success",
          text: "Receipt email resent successfully.",
        });
      } else {
        setResendMessage({
          type: "error",
          text: result.error ?? "Failed to resend receipt email.",
        });
      }
    } catch {
      setResendMessage({
        type: "error",
        text: "An unexpected error occurred.",
      });
    } finally {
      setResendLoading(false);
    }
  };

  // Receipt total = sum of all payment allocations sharing this receipt number
  const receiptTotal = allPaymentsForReceipt.reduce(
    (sum, p) => sum + Number(p.amount),
    0,
  );

  // Calculate if this is a full or partial charge
  const getChargeLabel = (
    chargeAmount: number | string,
    paymentAmount: number | string,
  ): { label: string; amount?: string } => {
    const chargeNum = Number(chargeAmount);
    const paymentNum = Number(paymentAmount);
    if (chargeNum === paymentNum) {
      return { label: t("chargeCovered.full") };
    }
    return {
      label: t("chargeCovered.partial"),
      amount: `${formatCurrency(paymentNum)} ${t("chargeCovered.of")} ${formatCurrency(chargeNum)}`,
    };
  };

  // Format audit log descriptions
  const formatAuditDescription = (auditLog: AuditLogWithUser): string => {
    const action = auditLog.action;
    const user =
      auditLog.userId === null
        ? t("auditTrail.systemAction")
        : auditLog.user?.name || auditLog.user?.email || t("unknownUser");

    switch (action) {
      case "PAYMENT_REGISTERED":
        return t("auditTrail.paymentRegistered", { user });
      case "RECEIPT_GENERATED":
        const details = parseAuditDetails(auditLog.details);
        const receiptNum = details.receiptNumber || payment.receiptNumber;
        return t("auditTrail.receiptGenerated", { number: receiptNum });
      case "RECEIPT_EMAILED":
        const emailDetails = parseAuditDetails(auditLog.details);
        const email =
          emailDetails.email || auditLog.user?.email || t("unknownUser");
        return t("auditTrail.receiptEmailed", { email });
      case "RECEIPT_EMAIL_FAILED":
        const errorDetails = parseAuditDetails(auditLog.details);
        const error = errorDetails.error || t("unknownError");
        return t("auditTrail.emailFailed", { error });
      default:
        return `${action}: ${user}`;
    }
  };

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className="flex flex-col h-full gap-6">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-muted-foreground">
        <span>{t("breadcrumb.financial")}</span>
        <span>/</span>
        <Link href="/financial/payments" className="hover:text-foreground">
          {t("breadcrumb.payments")}
        </Link>
        <span>/</span>
        <span className="text-foreground font-medium font-mono">
          {payment.receiptNumber}
        </span>
      </nav>

      {/* Payment Details Card */}
      <Card>
        <CardHeader>
          <CardTitle>{t("card.title")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Receipt Number */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-6">
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase">
                {t("card.receiptNumber")}
              </p>
              <p className="font-mono text-lg font-semibold mt-1">
                {payment.receiptNumber}
              </p>
            </div>

            {/* Unit */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase">
                {t("card.unit")}
              </p>
              <p className="text-sm mt-1">
                {payment.unit.identifier} —{" "}
                {payment.unit.currentOwner?.name || "—"}
              </p>
            </div>

            {/* Amount */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase">
                {t("card.amount")}
              </p>
              <p className="text-lg font-semibold mt-1">
                {formatCurrency(receiptTotal)}
              </p>
            </div>

            {/* Payment Method */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase">
                {t("card.method")}
              </p>
              <div className="flex items-center gap-2 mt-1">
                {getPaymentMethodIcon(payment.method)}
                <span className="text-sm">{tMethods(payment.method)}</span>
              </div>
            </div>

            {/* Reference (if present) */}
            {payment.reference && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase">
                  {t("card.reference")}
                </p>
                <p className="text-sm mt-1">{payment.reference}</p>
              </div>
            )}

            {/* Payment Date */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase">
                {t("card.paymentDate")}
              </p>
              <p className="text-sm mt-1">{formatDate(payment.paymentDate)}</p>
            </div>

            {/* Registered By */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase">
                {t("card.registeredBy")}
              </p>
              <p className="text-sm mt-1">
                {payment.registeredBy.name || payment.registeredBy.email},{" "}
                {formatDateTime(payment.createdAt)}
              </p>
            </div>
          </div>

          {/* Charges Covered Section */}
          <div className="border-t pt-6">
            <h3 className="font-semibold mb-4">{t("chargeCovered.title")}</h3>
            <div className="space-y-3">
              {allPaymentsForReceipt.map((p) => {
                const chargeLabel = getChargeLabel(
                  Number(p.charge.amount),
                  Number(p.amount),
                );
                return (
                  <div
                    key={p.id}
                    className="flex items-start justify-between p-3 rounded-lg bg-muted/50"
                  >
                    <div className="flex-1">
                      <p className="font-medium text-sm">
                        {describeCharge(p.charge, tCharge)}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {p.charge.quota?.periodStart
                          ? `${t("chargeCovered.period")}: ${formatDate(p.charge.quota.periodStart)} – ${formatDate(p.charge.quota.periodEnd)}`
                          : ""}
                      </p>
                    </div>
                    <div className="text-right ml-4">
                      <p className="font-semibold text-sm">
                        {formatCurrency(p.amount)}
                      </p>
                      <p
                        className={`text-xs mt-1 ${chargeLabel.label === t("chargeCovered.full") ? "text-status-success" : "text-status-warning"}`}
                      >
                        {chargeLabel.label}
                      </p>
                      {chargeLabel.amount && (
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {chargeLabel.amount}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="border-t pt-6 flex gap-3">
            <a
              href={`/api/receipts/${payment.id}/pdf`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Button variant="outline" size="sm">
                <FileDown size={16} className="mr-2" />
                {t("actions.downloadReceipt")}
              </Button>
            </a>
            <Button
              variant="outline"
              size="sm"
              onClick={handleResendEmail}
              disabled={resendLoading}
            >
              <Mail size={16} className="mr-2" />
              {t("actions.resendEmail")}
            </Button>
          </div>

          {/* Resend Message */}
          {resendMessage && (
            <div
              className={`p-3 rounded-lg text-sm ${
                resendMessage.type === "success"
                  ? "bg-status-success/10 text-status-success"
                  : "bg-status-danger/10 text-status-danger"
              }`}
            >
              {resendMessage.text}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Audit Trail */}
      <Card>
        <CardHeader>
          <CardTitle>{t("auditTrail.title")}</CardTitle>
        </CardHeader>
        <CardContent>
          {auditLogs.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("auditTrail.empty")}
            </p>
          ) : (
            <dl className="space-y-4">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex gap-4 pb-4 border-b last:border-b-0 last:pb-0"
                >
                  <dt className="font-mono text-xs text-muted-foreground shrink-0">
                    {formatDateTime(log.timestamp)}
                  </dt>
                  <dd className="text-sm">{formatAuditDescription(log)}</dd>
                </div>
              ))}
            </dl>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
