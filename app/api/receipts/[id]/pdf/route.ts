/**
 * GET /api/receipts/[id]/pdf
 *
 * Returns a streaming PDF receipt for the given payment ID.
 *
 * Auth rules:
 *   - ADMIN: may access any receipt within their condominium
 *   - OWNER: may only access receipts belonging to their own unit(s)
 *   - All others / unauthenticated: 401
 *
 * Response:
 *   200 + Content-Type: application/pdf  on success
 *   401 if not authenticated
 *   403 if the caller is not authorised for this receipt
 *   404 if the payment does not exist
 */

import React from "react";
import { getTranslations } from "next-intl/server";
import { getServerSession } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { getPaymentById } from "@/services/payment.service";
import { describeCharge } from "@/lib/charge-description";
import {
  ReceiptPDF,
  type ReceiptPDFProps,
} from "@/components/pdf/receipt-template";
// `@react-pdf/renderer` ships ESM-only ("type": "module", no CJS build), so
// require()-ing it (the bug fixed by #298) threw in Next's module loader. A
// plain static import is correct here — `@/components/pdf/receipt-template`
// and `services/email.service.ts` already import this package the same way
// for the receipt-email PDF path, and that's never hit this bug because it's
// reached through a Server Action, not a Route Handler, so it was never
// routed through `require()` in the first place.
import { renderToStream, type DocumentProps } from "@react-pdf/renderer";

const METHOD_LABELS: Record<string, string> = {
  TRANSFER: "Transferência Bancária / Bank Transfer",
  MBWAY: "MB WAY",
  CASH: "Numerário / Cash",
  CHECK: "Cheque / Check",
  OTHER: "Outro / Other",
};

/**
 * Format a monetary amount in European (Portuguese) style.
 * e.g. 900.50 → "€ 900,50"
 */
function formatAmount(
  amount: { toString(): string } | number | string,
): string {
  return new Intl.NumberFormat("pt-PT", {
    style: "currency",
    currency: "EUR",
  }).format(Number(amount.toString()));
}

/**
 * Format a date in Portuguese long form.
 * e.g. new Date('2026-03-22') → "22 de março de 2026"
 */
function formatDateLong(date: Date): string {
  return date.toLocaleDateString("pt-PT", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/**
 * Format a date as DD/MM/YYYY.
 * e.g. new Date('2026-03-22') → "22/03/2026"
 */
function formatDateShort(date: Date): string {
  return date.toLocaleDateString("pt-PT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

/**
 * Format a quota period start date as "Mon YYYY".
 * e.g. new Date('2026-03-01') → "Mar 2026"
 */
function formatPeriod(date: Date): string {
  return date.toLocaleDateString("pt-PT", {
    month: "short",
    year: "numeric",
  });
}

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  // 1. Auth check
  const session = await getServerSession();

  if (!session?.user?.id || !session.user.role) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { id } = await params;
  const callerRole = session.user.role;
  const callerId = session.user.id;

  // 2. Fetch payment with all related data
  const payment = await getPaymentById(prisma, id);

  if (!payment) {
    return new Response(JSON.stringify({ error: "Receipt not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }

  // 3. Authorisation — OWNER may only access their own unit's receipts
  if (callerRole === "OWNER") {
    const ownerId = payment.unit?.currentOwner?.id;
    if (ownerId !== callerId) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      });
    }
  } else if (callerRole !== "ADMIN") {
    // TENANT, VIEWER, etc. are not permitted
    return new Response(JSON.stringify({ error: "Forbidden" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }

  // 4. Fetch condominium data (needed for the header)
  const condominium = await prisma.condominium.findUnique({
    where: { id: payment.condominiumId },
    select: { name: true, address: true, nif: true },
  });

  if (!condominium) {
    return new Response(JSON.stringify({ error: "Condominium not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }

  // 5. Fetch ALL payments sharing this receipt number to build complete line items.
  // A single receipt (REC-YYYY-NNNN) covers multiple Payment records when multiple
  // charges were allocated in one transaction (see architecture in #48).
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

  // This route isn't covered by the next-intl proxy/middleware (API paths
  // are excluded — see src/proxy.ts), so there's no request-scoped locale to
  // read; the rest of this PDF is already Portuguese-first (bilingual labels,
  // pt-PT date formatting), so default to 'pt' here too.
  const tCharge = await getTranslations({
    locale: "pt",
    namespace: "payments.charge",
  });

  const charges: ReceiptPDFProps["charges"] = allPaymentsForReceipt.map((p) => {
    const q = p.charge?.quota;
    const period = q?.periodStart ? formatPeriod(new Date(q.periodStart)) : "";
    return {
      description: describeCharge(p.charge, tCharge),
      period,
      amount: formatAmount(p.amount),
    };
  });

  const receiptTotal = allPaymentsForReceipt.reduce(
    (sum, p) => sum + Number(p.amount.toString()),
    0,
  );

  const owner = payment.unit?.currentOwner;

  const props: ReceiptPDFProps = {
    receiptNumber: payment.receiptNumber,
    condominiumName: condominium.name,
    condominiumAddress: condominium.address,
    condominiumNif: condominium.nif ?? undefined,
    unitIdentifier: payment.unit?.identifier ?? "",
    ownerName: owner?.name ?? "",
    ownerNif: owner?.nif ?? undefined,
    charges,
    totalAmount: formatAmount(receiptTotal),
    paymentMethod: METHOD_LABELS[payment.method] ?? payment.method,
    paymentDate: formatDateLong(new Date(payment.paymentDate)),
    registeredBy: payment.registeredBy?.name ?? "",
    emissionDate: formatDateShort(new Date()),
  };

  // 6. Stream the PDF via React.createElement, as with any other component.
  // `ReceiptPDF` already declares its return type as
  // React.ReactElement<DocumentProps> (it renders a <Document> at its
  // root), but React.createElement's own signature ties its return type to
  // the component's *props* type, not its return type, so TypeScript infers
  // ReactElement<ReceiptPDFProps> here instead. The single cast below
  // restores the component's real, already-declared return type — it does
  // not widen through `unknown` or hide anything renderToStream wouldn't
  // accept anyway.
  const element = React.createElement(
    ReceiptPDF,
    props,
  ) as React.ReactElement<DocumentProps>;
  const stream = await renderToStream(element);

  return new Response(stream as unknown as ReadableStream, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${payment.receiptNumber}.pdf"`,
    },
  });
}
