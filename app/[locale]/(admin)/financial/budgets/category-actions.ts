'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getServerSession } from '@/lib/auth/session';
import {
  createCategory,
  updateCategory,
  deleteCategory,
  reorderCategories,
  copyFromPreviousBudget,
  listCategories,
} from '@/services/budget-category.service';
import { Prisma } from '@prisma/client';
import type { BudgetCategory } from '@prisma/client';
import type { ActionResult } from './actions';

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

function toUserMessage(err: unknown): string {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') return 'A record with these details already exists.';
    if (err.code === 'P2025') return 'The requested record was not found.';
    return 'A database error occurred. Please try again.';
  }
  if (err instanceof Prisma.PrismaClientValidationError) {
    return 'Invalid data submitted. Please check your inputs.';
  }
  return err instanceof Error ? err.message : 'Unexpected error.';
}

// ---------------------------------------------------------------------------
// Serializable category type (Decimal → string)
// ---------------------------------------------------------------------------

export interface SerializableCategory {
  id: string;
  budgetId: string;
  name: string;
  group: string | null;
  plannedAmount: string;
  sortOrder: number;
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
}

function serializeCategory(c: BudgetCategory): SerializableCategory {
  return {
    id: c.id,
    budgetId: c.budgetId,
    name: c.name,
    group: c.group,
    plannedAmount: c.plannedAmount.toString(),
    sortOrder: c.sortOrder,
    isSystem: c.isSystem,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// createBudgetCategoryAction
// ---------------------------------------------------------------------------

const createCategorySchema = z.object({
  name: z.string().min(1, 'Category name is required').max(80, 'Name must be at most 80 characters'),
  budgetId: z.string().min(1, 'Budget ID is required'),
  plannedAmount: z.coerce.number().min(0, 'Planned amount must be >= 0').optional().default(0),
  group: z.string().nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).optional(),
});

export async function createBudgetCategoryAction(
  formData: z.infer<typeof createCategorySchema>,
): Promise<ActionResult<{ category: SerializableCategory }>> {
  try {
    await requireAdmin();

    const parsed = createCategorySchema.safeParse(formData);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Validation error.' };
    }

    const category = await createCategory(prisma, {
      name: parsed.data.name,
      budgetId: parsed.data.budgetId,
      plannedAmount: parsed.data.plannedAmount,
      group: parsed.data.group ?? null,
      sortOrder: parsed.data.sortOrder,
    });

    revalidatePath('/financial/budgets');
    revalidatePath(`/financial/budgets/${parsed.data.budgetId}`);
    return { success: true, data: { category: serializeCategory(category) } };
  } catch (err) {
    return { success: false, error: toUserMessage(err) };
  }
}

// ---------------------------------------------------------------------------
// updateBudgetCategoryAction
// ---------------------------------------------------------------------------

const updateCategorySchema = z.object({
  name: z.string().min(1, 'Category name is required').max(80, 'Name must be at most 80 characters').optional(),
  group: z.string().nullable().optional(),
  plannedAmount: z.coerce.number().min(0, 'Planned amount must be >= 0').optional(),
});

export async function updateBudgetCategoryAction(
  id: string,
  formData: z.infer<typeof updateCategorySchema>,
): Promise<ActionResult<{ category: SerializableCategory }>> {
  try {
    await requireAdmin();

    const parsed = updateCategorySchema.safeParse(formData);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Validation error.' };
    }

    const category = await updateCategory(prisma, id, {
      name: parsed.data.name,
      group: parsed.data.group,
      plannedAmount: parsed.data.plannedAmount,
    });

    revalidatePath('/financial/budgets');
    revalidatePath(`/financial/budgets/${category.budgetId}`);
    return { success: true, data: { category: serializeCategory(category) } };
  } catch (err) {
    return { success: false, error: toUserMessage(err) };
  }
}

// ---------------------------------------------------------------------------
// deleteBudgetCategoryAction
// ---------------------------------------------------------------------------

