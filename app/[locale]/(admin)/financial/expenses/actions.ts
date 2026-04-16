'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getServerSession } from '@/lib/auth/session';
import {
  createExpense,
  getExpenses,
  getExpenseById,
  updateExpense,
  softDeleteExpense,
  getExpenseStats,
  listSuppliers,
} from '@/services/expense.service';
import type {
  ExpenseFilter,
  PaginationParams,
  PaginatedExpenses,
  ExpenseWithDetails,
  ExpenseStats,
} from '@/services/expense.service';
import {
  expenseCreateSchema,
  expenseUpdateSchema,
  expenseFilterSchema,
} from '@/types/schemas/expense';
import { ExpenseCategory } from '@prisma/client';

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

// ---------------------------------------------------------------------------
// Action result type
// ---------------------------------------------------------------------------

export type ActionResult<T = void> =
  | { success: true; data: T }
  | { success: false; error: string };

// ---------------------------------------------------------------------------
// Serialized types for client consumption
// ---------------------------------------------------------------------------

export interface SerializedExpense {
  id: string;
  condominiumId: string;
  category: ExpenseCategory;
  description: string;
  amount: string; // Decimal → string
  date: string; // ISO string
  supplier: string | null;
  invoiceNumber: string | null;
  registeredBy: { id: string; name: string | null; email: string };
  createdAt: string;
  attachments: Array<{
    id: string;
    url: string;
    filename: string | null;
    mimeType: string | null;
  }>;
}

