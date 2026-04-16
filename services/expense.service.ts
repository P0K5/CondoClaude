import { Prisma } from '@prisma/client';
import type { PrismaClient, ExpenseCategory } from '@prisma/client';
import { uploadFile, deleteFile, getFileUrl } from '@/lib/storage';
import {
  EXPENSE_ALLOWED_MIME_TYPES,
  EXPENSE_MAX_FILE_SIZE,
  EXPENSE_MAX_ATTACHMENTS,
} from '@/types/schemas/expense';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const STORAGE_BUCKET = 'condogest-files';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CreateExpenseInput {
  condominiumId: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  date: Date;
  supplier?: string | null;
  invoiceNumber?: string | null;
  registeredById: string;
}

export interface UpdateExpenseInput {
  category?: ExpenseCategory;
  description?: string;
  amount?: number;
  date?: Date;
  supplier?: string | null;
  invoiceNumber?: string | null;
}

export interface ExpenseFilter {
  category?: ExpenseCategory;
  dateFrom?: Date;
  dateTo?: Date;
  supplier?: string;
  search?: string;
}

export interface PaginationParams {
  page?: number;
  pageSize?: number;
}

export interface DuplicateWarning {
  existingExpenseId: string;
  existingDate: Date;
}

export interface CreateExpenseResult {
  expense: ExpenseWithDetails;
  duplicateWarning?: DuplicateWarning;
}

export interface UpdateExpenseResult {
  expense: ExpenseWithDetails;
  duplicateWarning?: DuplicateWarning;
}

export type ExpenseWithDetails = Prisma.ExpenseGetPayload<{
  include: {
    attachments: true;
    registeredBy: { select: { id: true; name: true; email: true } };
  };
}>;

