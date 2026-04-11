'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getServerSession } from '@/lib/auth/session';
import {
  registerPayment,
  getPayments,
  getPaymentById,
  getOutstandingCharges,
} from '@/services/payment.service';
import type {
  PaymentFilter,
  PaginationParams,
  PaginatedPayments,
  PaymentWithDetails,
  RegisterPaymentResult,
  ChargeForAllocation,
} from '@/services/payment.service';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Resolve the current session and assert the caller is an ADMIN.
 * Throws a plain Error if unauthorised.
 */
async function requireAdmin() {
  const session = await getServerSession();
  if (!session?.user?.role || session.user.role !== 'ADMIN') {
    throw new Error('Unauthorised: ADMIN role required.');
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

const paymentMethodEnum = z.enum(['TRANSFER', 'MBWAY', 'CASH', 'CHECK', 'OTHER']);

const registerPaymentSchema = z.object({
  condominiumId: z.string().min(1, 'Condominium ID is required'),
  unitId: z.string().min(1, 'Unit ID is required'),
  amount: z.number().positive('Amount must be greater than 0'),
  method: paymentMethodEnum,
  reference: z.string().optional().nullable(),
  paymentDate: z.coerce.date(),
  chargeIds: z
    .array(z.string().min(1))
    .min(1, 'At least one charge must be selected'),
  notes: z.string().optional().nullable(),
});

// ---------------------------------------------------------------------------
// registerPaymentAction
// ---------------------------------------------------------------------------

export async function registerPaymentAction(
  formData: z.infer<typeof registerPaymentSchema>,
): Promise<ActionResult<RegisterPaymentResult & { receiptNumber: string }>> {
  try {
    const user = await requireAdmin();

    const parsed = registerPaymentSchema.safeParse(formData);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? 'Validation error.',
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

    revalidatePath('/financial/payments');
    revalidatePath('/financial/fees');

    return {
      success: true,
      data: {
        ...result,
        // Ensure Decimal is serializable as a number for the client
        overpaymentAmount: result.overpaymentAmount,
        allocations: result.allocations.map((a) => ({
          ...a,
          allocated: a.allocated,
        })),
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error.';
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
): Promise<ActionResult<PaginatedPayments>> {
  try {
    await requireAdmin();
    const result = await getPayments(prisma, condominiumId, filters, pagination);
    return { success: true, data: result };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error.';
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// getPaymentByIdAction
// ---------------------------------------------------------------------------

export async function getPaymentByIdAction(
  id: string,
): Promise<ActionResult<PaymentWithDetails | null>> {
  try {
    await requireAdmin();
    const payment = await getPaymentById(prisma, id);
    return { success: true, data: payment };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error.';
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
    const message = err instanceof Error ? err.message : 'Unexpected error.';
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
          in: ['PENDING', 'PARTIAL'],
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
        status: 'OVERDUE',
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
    const message = err instanceof Error ? err.message : 'Unexpected error.';
    return { success: false, error: message };
  }
}
