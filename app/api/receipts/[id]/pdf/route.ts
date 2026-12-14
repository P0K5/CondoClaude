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

import { getTranslations } from "next-intl/server";
import { getServerSession } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { getPaymentById } from "@/services/payment.service";
import { describeCharge } from "@/lib/charge-description";
import {
  ReceiptPDF,
  type ReceiptPDFProps,
} from "@/components/pdf/receipt-template";
import React from "react";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * `@react-pdf/renderer` ships ESM-only (`"type": "module"`, no CJS build).
 * Next.js treats it as a server-external package (see the default list in
 * `node_modules/next/dist/lib/server-external-packages.jsonc`) and expects
 * `require()`, but `require()`-ing an ESM-only package is unsafe — it broke
 * both `next dev` and the PDF export routes (#298). A dynamic `import()`
 * works for both ESM and CJS and is cached by Node after the first call.
 *
 * `renderToStream`'s real type takes `ReactElement<DocumentProps>` (a
 * literal `<Document>` element), but the call site below passes
 * `React.createElement(ReceiptPDF, props)` — a wrapper that renders a
 * `<Document>` at its root but has no property in common with
 * `DocumentProps`, which TypeScript's weak-type check rejects outright (not
 * just a mismatch — these specific two types can never satisfy each other
 * without a cast on one side). The `require()` call this replaces sidestepped
 * that the same way: its result is untyped (`any`), and `any` always allows
 * a single, direct cast to whatever shape the caller needs. `import()`,
 * unlike `require()`, is fully typed, so `any` is restored explicitly here
 * to keep that same single-cast shape instead of fighting the weak-type
 * check with a second, unrelated assertion.
 */
async function loadRenderToStream(): Promise<
  (doc: unknown) => Promise<NodeJS.ReadableStream>
> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mod: any = await import("@react-pdf/renderer");
  return mod.renderToStream as (doc: unknown) => Promise<NodeJS.ReadableStream>;
}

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

  // This route isn't covered by the next-intl middleware (API paths are
  // excluded — see middleware.ts), so there's no request-scoped locale to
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

  // 6. Stream the PDF
  const element = React.createElement(ReceiptPDF, props);
  const renderToStream = await loadRenderToStream();
  const stream = await renderToStream(element);

  return new Response(stream as unknown as ReadableStream, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${payment.receiptNumber}.pdf"`,
    },
  });
}
