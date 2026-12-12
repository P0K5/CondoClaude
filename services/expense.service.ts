import { Prisma, ExpenseCategory } from "@prisma/client";
import type { PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { uploadFile, deleteFile } from "@/lib/storage";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const EXPENSE_BUCKET = "condogest-files";
const MAX_ATTACHMENTS = 10;
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
];

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ExpenseWithDetails = Prisma.ExpenseGetPayload<{
  include: {
    registeredBy: { select: { id: true; name: true; email: true } };
    attachments: true;
    budgetCategory: { select: { id: true; name: true; group: true } };
  };
}>;

export interface ExpenseFilter {
  category?: ExpenseCategory;
  supplier?: string;
  search?: string;
  dateFrom?: Date;
  dateTo?: Date;
}

export interface PaginationParams {
  page?: number;
  pageSize?: number;
}

export interface PaginatedExpenses {
  expenses: ExpenseWithDetails[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface CreateExpenseData {
  condominiumId: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  date: Date;
  supplier?: string | null;
  invoiceNumber?: string | null;
  registeredById: string;
  budgetCategoryId?: string | null;
}

export interface UpdateExpenseData {
  category?: ExpenseCategory;
  description?: string;
  amount?: number;
  date?: Date;
  supplier?: string | null;
  invoiceNumber?: string | null;
  budgetCategoryId?: string | null;
}

export interface DuplicateWarning {
  existingExpenseId: string;
  existingDate: Date;
}

export interface ExpenseResult {
  expense: ExpenseWithDetails;
  duplicateWarning?: DuplicateWarning;
}

export interface ExpenseStats {
  thisMonth: { total: Prisma.Decimal; count: number };
  thisYear: { total: Prisma.Decimal; count: number };
  topCategory: {
    category: ExpenseCategory;
    total: Prisma.Decimal;
    percentage: number;
  } | null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 100);
}

function buildStoragePath(
  condominiumId: string,
  year: number,
  filename: string,
): string {
  const uuid = crypto.randomUUID();
  const safe = sanitizeFilename(filename);
  return `expenses/${condominiumId}/${year}/${uuid}-${safe}`;
}

function extractPathFromUrl(url: string): string {
  // URL format: {supabaseUrl}/storage/v1/object/public/{bucket}/{path}
  const marker = `/storage/v1/object/public/${EXPENSE_BUCKET}/`;
  const idx = url.indexOf(marker);
  if (idx === -1) return url;
  return url.slice(idx + marker.length);
}

async function checkDuplicate(
  db: PrismaClient,
  condominiumId: string,
  amount: number,
  date: Date,
  supplier: string | null | undefined,
  excludeId?: string,
): Promise<DuplicateWarning | undefined> {
  if (!supplier) return undefined;
  const existing = await db.expense.findFirst({
    where: {
      condominiumId,
      amount: new Prisma.Decimal(amount),
      date,
      supplier,
      deletedAt: null,
      ...(excludeId ? { NOT: { id: excludeId } } : {}),
    },
    select: { id: true, date: true },
  });
  if (!existing) return undefined;
  return { existingExpenseId: existing.id, existingDate: existing.date };
}

async function uploadAttachments(
  files: File[],
  condominiumId: string,
  year: number,
): Promise<{ url: string; filename: string; mimeType: string }[]> {
  const results: { url: string; filename: string; mimeType: string }[] = [];
  for (const file of files) {
    if (file.size > MAX_FILE_SIZE) {
      throw new Error(`File "${file.name}" exceeds 10MB limit.`);
    }
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      throw new Error(
        `File "${file.name}" has unsupported type: ${file.type}.`,
      );
    }
    const path = buildStoragePath(condominiumId, year, file.name);
    const url = await uploadFile(EXPENSE_BUCKET, path, file);
    results.push({ url, filename: file.name, mimeType: file.type });
  }
  return results;
}

const includeDetails = {
  registeredBy: { select: { id: true, name: true, email: true } },
  attachments: true,
  budgetCategory: { select: { id: true, name: true, group: true } },
} as const;

// ---------------------------------------------------------------------------
// createExpense
// ---------------------------------------------------------------------------