export interface PaginatedExpenses {
  items: ExpenseWithDetails[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ExpenseStats {
  thisMonth: { total: Prisma.Decimal; count: number };
  thisYear: { total: Prisma.Decimal; count: number };
  topCategory: { category: ExpenseCategory; total: Prisma.Decimal; percentage: number } | null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Base "not soft-deleted" filter */
const notDeleted = { deletedAt: null };

function expenseInclude() {
  return {
    attachments: true,
    registeredBy: { select: { id: true, name: true, email: true } },
  } as const;
}

/**
 * Build the storage path for an expense attachment.
 * Convention: expenses/{condominiumId}/{YYYY}/{uuid}-{sanitizedFilename}
 */
function buildStoragePath(
  condominiumId: string,
  year: number,
  uniquePrefix: string,
  filename: string,
): string {
  const sanitized = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `expenses/${condominiumId}/${year}/${uniquePrefix}-${sanitized}`;
}

/**
 * Validate a single file against expense-specific constraints.
 */
function validateAttachment(file: File): void {
  if (!EXPENSE_ALLOWED_MIME_TYPES.includes(file.type as any)) {
    throw new Error(
      `Invalid file type: ${file.type}. Allowed: PDF, JPG, PNG, WEBP.`,
    );
  }
  if (file.size > EXPENSE_MAX_FILE_SIZE) {
    throw new Error(
      `File too large: ${(file.size / 1024 / 1024).toFixed(1)}MB. Max: 10MB.`,
    );
  }
}

/**
 * Check for duplicate expenses (same condominiumId + amount + date + supplier).
 * Only matches non-deleted rows. Returns the first match or null.
 */
async function findDuplicate(
  prisma: PrismaClient,
  condominiumId: string,
  amount: number,
  date: Date,
  supplier: string | null | undefined,
  excludeId?: string,
): Promise<DuplicateWarning | undefined> {
  if (!supplier) return undefined;

  const where: Prisma.ExpenseWhereInput = {
    condominiumId,
    amount: new Prisma.Decimal(amount),
    date,
    supplier,
    ...notDeleted,
  };

  if (excludeId) {
    where.id = { not: excludeId };
  }

  const existing = await prisma.expense.findFirst({
    where,
    select: { id: true, date: true },
  });

  if (existing) {
    return { existingExpenseId: existing.id, existingDate: existing.date };
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Service functions
// ---------------------------------------------------------------------------

/**
 * Create a new expense with optional file attachments.
 */
export async function createExpense(
  prisma: PrismaClient,
  input: CreateExpenseInput,
  attachments?: File[],
): Promise<CreateExpenseResult> {
  // Validate attachment count
  if (attachments && attachments.length > EXPENSE_MAX_ATTACHMENTS) {
    throw new Error(
      `Too many attachments: ${attachments.length}. Maximum: ${EXPENSE_MAX_ATTACHMENTS}.`,
    );
  }

  // Validate each attachment
  if (attachments) {
    for (const file of attachments) {
      validateAttachment(file);
    }
  }

  // Check for duplicates (non-blocking)
  const duplicateWarning = await findDuplicate(
    prisma,
    input.condominiumId,
    input.amount,
    input.date,
    input.supplier,
  );

  // Create the expense
  const expense = await prisma.expense.create({
    data: {
      condominiumId: input.condominiumId,
      category: input.category,
      description: input.description,
      amount: new Prisma.Decimal(input.amount),
      date: input.date,
      supplier: input.supplier ?? null,
      invoiceNumber: input.invoiceNumber ?? null,
      registeredById: input.registeredById,
    },
    include: expenseInclude(),
  });

  // Upload attachments
  if (attachments && attachments.length > 0) {
    const year = input.date.getFullYear();
    for (const file of attachments) {
      const uniquePrefix = crypto.randomUUID().slice(0, 8);
      const path = buildStoragePath(input.condominiumId, year, uniquePrefix, file.name);
      const url = await uploadFile(STORAGE_BUCKET, path, file);

      await prisma.expenseAttachment.create({
        data: {
          expenseId: expense.id,
          url,
          filename: file.name,
          mimeType: file.type,
        },
      });
    }

    // Re-fetch with attachments
    const refreshed = await prisma.expense.findUnique({
      where: { id: expense.id },
      include: expenseInclude(),
    });

    return { expense: refreshed!, duplicateWarning };
  }

  return { expense, duplicateWarning };
}

/**
 * Get paginated expenses with filtering.
 */
export async function getExpenses(
  prisma: PrismaClient,
  condominiumId: string,
  filters?: ExpenseFilter,
  pagination?: PaginationParams,
): Promise<PaginatedExpenses> {
  const page = pagination?.page ?? 1;
  const pageSize = pagination?.pageSize ?? 20;
  const skip = (page - 1) * pageSize;

  const where: Prisma.ExpenseWhereInput = {
    condominiumId,
    ...notDeleted,
  };

  if (filters?.category) {
    where.category = filters.category;
  }

  if (filters?.dateFrom || filters?.dateTo) {
    where.date = {};
    if (filters.dateFrom) {
      (where.date as Prisma.DateTimeFilter).gte = filters.dateFrom;
    }
    if (filters.dateTo) {
      (where.date as Prisma.DateTimeFilter).lte = filters.dateTo;
    }
  }

  if (filters?.supplier) {
    where.supplier = filters.supplier;
  }

  if (filters?.search) {
    where.OR = [
      { description: { contains: filters.search, mode: 'insensitive' } },
      { supplier: { contains: filters.search, mode: 'insensitive' } },
    ];
  }

  const [items, total] = await Promise.all([
    prisma.expense.findMany({
      where,
      include: expenseInclude(),
      orderBy: { date: 'desc' },
      skip,
      take: pageSize,
    }),
    prisma.expense.count({ where }),
  ]);

  return { items, total, page, pageSize };
}

/**
 * Get a single expense by ID. Returns null for not-found or soft-deleted.
 */
export async function getExpenseById(
  prisma: PrismaClient,
  id: string,
): Promise<ExpenseWithDetails | null> {
  return prisma.expense.findFirst({
    where: { id, ...notDeleted },
    include: expenseInclude(),
  });
}

/**
 * Update an expense with optional attachment management.
 */
export async function updateExpense(
  prisma: PrismaClient,
  id: string,
  input: UpdateExpenseInput,
  addAttachments?: File[],
  removeAttachmentIds?: string[],
): Promise<UpdateExpenseResult> {
  // Verify expense exists and is not deleted
  const existing = await prisma.expense.findFirst({
    where: { id, ...notDeleted },
    include: { attachments: true },
  });

  if (!existing) {
    throw new Error('Expense not found.');
  }

  // Count resulting attachments after add/remove
  const currentCount = existing.attachments.length;
  const removeCount = removeAttachmentIds?.length ?? 0;
  const addCount = addAttachments?.length ?? 0;
  const resultingCount = currentCount - removeCount + addCount;

  if (resultingCount > EXPENSE_MAX_ATTACHMENTS) {
    throw new Error(
      `Too many attachments: ${resultingCount} (max ${EXPENSE_MAX_ATTACHMENTS}).`,
    );
  }

  // Validate new attachments
  if (addAttachments) {
    for (const file of addAttachments) {
      validateAttachment(file);
    }
  }

  // Check for duplicates (non-blocking)
  const duplicateWarning = await findDuplicate(
    prisma,
    existing.condominiumId,
    input.amount ?? Number(existing.amount),
    input.date ?? existing.date,
    input.supplier !== undefined ? input.supplier : existing.supplier,
    id,
  );

  // Build update data
  const updateData: Prisma.ExpenseUpdateInput = {};
  if (input.category !== undefined) updateData.category = input.category;
  if (input.description !== undefined) updateData.description = input.description;
  if (input.amount !== undefined) updateData.amount = new Prisma.Decimal(input.amount);
  if (input.date !== undefined) updateData.date = input.date;
  if (input.supplier !== undefined) updateData.supplier = input.supplier;
  if (input.invoiceNumber !== undefined) updateData.invoiceNumber = input.invoiceNumber;

  // Remove attachments from storage and DB
  if (removeAttachmentIds && removeAttachmentIds.length > 0) {
    const toRemove = existing.attachments.filter((a) =>
      removeAttachmentIds.includes(a.id),
    );

    for (const attachment of toRemove) {
      try {
        // Extract path from URL for deletion
        const url = new URL(attachment.url);
        const pathParts = url.pathname.split(`/${STORAGE_BUCKET}/`);
        if (pathParts[1]) {
          await deleteFile(STORAGE_BUCKET, pathParts[1]);
        }
      } catch {
        // Log but don't fail — the DB record will still be removed
        console.warn(`Failed to delete storage file for attachment ${attachment.id}`);
      }
    }

    await prisma.expenseAttachment.deleteMany({
      where: { id: { in: removeAttachmentIds }, expenseId: id },
    });
  }

  // Update expense fields
  const expense = await prisma.expense.update({
    where: { id },
    data: updateData,
    include: expenseInclude(),
  });

  // Upload new attachments
  if (addAttachments && addAttachments.length > 0) {
    const year = (input.date ?? existing.date).getFullYear();
    for (const file of addAttachments) {
      const uniquePrefix = crypto.randomUUID().slice(0, 8);
      const path = buildStoragePath(existing.condominiumId, year, uniquePrefix, file.name);
      const url = await uploadFile(STORAGE_BUCKET, path, file);

      await prisma.expenseAttachment.create({
        data: {
          expenseId: id,
          url,
          filename: file.name,
          mimeType: file.type,
        },
      });
    }

    // Re-fetch with updated attachments
    const refreshed = await prisma.expense.findUnique({
      where: { id },
      include: expenseInclude(),
    });
    return { expense: refreshed!, duplicateWarning };
  }

  return { expense, duplicateWarning };
}

/**
 * Soft-delete an expense by setting deletedAt. Does NOT delete storage files.
 */
export async function softDeleteExpense(
  prisma: PrismaClient,
  id: string,
): Promise<void> {
  const existing = await prisma.expense.findFirst({
    where: { id, ...notDeleted },
    select: { id: true },
  });

  if (!existing) {
    throw new Error('Expense not found.');
  }

  await prisma.expense.update({
    where: { id },
    data: { deletedAt: new Date() },
  });
}

/**
 * Get expense statistics for a condominium.
 */
export async function getExpenseStats(
  prisma: PrismaClient,
  condominiumId: string,
  options?: { month?: number; year?: number },
): Promise<ExpenseStats> {
  const now = new Date();
  const year = options?.year ?? now.getFullYear();
  const month = options?.month ?? now.getMonth() + 1; // 1-indexed

  // This month: aggregate
  const monthStart = new Date(year, month - 1, 1);
  const monthEnd = new Date(year, month, 0); // last day of month

  const thisMonthAgg = await prisma.expense.aggregate({
    where: {
      condominiumId,
      ...notDeleted,
      date: { gte: monthStart, lte: monthEnd },
    },
    _sum: { amount: true },
    _count: true,
  });

  // This year: aggregate
  const yearStart = new Date(year, 0, 1);
  const yearEnd = new Date(year, 11, 31);

  const thisYearAgg = await prisma.expense.aggregate({
    where: {
      condominiumId,
      ...notDeleted,
      date: { gte: yearStart, lte: yearEnd },
    },
    _sum: { amount: true },
    _count: true,
  });

  // Top category: group by category for this year
  const categoryTotals = await prisma.expense.groupBy({
    by: ['category'],
    where: {
      condominiumId,
      ...notDeleted,
      date: { gte: yearStart, lte: yearEnd },
    },
    _sum: { amount: true },
    orderBy: { _sum: { amount: 'desc' } },
    take: 1,
  });

  const yearTotal = thisYearAgg._sum.amount ?? new Prisma.Decimal(0);

  let topCategory: ExpenseStats['topCategory'] = null;
  const topCat = categoryTotals[0];
  if (topCat && topCat._sum.amount) {
    const catTotal = topCat._sum.amount;
    const percentage = yearTotal.gt(0)
      ? catTotal.div(yearTotal).mul(100).toNumber()
      : 0;

    topCategory = {
      category: topCat.category,
      total: catTotal,
      percentage: Math.round(percentage),
    };
  }

  return {
    thisMonth: {
      total: thisMonthAgg._sum.amount ?? new Prisma.Decimal(0),
      count: thisMonthAgg._count,
    },
    thisYear: {
      total: thisYearAgg._sum.amount ?? new Prisma.Decimal(0),
      count: thisYearAgg._count,
    },
    topCategory,
  };
}

/**
 * List distinct suppliers for a condominium (for filter dropdown).
 */
export async function listSuppliers(
  prisma: PrismaClient,
  condominiumId: string,
): Promise<string[]> {
  const results = await prisma.expense.findMany({
    where: {
      condominiumId,
      ...notDeleted,
      supplier: { not: null },
    },
    select: { supplier: true },
    distinct: ['supplier'],
    orderBy: { supplier: 'asc' },
  });

  return results
    .map((r) => r.supplier)
    .filter((s): s is string => s !== null);
}
