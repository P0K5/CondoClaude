"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "@/lib/auth/session";
import type { Prisma } from "@prisma/client";
import { describeCharge } from "@/lib/charge-description";
import {
  registerPayment,
  getPayments,
  getPaymentById,
  getOutstandingCharges,
  serializePaymentWithDetails,
} from "@/services/payment.service";
import { sendReceiptEmail, resendReceiptEmail } from "@/services/email.service";
import type {
  PaymentFilter,
  PaginationParams,
  RegisterPaymentResult,
  ChargeForAllocation,
  SerializedPaginatedPayments,
  SerializedPaymentWithDetails,
} from "@/services/payment.service";

// ---------------------------------------------------------------------------
// Serialized return types
// ---------------------------------------------------------------------------

// Serialized shape returned to the client (no Prisma.Decimal objects)
interface SerializedAllocationEntry {
  chargeId: string;
  allocated: string; // toFixed(2) string
  newStatus: string;
}

interface SerializedRegisterPaymentResult {
  receiptNumber: string;
  paymentIds: string[];
  allocations: SerializedAllocationEntry[];
  overpaymentAmount: string; // toFixed(2) string
  emailSent: boolean;
  emailError?: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Resolve the current session and assert the caller is an ADMIN.
 * Throws a plain Error if unauthorised.
 */
async function requireAdmin() {
  const session = await getServerSession();
  if (!session?.user?.role || session.user.role !== "ADMIN") {
    throw new Error("Unauthorised: ADMIN role required.");
  }
  return session.user;
}

// ---------------------------------------------------------------------------
// Action result type
// ---------------------------------------------------------------------------

export type ActionResult<T = void> =
  | { success: true; data: T }
  | { success: false; error: string };

// ---------------------------------------------------------------------------
// Zod schemas
// ---------------------------------------------------------------------------

const paymentMethodEnum = z.enum([
  "TRANSFER",
  "MBWAY",
  "CASH",
  "CHECK",
  "OTHER",
]);

const registerPaymentSchema = z.object({
  condominiumId: z.string().min(1, "Condominium ID is required"),
  unitId: z.string().min(1, "Unit ID is required"),
  amount: z.number().positive("Amount must be greater than 0"),
  method: paymentMethodEnum,
  reference: z.string().optional().nullable(),
  paymentDate: z.coerce.date(),
  chargeIds: z
    .array(z.string().min(1))
    .min(1, "At least one charge must be selected"),
  notes: z.string().optional().nullable(),
});

// ---------------------------------------------------------------------------
// registerPaymentAction
// ---------------------------------------------------------------------------

export async function registerPaymentAction(
  formData: z.infer<typeof registerPaymentSchema>,
): Promise<ActionResult<SerializedRegisterPaymentResult>> {
  try {
    const user = await requireAdmin();

    const parsed = registerPaymentSchema.safeParse(formData);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Validation error.",
      };
    }

    const result = await registerPayment(prisma, {
      condominiumId: parsed.data.condominiumId,
      unitId: parsed.data.unitId,
      amount: parsed.data.amount,
      method: parsed.data.method,
      reference: parsed.data.reference ?? null,
      paymentDate: parsed.data.paymentDate,
      registeredById: user.id,
      chargeIds: parsed.data.chargeIds,
      notes: parsed.data.notes ?? null,
    });

    // Attempt to send receipt email (non-blocking)
    let emailSent = false;
    let emailError: string | undefined = undefined;
    const firstPaymentId = result.paymentIds[0];

    if (firstPaymentId) {
      try {
        const emailResult = await sendReceiptEmail(
          prisma,
          firstPaymentId,
          "pt",
        );
        emailSent = emailResult.success;
        if (!emailResult.success) {
          emailError = emailResult.error;
        }
      } catch (emailErr) {
        emailError =
          emailErr instanceof Error ? emailErr.message : "Unknown error";
      }
    }

    revalidatePath("/financial/payments");
    revalidatePath("/financial/fees");

