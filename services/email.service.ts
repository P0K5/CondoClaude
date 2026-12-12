import React from "react";
import { Resend } from "resend";
import { getTranslations } from "next-intl/server";
import type { PrismaClient, AuditAction } from "@prisma/client";
import { renderReceiptToBuffer } from "@/components/pdf/receipt-template";
import { ReceiptEmail } from "@/components/emails/receipt-email";
import { describeCharge } from "@/lib/charge-description";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SendReceiptEmailResult {
  success: boolean;
  error?: string;
}

// ---------------------------------------------------------------------------
// sendReceiptEmail — send receipt email for a payment
// ---------------------------------------------------------------------------

/**
 * Send a receipt email for a payment to the unit owner.
 * Fetches payment details, generates PDF, and sends via Resend.
 * Writes AuditLog entry with status (RECEIPT_EMAILED or RECEIPT_EMAIL_FAILED).
 * Updates receiptSentAt on success.
 *
 * Non-blocking: if email fails, the payment remains saved with a log entry.
 */
export async function sendReceiptEmail(
  prisma: PrismaClient,
  paymentId: string,
  locale: "pt" | "en" = "pt",
): Promise<SendReceiptEmailResult> {
  try {
    // 1. Fetch payment with all required relations
    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: {
        unit: {
          include: {
            currentOwner: true,
            condominium: true,
          },
        },
        charge: {
          include: {
            quota: true,
          },
        },
        registeredBy: true,
      },
    });

    if (!payment) {
      throw new Error(`Payment not found: ${paymentId}`);
    }

    // 2. Check if owner has email
    const ownerEmail = payment.unit.currentOwner?.email;
    if (!ownerEmail) {
      // Log warning to AuditLog
      await prisma.auditLog.create({
        data: {
          action: "RECEIPT_EMAIL_FAILED" as AuditAction,
          entityType: "Payment",
          entityId: payment.receiptNumber,
          userId: payment.registeredById,
          condominiumId: payment.condominiumId,
          details: {
            reason: "No email found for unit owner",
            paymentId: payment.id,
            receiptNumber: payment.receiptNumber,
          },
        },
      });
      return { success: false, error: "No email found for unit owner" };
    }

    // 3. Fetch all payments sharing this receipt number (multi-charge support)
    // `charge.parentCharge.quota` lets quota-less charges (penalty/adjustment)
    // fall back to a meaningful description (see lib/charge-description.ts, #263).
    const allPaymentsForReceipt = await prisma.payment.findMany({
      where: {
        receiptNumber: payment.receiptNumber,
        condominiumId: payment.condominiumId,
      },
      include: {
        charge: {
          include: {
            quota: true,
            parentCharge: {
              include: { quota: { select: { description: true } } },
            },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    // 4. Generate PDF buffer
    const condominiumName = payment.unit.condominium?.name || "Condominium";
    const condominiumAddress = payment.unit.condominium?.address || "";
    const condominiumNif = payment.unit.condominium?.nif || undefined;

    const tCharge = await getTranslations({
      locale,
      namespace: "payments.charge",
    });
    const receiptCharges = allPaymentsForReceipt.map((p) => ({
      description: describeCharge(p.charge, tCharge),
      period: "",
      amount: `€ ${Number(p.amount).toFixed(2).replace(".", ",")}`,
    }));
    const receiptTotal = allPaymentsForReceipt.reduce(
      (sum, p) => sum + Number(p.amount),
      0,
    );

    const pdfBuffer = await renderReceiptToBuffer({
      receiptNumber: payment.receiptNumber,
      condominiumName,
      condominiumAddress,
      condominiumNif,
      unitIdentifier: payment.unit.identifier,
      ownerName: payment.unit.currentOwner?.name || "Unit Owner",
      ownerNif: payment.unit.currentOwner?.nif || undefined,
      charges: receiptCharges,
      totalAmount: `€ ${receiptTotal.toFixed(2).replace(".", ",")}`,
      paymentMethod: payment.method,
      paymentDate: formatDatePT(payment.paymentDate),
      registeredBy: payment.registeredBy?.name || "Admin",
      emissionDate: formatDateShort(new Date()),
    });

    // 5. Prepare email
    const resend = new Resend(process.env.RESEND_API_KEY);
    const subjectLine =
      locale === "pt"
        ? `[${condominiumName}] Recibo ${payment.receiptNumber}`
        : `[${condominiumName}] Receipt ${payment.receiptNumber}`;

    // 6. Send email via Resend
    const emailResult = await resend.emails.send({
      from: "receipts@condoclaude.com",
      to: [ownerEmail],
      subject: subjectLine,
      react: React.createElement(ReceiptEmail, {
        locale,
        condominiumName,
        amount: payment.amount.toFixed(2),
        paymentDate: formatDateShort(payment.paymentDate),
        receiptNumber: payment.receiptNumber,
      }),
      attachments: [
        {
          filename: `${payment.receiptNumber}.pdf`,
          content: pdfBuffer,
        },
      ],
    });

    if (emailResult.error) {
      throw new Error(emailResult.error.message);
    }

    // 7. Update receiptSentAt on all payments with the same receipt number
    await prisma.payment.updateMany({
      where: {
        receiptNumber: payment.receiptNumber,
        condominiumId: payment.condominiumId,
      },
      data: {
        receiptSentAt: new Date(),
      },
    });

    // 8. Write success AuditLog entry
    await prisma.auditLog.create({
      data: {
        action: "RECEIPT_EMAILED" as AuditAction,
        entityType: "Payment",
        entityId: payment.receiptNumber,
        userId: payment.registeredById,
        condominiumId: payment.condominiumId,
        details: {
          recipientEmail: ownerEmail,
          paymentId: payment.id,
          receiptNumber: payment.receiptNumber,
        },
      },
    });

    return { success: true };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : "Unknown error";

    // Log failure to AuditLog
    try {
      const payment = await prisma.payment.findUnique({
        where: { id: paymentId },
        select: {
          id: true,
          registeredById: true,
          condominiumId: true,
          receiptNumber: true,
        },
      });

      if (payment) {
        await prisma.auditLog.create({
          data: {
            action: "RECEIPT_EMAIL_FAILED" as AuditAction,
            entityType: "Payment",
            entityId: payment.receiptNumber,
            userId: payment.registeredById,
            condominiumId: payment.condominiumId,
            details: {
              error: errorMessage,
              paymentId: payment.id,
              receiptNumber: payment.receiptNumber,
            },
          },
        });
      }
    } catch {
      // Fail silently — logging the error already failed
    }

    return { success: false, error: errorMessage };
  }
}

// ---------------------------------------------------------------------------
// resendReceiptEmail — resend receipt email (updates receiptSentAt)
// ---------------------------------------------------------------------------

/**
 * Resend a receipt email for a payment, updating receiptSentAt even if already sent.
 * Same logic as sendReceiptEmail but explicitly for manual resend action.
 */
export async function resendReceiptEmail(
  prisma: PrismaClient,
  paymentId: string,
  locale: "pt" | "en" = "pt",
): Promise<SendReceiptEmailResult> {
  // For resend, we use the same logic as sendReceiptEmail
  // The key difference is intentional: we ALWAYS update receiptSentAt on success
  return sendReceiptEmail(prisma, paymentId, locale);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatDatePT(date: Date): string {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

function formatDateShort(date: Date): string {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}