export interface SerializedPaginatedExpenses {
  items: SerializedExpense[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SerializedExpenseStats {
  thisMonth: { total: string; count: number };
  thisYear: { total: string; count: number };
  topCategory: { category: ExpenseCategory; total: string; percentage: number } | null;
}

function serializeExpense(expense: ExpenseWithDetails): SerializedExpense {
  return {
    id: expense.id,
    condominiumId: expense.condominiumId,
    category: expense.category,
    description: expense.description,
    amount: expense.amount.toFixed(2),
    date: expense.date.toISOString(),
    supplier: expense.supplier,
    invoiceNumber: expense.invoiceNumber,
    registeredBy: expense.registeredBy,
    createdAt: expense.createdAt.toISOString(),
    attachments: expense.attachments.map((a) => ({
      id: a.id,
      url: a.url,
      filename: a.filename,
      mimeType: a.mimeType,
    })),
  };
}

function serializeStats(stats: ExpenseStats): SerializedExpenseStats {
  return {
    thisMonth: { total: stats.thisMonth.total.toFixed(2), count: stats.thisMonth.count },
    thisYear: { total: stats.thisYear.total.toFixed(2), count: stats.thisYear.count },
    topCategory: stats.topCategory
      ? {
          category: stats.topCategory.category,
          total: stats.topCategory.total.toFixed(2),
          percentage: stats.topCategory.percentage,
        }
      : null,
  };
}

// ---------------------------------------------------------------------------
// createExpenseAction
// ---------------------------------------------------------------------------

const createActionSchema = z.object({
  category: z.nativeEnum(ExpenseCategory),
  description: z.string().min(3),
  amount: z.number().positive(),
  date: z.coerce.date(),
  supplier: z.string().optional().nullable(),
  invoiceNumber: z.string().optional().nullable(),
});

export async function createExpenseAction(
  formData: z.infer<typeof createActionSchema>,
): Promise<ActionResult<{ expense: SerializedExpense; duplicateWarning?: { existingExpenseId: string; existingDate: string } }>> {
  try {
    const user = await requireAdmin();

    const parsed = createActionSchema.safeParse(formData);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Validation error.' };
    }

    if (!user.condominiumId) {
      return { success: false, error: 'No condominium associated with user.' };
    }

    const result = await createExpense(prisma, {
      condominiumId: user.condominiumId,
      category: parsed.data.category,
      description: parsed.data.description,
      amount: parsed.data.amount,
      date: parsed.data.date,
      supplier: parsed.data.supplier ?? null,
      invoiceNumber: parsed.data.invoiceNumber ?? null,
      registeredById: user.id,
    });

    revalidatePath('/financial/expenses');

    return {
      success: true,
      data: {
        expense: serializeExpense(result.expense),
        duplicateWarning: result.duplicateWarning
          ? {
              existingExpenseId: result.duplicateWarning.existingExpenseId,
              existingDate: result.duplicateWarning.existingDate.toISOString(),
            }
          : undefined,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error.';
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// updateExpenseAction
// ---------------------------------------------------------------------------

const updateActionSchema = z.object({
  category: z.nativeEnum(ExpenseCategory).optional(),
  description: z.string().min(3).optional(),
  amount: z.number().positive().optional(),
  date: z.coerce.date().optional(),
  supplier: z.string().optional().nullable(),
  invoiceNumber: z.string().optional().nullable(),
  removeAttachmentIds: z.array(z.string()).optional(),
});

export async function updateExpenseAction(
  id: string,
  formData: z.infer<typeof updateActionSchema>,
): Promise<ActionResult<{ expense: SerializedExpense; duplicateWarning?: { existingExpenseId: string; existingDate: string } }>> {
  try {
    await requireAdmin();

    const parsed = updateActionSchema.safeParse(formData);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Validation error.' };
    }

    const { removeAttachmentIds, ...updateFields } = parsed.data;

    const result = await updateExpense(
      prisma,
      id,
      updateFields,
      undefined, // file attachments handled via separate FormData action
      removeAttachmentIds,
    );

    revalidatePath('/financial/expenses');

    return {
      success: true,
      data: {
        expense: serializeExpense(result.expense),
        duplicateWarning: result.duplicateWarning
          ? {
              existingExpenseId: result.duplicateWarning.existingExpenseId,
              existingDate: result.duplicateWarning.existingDate.toISOString(),
            }
          : undefined,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error.';
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// deleteExpenseAction
// ---------------------------------------------------------------------------

export async function deleteExpenseAction(
  id: string,
): Promise<ActionResult> {
  try {
    await requireAdmin();
    await softDeleteExpense(prisma, id);
    revalidatePath('/financial/expenses');
    return { success: true, data: undefined };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error.';
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// getExpensesAction
// ---------------------------------------------------------------------------

export async function getExpensesAction(
  condominiumId: string,
  filters?: ExpenseFilter,
  pagination?: PaginationParams,
): Promise<ActionResult<SerializedPaginatedExpenses>> {
  try {
    await requireAdmin();
    const result = await getExpenses(prisma, condominiumId, filters, pagination);
    return {
      success: true,
      data: {
        items: result.items.map(serializeExpense),
        total: result.total,
        page: result.page,
        pageSize: result.pageSize,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error.';
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// getExpenseByIdAction
// ---------------------------------------------------------------------------

export async function getExpenseByIdAction(
  id: string,
): Promise<ActionResult<SerializedExpense | null>> {
  try {
    await requireAdmin();
    const expense = await getExpenseById(prisma, id);
    return {
      success: true,
      data: expense ? serializeExpense(expense) : null,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error.';
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// getExpenseStatsAction
// ---------------------------------------------------------------------------

export async function getExpenseStatsAction(
  condominiumId: string,
): Promise<ActionResult<SerializedExpenseStats>> {
  try {
    await requireAdmin();
    const stats = await getExpenseStats(prisma, condominiumId);
    return { success: true, data: serializeStats(stats) };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error.';
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// listSuppliersAction
// ---------------------------------------------------------------------------

export async function listSuppliersAction(
  condominiumId: string,
): Promise<ActionResult<string[]>> {
  try {
    await requireAdmin();
    const suppliers = await listSuppliers(prisma, condominiumId);
    return { success: true, data: suppliers };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error.';
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// uploadExpenseAttachmentAction (FormData-based for file uploads)
// ---------------------------------------------------------------------------

export async function uploadExpenseAttachmentAction(
  formData: FormData,
): Promise<ActionResult<{ attachmentId: string; url: string; filename: string }>> {
  try {
    const user = await requireAdmin();
    if (!user.condominiumId) {
      return { success: false, error: 'No condominium associated with user.' };
    }

    const expenseId = formData.get('expenseId') as string;
    const file = formData.get('file') as File;

    if (!expenseId || !file) {
      return { success: false, error: 'Missing expenseId or file.' };
    }

    // Verify expense exists and belongs to user's condominium
    const expense = await prisma.expense.findFirst({
      where: { id: expenseId, condominiumId: user.condominiumId, deletedAt: null },
      include: { attachments: { select: { id: true } } },
    });

    if (!expense) {
      return { success: false, error: 'Expense not found.' };
    }

    if (expense.attachments.length >= 10) {
      return { success: false, error: 'Maximum 10 attachments per expense.' };
    }

    // Upload via storage utility
    const { uploadFile: upload } = await import('@/lib/storage');
    const year = expense.date.getFullYear();
    const uniquePrefix = crypto.randomUUID().slice(0, 8);
    const sanitized = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `expenses/${user.condominiumId}/${year}/${uniquePrefix}-${sanitized}`;
    const url = await upload('condogest-files', path, file);

    const attachment = await prisma.expenseAttachment.create({
      data: {
        expenseId,
        url,
        filename: file.name,
        mimeType: file.type,
      },
    });

    revalidatePath('/financial/expenses');

    return {
      success: true,
      data: {
        attachmentId: attachment.id,
        url: attachment.url,
        filename: attachment.filename ?? file.name,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error.';
    return { success: false, error: message };
  }
}
