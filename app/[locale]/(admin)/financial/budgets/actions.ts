'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getServerSession } from '@/lib/auth/session';
import { updateBudgetDraft, deleteBudgetDraft } from '@/services/budget.service';
import type { DistributionMethod } from '@prisma/client';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Resolve the current session and assert the caller is an ADMIN.
 * Throws if unauthorised.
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
// updateBudgetDraftAction
// ---------------------------------------------------------------------------

const updateBudgetDraftSchema = z.object({
  ordinaryAnnualAmount: z.coerce.number().positive('Annual amount must be greater than 0'),
  reserveFundPercentage: z.coerce.number().min(0).max(100).nullable().optional(),
  distributionMethod: z.enum(['BY_PERMILAGE', 'EQUAL', 'CUSTOM']),
  installments: z.coerce.number().int().min(1).max(12),
  dueDayOfMonth: z.coerce.number().int().min(1).max(31),
  effectiveFromMonth: z.coerce.number().int().min(1).max(12).optional(),
  penaltyEnabled: z.boolean().optional(),
  notes: z.string().nullable().optional(),
});

export async function updateBudgetDraftAction(
  id: string,
  formData: z.infer<typeof updateBudgetDraftSchema>,
): Promise<ActionResult<{ budgetId: string }>> {
  try {
    await requireAdmin();

    const parsed = updateBudgetDraftSchema.safeParse(formData);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Validation error.' };
    }

    const budget = await updateBudgetDraft(prisma, id, {
      ordinaryAnnualAmount: parsed.data.ordinaryAnnualAmount,
      reserveFundPercentage: parsed.data.reserveFundPercentage ?? null,
      distributionMethod: parsed.data.distributionMethod as DistributionMethod,
      installments: parsed.data.installments,
      dueDayOfMonth: parsed.data.dueDayOfMonth,
      effectiveFromMonth: parsed.data.effectiveFromMonth,
      penaltyEnabled: parsed.data.penaltyEnabled,
      notes: parsed.data.notes,
    });

    revalidatePath('/financial/budgets');
    revalidatePath(`/financial/budgets/${id}`);
    return { success: true, data: { budgetId: budget.id } };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error.';
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// deleteBudgetDraftAction
// ---------------------------------------------------------------------------

export async function deleteBudgetDraftAction(
  id: string,
): Promise<ActionResult> {
  try {
    await requireAdmin();
    await deleteBudgetDraft(prisma, id);
    revalidatePath('/financial/budgets');
    return { success: true, data: undefined };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error.';
    return { success: false, error: message };
  }
}