export async function deleteBudgetCategoryAction(
  id: string,
): Promise<ActionResult> {
  try {
    await requireAdmin();
    await deleteCategory(prisma, id);
    revalidatePath('/financial/budgets');
    return { success: true, data: undefined };
  } catch (err) {
    return { success: false, error: toUserMessage(err) };
  }
}

// ---------------------------------------------------------------------------
// reorderBudgetCategoriesAction
// ---------------------------------------------------------------------------

export async function reorderBudgetCategoriesAction(
  budgetId: string,
  orderedIds: string[],
): Promise<ActionResult> {
  try {
    await requireAdmin();
    await reorderCategories(prisma, budgetId, orderedIds);
    revalidatePath('/financial/budgets');
    revalidatePath(`/financial/budgets/${budgetId}`);
    return { success: true, data: undefined };
  } catch (err) {
    return { success: false, error: toUserMessage(err) };
  }
}

// ---------------------------------------------------------------------------
// copyBudgetCategoriesAction
// ---------------------------------------------------------------------------

export async function copyBudgetCategoriesAction(
  sourceBudgetId: string,
  targetBudgetId: string,
): Promise<ActionResult<{ categories: SerializableCategory[] }>> {
  try {
    await requireAdmin();
    const categories = await copyFromPreviousBudget(prisma, sourceBudgetId, targetBudgetId);
    revalidatePath('/financial/budgets');
    revalidatePath(`/financial/budgets/${targetBudgetId}`);
    return { success: true, data: { categories: categories.map(serializeCategory) } };
  } catch (err) {
    return { success: false, error: toUserMessage(err) };
  }
}

// ---------------------------------------------------------------------------
// listBudgetCategoriesAction
// ---------------------------------------------------------------------------

export async function listBudgetCategoriesAction(
  budgetId: string,
): Promise<ActionResult<{ categories: SerializableCategory[] }>> {
  try {
    await requireAdmin();
    const categories = await listCategories(prisma, budgetId);
    return { success: true, data: { categories: categories.map(serializeCategory) } };
  } catch (err) {
    return { success: false, error: toUserMessage(err) };
  }
}

// ---------------------------------------------------------------------------
// getPreviousBudgetsWithCategoriesAction
// — returns budgets (same condo) from prior fiscal years that have categories
// ---------------------------------------------------------------------------

export async function getPreviousBudgetsWithCategoriesAction(
  condominiumId: string,
  currentFiscalYear: number,
): Promise<ActionResult<{ budgets: Array<{ id: string; fiscalYear: number }> }>> {
  try {
    await requireAdmin();

    const budgets = await prisma.annualBudget.findMany({
      where: {
        condominiumId,
        fiscalYear: { lt: currentFiscalYear },
        categories: { some: { isSystem: false } },
      },
      orderBy: { fiscalYear: 'desc' },
      select: { id: true, fiscalYear: true },
    });

    return { success: true, data: { budgets } };
  } catch (err) {
    return { success: false, error: toUserMessage(err) };
  }
}

// ---------------------------------------------------------------------------
// getPreviousBudgetCategoriesForWizardAction
// — reads categories (non-system) from a previous budget for the wizard's
//   "copy from year" state population (no DB writes)
// ---------------------------------------------------------------------------

export async function getPreviousBudgetCategoriesForWizardAction(
  sourceBudgetId: string,
): Promise<ActionResult<{ categories: Array<{ name: string; group: string | null; plannedAmount: string }> }>> {
  try {
    await requireAdmin();

    const categories = await prisma.budgetCategory.findMany({
      where: { budgetId: sourceBudgetId, isSystem: false },
      orderBy: { sortOrder: 'asc' },
      select: { name: true, group: true, plannedAmount: true },
    });

    return {
      success: true,
      data: {
        categories: categories.map((c: { name: string; group: string | null; plannedAmount: { toString(): string } }) => ({
          name: c.name,
          group: c.group,
          plannedAmount: c.plannedAmount.toString(),
        })),
      },
    };
  } catch (err) {
    return { success: false, error: toUserMessage(err) };
  }
}
