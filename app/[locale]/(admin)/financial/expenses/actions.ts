'use server';

import { revalidatePath } from 'next/cache';
import { getServerSession } from '@/lib/auth/session';
import {
  createExpense,
  updateExpense,
  softDeleteExpense,
  getExpenses,
  getExpenseById,
  getExpenseStats,
  listSuppliers,
} from '@/services/expense.service';
import { expenseCreateSchema, expenseUpdateSchema, expenseFilterSchema } from '@/types/schemas/expense';
import type { ExpenseFilter, PaginationParams, PaginatedExpenses, ExpenseWithDetails, ExpenseStats, ExpenseResult } from '@/services/expense.service';
import { prisma } from '@/lib/prisma';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function requireAdmin() {
  const session = await getServerSession();
  if (!session?.user?.role || session.user.role !== 'ADMIN') {
    throw new Error('Unauthorised: ADMIN role required.');
  }
  if (!session.user.condominiumId) {
    throw new Error('No condominium associated with this session.');
  }
  return session.user as { id: string; condominiumId: string; role: string };
}

export type ActionResult<T = void> =
  | { success: true; data: T }
  | { success: false; error: string };

// Serialized expense — no Prisma.Decimal or Date objects (safe for client boundary)
export interface SerializedExpenseAttachment {
  id: string;
  url: string;
  filename: string | null;
  mimeType: string | null;
}

export interface SerializedExpense {
  id: string;
  condominiumId: string;
  category: string;
  description: string;
  amount: string;
  date: string;
  supplier: string | null;
  invoiceNumber: string | null;
  registeredById: string;
  createdAt: string;
  updatedAt: string;
  registeredBy: { id: string; name: string | null; email: string | null };
  attachments: SerializedExpenseAttachment[];
  budgetCategoryId: string | null;
  budgetCategory: { id: string; name: string; group: string | null } | null;
}

export interface SerializedExpenseResult {
  expense: SerializedExpense;
  duplicateWarning?: { existingExpenseId: string; existingDate: string };
}

export interface SerializedPaginatedExpenses {
  expenses: SerializedExpense[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface SerializedExpenseStats {
  thisMonth: { total: string; count: number };
  thisYear: { total: string; count: number };
  topCategory: { category: string; total: string; percentage: number } | null;
}

function serializeExpense(e: ExpenseWithDetails): SerializedExpense {
  return {
    id: e.id,
    condominiumId: e.condominiumId,
    category: e.category,
    description: e.description,
    amount: e.amount.toFixed(2),
    date: e.date.toISOString(),
    supplier: e.supplier,
    invoiceNumber: e.invoiceNumber,
    registeredById: e.registeredById,
    createdAt: e.createdAt.toISOString(),
    updatedAt: e.updatedAt.toISOString(),
    registeredBy: e.registeredBy,
    attachments: e.attachments.map((a) => ({
      id: a.id,
      url: a.url,
      filename: a.filename,
      mimeType: a.mimeType,
    })),
    budgetCategoryId: e.budgetCategoryId,
    budgetCategory: e.budgetCategory,
  };
}

function serializeResult(r: ExpenseResult): SerializedExpenseResult {
  return {
    expense: serializeExpense(r.expense),
    ...(r.duplicateWarning
      ? {
          duplicateWarning: {
            existingExpenseId: r.duplicateWarning.existingExpenseId,
            existingDate: r.duplicateWarning.existingDate.toISOString(),
          },
        }
      : {}),
  };
}

// ---------------------------------------------------------------------------
// createExpenseAction
// ---------------------------------------------------------------------------

export async function createExpenseAction(
  formData: FormData,
): Promise<ActionResult<SerializedExpenseResult>> {
  try {
    const user = await requireAdmin();

    const raw = {
      category: formData.get('category') as string,
      description: formData.get('description') as string,
      amount: Number(formData.get('amount')),
      date: formData.get('date') as string,
      supplier: formData.get('supplier') as string | null || null,
      invoiceNumber: formData.get('invoiceNumber') as string | null || null,
      budgetCategoryId: (formData.get('budgetCategoryId') as string | null) || null,
    };

    const parsed = expenseCreateSchema.safeParse(raw);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Validation error.' };
    }

    const files = formData.getAll('attachments') as File[];
    const validFiles = files.filter((f) => f instanceof File && f.size > 0);

    const result = await createExpense(
      {
        condominiumId: user.condominiumId,
        registeredById: user.id,
        ...parsed.data,
      },
      validFiles.length > 0 ? validFiles : undefined,
    );

    revalidatePath('/financial/expenses');
    return { success: true, data: serializeResult(result) };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error.' };
  }
}

// ---------------------------------------------------------------------------
// updateExpenseAction
// ---------------------------------------------------------------------------

export async function updateExpenseAction(
  id: string,
  formData: FormData,
): Promise<ActionResult<SerializedExpenseResult>> {
  try {
    const user = await requireAdmin();

    const raw = {
      category: formData.get('category') as string | undefined,
      description: formData.get('description') as string | undefined,
      amount: formData.get('amount') ? Number(formData.get('amount')) : undefined,
      date: formData.get('date') as string | undefined,
      supplier: formData.get('supplier') as string | null || undefined,
      invoiceNumber: formData.get('invoiceNumber') as string | null || undefined,
      budgetCategoryId: formData.has('budgetCategoryId')
        ? ((formData.get('budgetCategoryId') as string | null) || null)
        : undefined,
    };

    // Remove undefined fields before parsing
    const cleanRaw = Object.fromEntries(
      Object.entries(raw).filter(([, v]) => v !== undefined),
    );

    const parsed = expenseUpdateSchema.safeParse(cleanRaw);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Validation error.' };
    }

    const files = formData.getAll('attachments') as File[];
    const validFiles = files.filter((f) => f instanceof File && f.size > 0);

    const removeIds = formData.getAll('removeAttachmentIds') as string[];

    const result = await updateExpense(
      id,
      user.condominiumId,
      parsed.data,
      validFiles.length > 0 ? validFiles : undefined,
      removeIds.length > 0 ? removeIds : undefined,
    );

    revalidatePath('/financial/expenses');
    revalidatePath(`/financial/expenses/${id}`);
    return { success: true, data: serializeResult(result) };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error.' };
  }
}

