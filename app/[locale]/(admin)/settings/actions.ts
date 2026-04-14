'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getServerSession } from '@/lib/auth/session';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function requireAdmin() {
  const session = await getServerSession();
  if (!session?.user?.role || session.user.role !== 'ADMIN') {
    throw new Error('Unauthorised: ADMIN role required.');
  }
  return session.user;
}

export type ActionResult<T = void> =
  | { success: true; data: T }
  | { success: false; error: string };

// ---------------------------------------------------------------------------
// getCondominiumSettingsAction
// ---------------------------------------------------------------------------

export async function getCondominiumSettingsAction(): Promise<
  ActionResult<{
    gracePeriodDays: number;
    penaltyType: string | null;
    penaltyValue: string;
  }>
> {
  try {
    const user = await requireAdmin();

    const condo = await prisma.condominium.findUniqueOrThrow({
      where: { id: user.condominiumId! },
      select: {
        penaltyGracePeriodDays: true,
        penaltyType: true,
        penaltyValue: true,
      },
    });

    return {
      success: true,
      data: {
        gracePeriodDays: condo.penaltyGracePeriodDays,
        penaltyType: condo.penaltyType ?? null,
        penaltyValue: condo.penaltyValue.toString(),
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load settings.';
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// updateCondominiumPenaltyPolicyAction
// ---------------------------------------------------------------------------

const updatePenaltyPolicySchema = z.object({
  gracePeriodDays: z.coerce.number().int().min(0).max(90),
  penaltyType: z.enum(['PERCENTAGE', 'FLAT']),
  penaltyValue: z.coerce.number().positive(),
});

export async function updateCondominiumPenaltyPolicyAction(
  formData: z.infer<typeof updatePenaltyPolicySchema>,
): Promise<ActionResult> {
  try {
    const user = await requireAdmin();

    const parsed = updatePenaltyPolicySchema.safeParse(formData);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Validation error.' };
    }

    const { gracePeriodDays, penaltyType, penaltyValue } = parsed.data;

    // Extra validation: percentage must be 0-100
    if (penaltyType === 'PERCENTAGE' && penaltyValue > 100) {
      return { success: false, error: 'Penalty percentage must be between 0 and 100.' };
    }

    await prisma.condominium.update({
      where: { id: user.condominiumId! },
      data: {
        penaltyGracePeriodDays: gracePeriodDays,
        penaltyType,
        penaltyValue,
      },
    });

    revalidatePath('/settings');
    return { success: true, data: undefined };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error.';
    return { success: false, error: message };
  }
}