export async function createExpense(
  input: CreateExpenseData,
  attachments?: File[],
): Promise<ExpenseResult> {
  const duplicateWarning = await checkDuplicate(
    prisma,
    input.condominiumId,
    input.amount,
    input.date,
    input.supplier,
  );

  const year = input.date.getFullYear();
  const uploadedFiles =
    attachments && attachments.length > 0
      ? await uploadAttachments(attachments, input.condominiumId, year)
      : [];

  if (uploadedFiles.length > MAX_ATTACHMENTS) {
    throw new Error(`Maximum ${MAX_ATTACHMENTS} attachments per expense.`);
  }

  // Auto-assign to "Others" system category if no category given and an active budget exists
  let resolvedBudgetCategoryId = input.budgetCategoryId ?? null;
  if (!resolvedBudgetCategoryId) {
    const fiscalYear = input.date.getFullYear();
    const activeBudget = await prisma.annualBudget.findFirst({
      where: {
        condominiumId: input.condominiumId,
        fiscalYear,
        status: "ACTIVE",
      },
      select: { id: true },
    });
    if (activeBudget) {
      const othersCategory = await prisma.budgetCategory.findFirst({
        where: { budgetId: activeBudget.id, isSystem: true },
        select: { id: true },
      });
      if (othersCategory) resolvedBudgetCategoryId = othersCategory.id;
    }
  }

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
      budgetCategoryId: resolvedBudgetCategoryId,
      attachments: {
        create: uploadedFiles.map((f) => ({
          url: f.url,
          filename: f.filename,
          mimeType: f.mimeType,
        })),
      },
    },
    include: includeDetails,
  });

  return { expense, duplicateWarning };
}

// ---------------------------------------------------------------------------
// getExpenses
// ---------------------------------------------------------------------------

export async function getExpenses(
  condominiumId: string,
  filters: ExpenseFilter = {},
  pagination: PaginationParams = {},
): Promise<PaginatedExpenses> {
  const page = Math.max(1, pagination.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, pagination.pageSize ?? 20));
  const skip = (page - 1) * pageSize;

  const where: Prisma.ExpenseWhereInput = {
    condominiumId,
    deletedAt: null,
    ...(filters.category ? { category: filters.category } : {}),
    ...(filters.supplier ? { supplier: filters.supplier } : {}),
    ...(filters.search
      ? {
          OR: [
            { description: { contains: filters.search, mode: "insensitive" } },
            { supplier: { contains: filters.search, mode: "insensitive" } },
          ],
        }
      : {}),
    ...(filters.dateFrom || filters.dateTo
      ? {
          date: {
            ...(filters.dateFrom ? { gte: filters.dateFrom } : {}),
            ...(filters.dateTo ? { lte: filters.dateTo } : {}),
          },
        }
      : {}),
  };

  const [expenses, total] = await prisma.$transaction([
    prisma.expense.findMany({
      where,
      include: includeDetails,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip,
      take: pageSize,
    }),
    prisma.expense.count({ where }),
  ]);

  return {
    expenses,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  };
}

// ---------------------------------------------------------------------------
// getExpenseById
// ---------------------------------------------------------------------------

export async function getExpenseById(
  id: string,
): Promise<ExpenseWithDetails | null> {
  return prisma.expense.findFirst({
    where: { id, deletedAt: null },
    include: includeDetails,
  });
}

// ---------------------------------------------------------------------------
// updateExpense
// ---------------------------------------------------------------------------

export async function updateExpense(
  id: string,
  condominiumId: string,
  input: UpdateExpenseData,
  addAttachments?: File[],
  removeAttachmentIds?: string[],
): Promise<ExpenseResult> {
  const existing = await prisma.expense.findFirst({
    where: { id, condominiumId, deletedAt: null },
    include: { attachments: true },
  });
  if (!existing) throw new Error("Expense not found.");

  // Validate attachment count
  const existingCount = existing.attachments.length;
  const removingCount = removeAttachmentIds?.length ?? 0;
  const addingCount = addAttachments?.length ?? 0;
  const finalCount = existingCount - removingCount + addingCount;
  if (finalCount > MAX_ATTACHMENTS) {
    throw new Error(`Maximum ${MAX_ATTACHMENTS} attachments per expense.`);
  }

  const amount = input.amount ?? Number(existing.amount);
  const date = input.date ?? existing.date;
  const supplier = "supplier" in input ? input.supplier : existing.supplier;

  const duplicateWarning = await checkDuplicate(
    prisma,
    condominiumId,
    amount,
    date,
    supplier,
    id,
  );

  // Upload new attachments
  const year = date.getFullYear();
  const uploadedFiles =
    addAttachments && addAttachments.length > 0
      ? await uploadAttachments(addAttachments, condominiumId, year)
      : [];

  // Remove attachments from storage
  if (removeAttachmentIds && removeAttachmentIds.length > 0) {
    const toRemove = existing.attachments.filter((a) =>
      removeAttachmentIds.includes(a.id),
    );
    await Promise.all(
      toRemove.map((a) =>
        deleteFile(EXPENSE_BUCKET, extractPathFromUrl(a.url)).catch(() => {}),
      ),
    );
  }

  const expense = await prisma.expense.update({
    where: { id },
    data: {
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
      ...(input.amount !== undefined
        ? { amount: new Prisma.Decimal(input.amount) }
        : {}),
      ...(input.date !== undefined ? { date: input.date } : {}),
      ...("supplier" in input ? { supplier: input.supplier ?? null } : {}),
      ...("invoiceNumber" in input
        ? { invoiceNumber: input.invoiceNumber ?? null }
        : {}),
      ...("budgetCategoryId" in input
        ? { budgetCategoryId: input.budgetCategoryId ?? null }
        : {}),
      attachments: {
        ...(removeAttachmentIds && removeAttachmentIds.length > 0
          ? { deleteMany: { id: { in: removeAttachmentIds } } }
          : {}),
        ...(uploadedFiles.length > 0
          ? {
              create: uploadedFiles.map((f) => ({
                url: f.url,
                filename: f.filename,
                mimeType: f.mimeType,
              })),
            }
          : {}),
      },
    },
    include: includeDetails,
  });

  return { expense, duplicateWarning };
}