    return {
      success: true,
      data: {
        receiptNumber: result.receiptNumber,
        paymentIds: result.paymentIds,
        overpaymentAmount: result.overpaymentAmount.toFixed(2),
        allocations: result.allocations.map((a) => ({
          chargeId: a.chargeId,
          allocated: a.allocated.toFixed(2),
          newStatus: a.newStatus,
        })),
        emailSent,
        emailError,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// getPaymentsAction
// ---------------------------------------------------------------------------

export async function getPaymentsAction(
  condominiumId: string,
  filters?: PaymentFilter,
  pagination?: PaginationParams,
): Promise<ActionResult<SerializedPaginatedPayments>> {
  try {
    await requireAdmin();
    const result = await getPayments(
      prisma,
      condominiumId,
      filters,
      pagination,
    );
    return {
      success: true,
      data: {
        ...result,
        payments: result.payments.map(serializePaymentWithDetails),
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// getPaymentByIdAction
// ---------------------------------------------------------------------------

export async function getPaymentByIdAction(
  id: string,
): Promise<ActionResult<SerializedPaymentWithDetails | null>> {
  try {
    await requireAdmin();
    const payment = await getPaymentById(prisma, id);
    return {
      success: true,
      data: payment ? serializePaymentWithDetails(payment) : null,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// getOutstandingChargesAction
// ---------------------------------------------------------------------------

export async function getOutstandingChargesAction(
  unitId: string,
): Promise<ActionResult<ChargeForAllocation[]>> {
  try {
    await requireAdmin();
    const charges = await getOutstandingCharges(prisma, unitId);
    return { success: true, data: charges };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// resendReceiptAction
// ---------------------------------------------------------------------------

const resendReceiptSchema = z.object({
  paymentId: z.string().min(1, "Payment ID is required"),
});

export async function resendReceiptAction(
  formData: z.infer<typeof resendReceiptSchema>,
): Promise<ActionResult<{ receiptSentAt: string }>> {
  try {
    const user = await requireAdmin();

    const parsed = resendReceiptSchema.safeParse(formData);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Validation error.",
      };
    }

    // Resend the receipt email
    const emailResult = await resendReceiptEmail(
      prisma,
      parsed.data.paymentId,
      "pt",
    );
    if (!emailResult.success) {
      return {
        success: false,
        error: emailResult.error ?? "Failed to resend receipt email",
      };
    }

    // Fetch the updated payment to get receiptSentAt
    const payment = await prisma.payment.findUnique({
      where: { id: parsed.data.paymentId },
      select: { receiptSentAt: true },
    });

    if (!payment || !payment.receiptSentAt) {
      return {
        success: false,
        error: "Failed to retrieve receipt sent timestamp.",
      };
    }

    revalidatePath("/financial/payments");

    return {
      success: true,
      data: {
        receiptSentAt: payment.receiptSentAt.toISOString(),
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// getPaymentKPIsAction
// ---------------------------------------------------------------------------

export interface PaymentKPIs {
  thisMonth: {
    totalAmount: number;
    paymentCount: number;
  };
  outstanding: {
    totalAmount: number;
    chargeCount: number;
  };
  overdue: {
    totalAmount: number;
    chargeCount: number;
  };
}

export async function getPaymentKPIsAction(
  condominiumId: string,
): Promise<ActionResult<PaymentKPIs>> {
  try {
    await requireAdmin();

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);

    // Get this month's payments
    const thisMonthPayments = await prisma.payment.aggregate({
      where: {
        condominiumId,
        paymentDate: {
          gte: startOfMonth,
          lte: endOfMonth,
        },
      },
      _sum: {
        amount: true,
      },
      _count: true,
    });

    // Get outstanding charges (PENDING or PARTIAL)
    const outstandingCharges = await prisma.charge.aggregate({
      where: {
        condominiumId,
        status: {
          in: ["PENDING", "PARTIAL"],
        },
      },
      _sum: {
        amount: true,
      },
      _count: true,
    });

    // Get overdue charges (OVERDUE status)
    const overdueCharges = await prisma.charge.aggregate({
      where: {
        condominiumId,
        status: "OVERDUE",
      },
      _sum: {
        amount: true,
      },
      _count: true,
    });

    return {
      success: true,
      data: {
        thisMonth: {
          totalAmount: Number(thisMonthPayments._sum.amount ?? 0),
          paymentCount: thisMonthPayments._count,
        },
        outstanding: {
          totalAmount: Number(outstandingCharges._sum.amount ?? 0),
          chargeCount: outstandingCharges._count,
        },
        overdue: {
          totalAmount: Number(overdueCharges._sum.amount ?? 0),
          chargeCount: overdueCharges._count,
        },
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// UnitForPayment — lightweight shape for the payment form combobox
// ---------------------------------------------------------------------------

export interface UnitForPayment {
  id: string;
  identifier: string;
  ownerName: string | null;
  ownerEmail: string | null;
  hasOutstandingCharges: boolean;
}

type UnitForPaymentQueryResult = Prisma.UnitGetPayload<{
  include: {
    currentOwner: { select: { name: true; email: true } };
    charges: { select: { id: true } };
  };
}>;

// ---------------------------------------------------------------------------
// getUnitsForPaymentAction
// ---------------------------------------------------------------------------

/**
 * Return all active units for the condominium, annotated with whether they
 * have at least one outstanding charge (PENDING / PARTIAL / OVERDUE).
 * Used to populate the unit combobox on the payment registration form.
 */
export async function getUnitsForPaymentAction(
  condominiumId: string,
): Promise<ActionResult<UnitForPayment[]>> {
  try {
    await requireAdmin();

    const units = await prisma.unit.findMany({
      where: { condominiumId, isActive: true },
      include: {
        currentOwner: { select: { name: true, email: true } },
        charges: {
          where: { status: { in: ["PENDING", "PARTIAL", "OVERDUE"] } },
          select: { id: true },
          take: 1,
        },
      },
      orderBy: { identifier: "asc" },
    });

    const result: UnitForPayment[] = units.map(
      (unit: UnitForPaymentQueryResult) => ({
        id: unit.id,
        identifier: unit.identifier,
        ownerName: unit.currentOwner?.name ?? null,
        ownerEmail: unit.currentOwner?.email ?? null,
        hasOutstandingCharges: unit.charges.length > 0,
      }),
    );

    return { success: true, data: result };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// ChargeForForm — richer shape for the payment registration form
// Includes quota description for display purposes
// ---------------------------------------------------------------------------

export interface ChargeForForm {
  id: string;
  description: string;
  amount: number;
  paidAmount: number;
  status: "PENDING" | "PARTIAL" | "OVERDUE";
  dueDate: string; // ISO date string (serializable)
}

type ChargeForFormQueryResult = Prisma.ChargeGetPayload<{
  include: {
    quota: { select: { description: true } };
    parentCharge: { include: { quota: { select: { description: true } } } };
  };
}>;

// ---------------------------------------------------------------------------
// getOutstandingChargesForFormAction
// ---------------------------------------------------------------------------

/**
 * Return outstanding charges for a unit, enriched with quota description
 * and serialized (number amounts, string dates) for use in client components.
 */
export async function getOutstandingChargesForFormAction(
  unitId: string,
): Promise<ActionResult<ChargeForForm[]>> {
  try {
    await requireAdmin();

    const charges = await prisma.charge.findMany({
      where: {
        unitId,
        status: { in: ["PENDING", "PARTIAL", "OVERDUE"] },
      },
      include: {
        quota: { select: { description: true } },
        parentCharge: { include: { quota: { select: { description: true } } } },
      },
      orderBy: { dueDate: "asc" },
    });

    const t = await getTranslations("payments.charge");

    const result: ChargeForForm[] = charges.map(
      (c: ChargeForFormQueryResult) => ({
        id: c.id,
        // `quota` is nullable on Charge — penalty/adjustment charges may not
        // belong to one (see prisma/schema.prisma). `describeCharge` falls
        // back to a kind-based generic label in that case. See issue #263.
        description: describeCharge(c, t),
        amount: Number(c.amount),
        paidAmount: Number(c.paidAmount),
        status: c.status as "PENDING" | "PARTIAL" | "OVERDUE",
        dueDate: c.dueDate.toISOString(),
      }),
    );

    return { success: true, data: result };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return { success: false, error: message };
  }
}
