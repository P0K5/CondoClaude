'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getServerSession } from '@/lib/auth/session';
import { unitCreateSchema, unitUpdateSchema } from '@/types/schemas/unit';
import {
  createUnit,
  updateUnit,
  deactivateUnit,
  deleteUnit,
  assignOwner,
  removeOwner,
  changeOwner,
} from '@/services/unit.service';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Resolve the current session and assert the caller is an ADMIN.
 * Throws a plain Error (shown as form error) if unauthorised.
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
// createUnitAction
// ---------------------------------------------------------------------------

const createSchema = unitCreateSchema.pick({
  condominiumId: true,
  identifier: true,
  type: true,
  floor: true,
  permilage: true,
  area: true,
  currentOwnerId: true,
  isActive: true,
});

export async function createUnitAction(
  formData: z.infer<typeof createSchema>,
): Promise<ActionResult<{ unitId: string }>> {
  try {
    await requireAdmin();

    const parsed = createSchema.safeParse(formData);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Validation error.' };
    }

    const unit = await createUnit(prisma, parsed.data);

    revalidatePath('/units');
    return { success: true, data: { unitId: unit.id } };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error.';
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// updateUnitAction
// ---------------------------------------------------------------------------

const updateSchema = unitUpdateSchema.pick({
  identifier: true,
  type: true,
  floor: true,
  permilage: true,
  area: true,
  currentOwnerId: true,
  isActive: true,
});

export async function updateUnitAction(
  id: string,
  formData: z.infer<typeof updateSchema>,
): Promise<ActionResult<{ unitId: string }>> {
  try {
    const caller = await requireAdmin();

    const parsed = updateSchema.safeParse(formData);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Validation error.' };
    }

    const { currentOwnerId, ...unitFields } = parsed.data;

    // Update non-owner fields first
    await updateUnit(prisma, id, unitFields);

    // Handle ownership change via dedicated functions to preserve history
    if (currentOwnerId !== undefined) {
      const current = await prisma.unit.findUniqueOrThrow({ where: { id } });
      const changedBy = caller.name ?? caller.email ?? 'unknown';

      if (currentOwnerId === null && current.currentOwnerId !== null) {
        await removeOwner(prisma, id, changedBy);
      } else if (currentOwnerId !== null && current.currentOwnerId === null) {
        await assignOwner(prisma, id, currentOwnerId, changedBy);
      } else if (currentOwnerId !== null && currentOwnerId !== current.currentOwnerId) {
        await changeOwner(prisma, id, currentOwnerId, changedBy);
      }
    }

    revalidatePath('/units');
    return { success: true, data: { unitId: id } };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error.';
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// deactivateUnitAction
// ---------------------------------------------------------------------------

export async function deactivateUnitAction(
  id: string,
): Promise<ActionResult> {
  try {
    await requireAdmin();
    await deactivateUnit(prisma, id);
    revalidatePath('/units');
    return { success: true, data: undefined };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error.';
    return { success: false, error: message };
  }
}

export async function toggleUnitActiveAction(
  id: string,
  currentlyActive: boolean,
): Promise<ActionResult> {
  try {
    await requireAdmin();
    await prisma.unit.update({ where: { id }, data: { isActive: !currentlyActive } });
    revalidatePath('/units');
    return { success: true, data: undefined };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error.';
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// deleteUnitAction
// ---------------------------------------------------------------------------

export async function deleteUnitAction(
  id: string,
): Promise<ActionResult> {
  try {
    await requireAdmin();
    await deleteUnit(prisma, id);
    revalidatePath('/units');
    return { success: true, data: undefined };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error.';
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// assignOwnerAction
// ---------------------------------------------------------------------------

const assignOwnerSchema = z.object({
  unitId: z.string().uuid(),
  ownerId: z.string().uuid(),
});

export async function assignOwnerAction(
  unitId: string,
  ownerId: string,
): Promise<ActionResult<{ unitId: string }>> {
  try {
    const caller = await requireAdmin();

    const parsed = assignOwnerSchema.safeParse({ unitId, ownerId });
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Validation error.' };
    }

    const unit = await assignOwner(
      prisma,
      parsed.data.unitId,
      parsed.data.ownerId,
      caller.name ?? caller.email ?? 'unknown',
    );

    revalidatePath('/units');
    return { success: true, data: { unitId: unit.id } };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error.';
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// removeOwnerAction
// ---------------------------------------------------------------------------

export async function removeOwnerAction(
  unitId: string,
): Promise<ActionResult<{ unitId: string }>> {
  try {
    const caller = await requireAdmin();
    const unit = await removeOwner(prisma, unitId, caller.name ?? caller.email ?? 'unknown');
    revalidatePath('/units');
    return { success: true, data: { unitId: unit.id } };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error.';
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// changeOwnerAction
// ---------------------------------------------------------------------------

const changeOwnerSchema = z.object({
  unitId: z.string().uuid(),
  newOwnerId: z.string().uuid(),
});

export async function changeOwnerAction(
  unitId: string,
  newOwnerId: string,
): Promise<ActionResult<{ unitId: string }>> {
  try {
    const caller = await requireAdmin();

    const parsed = changeOwnerSchema.safeParse({ unitId, newOwnerId });
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Validation error.' };
    }

    const unit = await changeOwner(
      prisma,
      parsed.data.unitId,
      parsed.data.newOwnerId,
      caller.name ?? caller.email ?? 'unknown',
    );

    revalidatePath('/units');
    return { success: true, data: { unitId: unit.id } };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error.';
    return { success: false, error: message };
  }
}