// ---------------------------------------------------------------------------
// softDeleteExpense
// ---------------------------------------------------------------------------

export async function softDeleteExpense(
  id: string,
  condominiumId: string,
): Promise<void> {
  const existing = await prisma.expense.findFirst({
    where: { id, condominiumId, deletedAt: null },
  });
  if (!existing) throw new Error("Expense not found.");

  await prisma.expense.update({
    where: { id },
    data: { deletedAt: new Date() },
  });
}

// ---------------------------------------------------------------------------
// getExpenseStats
// ---------------------------------------------------------------------------

export async function getExpenseStats(
  condominiumId: string,
  opts: { month?: number; year?: number } = {},
): Promise<ExpenseStats> {
  const now = new Date();
  const year = opts.year ?? now.getFullYear();
  const month = opts.month ?? now.getMonth() + 1;

  const monthStart = new Date(year, month - 1, 1);
  const monthEnd = new Date(year, month, 0, 23, 59, 59, 999);
  const yearStart = new Date(year, 0, 1);
  const yearEnd = new Date(year, 11, 31, 23, 59, 59, 999);

  const [monthlyRaw, yearlyRaw, categoryRaw] = await prisma.$transaction([
    prisma.expense.aggregate({
      where: {
        condominiumId,
        deletedAt: null,
        date: { gte: monthStart, lte: monthEnd },
      },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.expense.aggregate({
      where: {
        condominiumId,
        deletedAt: null,
        date: { gte: yearStart, lte: yearEnd },
      },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.expense.groupBy({
      by: ["category"],
      where: {
        condominiumId,
        deletedAt: null,
        date: { gte: yearStart, lte: yearEnd },
      },
      _sum: { amount: true },
      orderBy: { _sum: { amount: "desc" } },
      take: 1,
    }),
  ]);

  const yearlyTotal = yearlyRaw._sum.amount ?? new Prisma.Decimal(0);
  const topCategoryRaw = categoryRaw[0];
  const topCategory = topCategoryRaw?.category
    ? {
        category: topCategoryRaw.category,
        total: topCategoryRaw._sum?.amount ?? new Prisma.Decimal(0),
        percentage: yearlyTotal.gt(0)
          ? Math.round(
              (Number(topCategoryRaw._sum?.amount ?? 0) / Number(yearlyTotal)) *
                100,
            )
          : 0,
      }
    : null;

  return {
    thisMonth: {
      total: monthlyRaw._sum.amount ?? new Prisma.Decimal(0),
      count: monthlyRaw._count,
    },
    thisYear: {
      total: yearlyTotal,
      count: yearlyRaw._count,
    },
    topCategory,
  };
}

// ---------------------------------------------------------------------------
// listSuppliers
// ---------------------------------------------------------------------------

export async function listSuppliers(condominiumId: string): Promise<string[]> {
  const rows = await prisma.expense.findMany({
    where: { condominiumId, deletedAt: null, supplier: { not: null } },
    select: { supplier: true },
    distinct: ["supplier"],
    orderBy: { supplier: "asc" },
  });
  return rows.map((r) => r.supplier as string);
}