// ---------------------------------------------------------------------------
// deleteExpenseAction
// ---------------------------------------------------------------------------

export async function deleteExpenseAction(
  id: string,
): Promise<ActionResult> {
  try {
    const user = await requireAdmin();
    await softDeleteExpense(id, user.condominiumId);
    revalidatePath('/financial/expenses');
    return { success: true, data: undefined };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error.' };
  }
}

// ---------------------------------------------------------------------------
// getExpensesAction
// ---------------------------------------------------------------------------

export async function getExpensesAction(
  filters: ExpenseFilter = {},
  pagination: PaginationParams = {},
): Promise<ActionResult<SerializedPaginatedExpenses>> {
  try {
    const user = await requireAdmin();
    const result = await getExpenses(user.condominiumId, filters, pagination);
    return {
      success: true,
      data: {
        ...result,
        expenses: result.expenses.map(serializeExpense),
      },
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error.' };
  }
}

// ---------------------------------------------------------------------------
// getExpenseByIdAction
// ---------------------------------------------------------------------------

export async function getExpenseByIdAction(
  id: string,
): Promise<ActionResult<SerializedExpense | null>> {
  try {
    const user = await requireAdmin();
    const expense = await getExpenseById(id);
    if (!expense || expense.condominiumId !== user.condominiumId) {
      return { success: true, data: null };
    }
    return { success: true, data: serializeExpense(expense) };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error.' };
  }
}

// ---------------------------------------------------------------------------
// getExpenseStatsAction
// ---------------------------------------------------------------------------

export async function getExpenseStatsAction(): Promise<ActionResult<SerializedExpenseStats>> {
  try {
    const user = await requireAdmin();
    const stats = await getExpenseStats(user.condominiumId);
    return {
      success: true,
      data: {
        thisMonth: { total: stats.thisMonth.total.toFixed(2), count: stats.thisMonth.count },
        thisYear: { total: stats.thisYear.total.toFixed(2), count: stats.thisYear.count },
        topCategory: stats.topCategory
          ? {
              category: stats.topCategory.category,
              total: stats.topCategory.total.toFixed(2),
              percentage: stats.topCategory.percentage,
            }
          : null,
      },
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error.' };
  }
}

// ---------------------------------------------------------------------------
// listSuppliersAction
// ---------------------------------------------------------------------------

export async function listSuppliersAction(): Promise<ActionResult<string[]>> {
  try {
    const user = await requireAdmin();
    const suppliers = await listSuppliers(user.condominiumId);
    return { success: true, data: suppliers };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error.' };
  }
}

// ---------------------------------------------------------------------------
// getActiveBudgetCategoriesAction
// — returns non-system categories from the active budget for the given year,
//   used to populate the budget category dropdown in the expense form.
// ---------------------------------------------------------------------------

export interface BudgetCategoryOption {
  id: string;
  name: string;
  group: string | null;
}

export async function getActiveBudgetCategoriesAction(
  fiscalYear: number,
): Promise<ActionResult<BudgetCategoryOption[]>> {
  try {
    const user = await requireAdmin();

    const activeBudget = await prisma.annualBudget.findFirst({
      where: { condominiumId: user.condominiumId, fiscalYear, status: 'ACTIVE' },
      select: { id: true },
    });

    if (!activeBudget) return { success: true, data: [] };

    const categories = await prisma.budgetCategory.findMany({
      where: { budgetId: activeBudget.id, isSystem: false },
      orderBy: { sortOrder: 'asc' },
      select: { id: true, name: true, group: true },
    });

    return { success: true, data: categories };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error.' };
  }
}
