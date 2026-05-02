import { Prisma } from '@prisma/client';
import type { PrismaClient, BudgetCategory } from '@prisma/client';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** The sortOrder value that keeps the system "Others" category always last. */
const SYSTEM_CATEGORY_SORT_ORDER = 2147483647;

/** The name of the auto-created system catch-all category (ADR-2). */
const SYSTEM_CATEGORY_NAME = 'Others';

// ---------------------------------------------------------------------------
// Input types
// ---------------------------------------------------------------------------

export interface CreateCategoryData {
  name: string;
  budgetId: string;
  plannedAmount?: number | string;
  group?: string | null;
  sortOrder?: number;
}

export interface UpdateCategoryData {
  name?: string;
  group?: string | null;
  plannedAmount?: number | string;
}

export interface CategorySummary {
  totalPlannedAmount: Prisma.Decimal;
  count: number;
}

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

/**
 * Ensure the parent budget exists and is in DRAFT status.
 * Throws a descriptive error if not found or not DRAFT.
 */
async function assertBudgetDraft(prisma: PrismaClient, budgetId: string): Promise<void> {
  const budget = await prisma.annualBudget.findUniqueOrThrow({ where: { id: budgetId } });
  if (budget.status !== 'DRAFT') {
    throw new Error(
      `Budget ${budgetId} is ${budget.status}. Categories can only be modified on DRAFT budgets.`,
    );
  }
}

// ---------------------------------------------------------------------------
// CRUD operations
// ---------------------------------------------------------------------------

/**
 * Create a new category within a DRAFT budget.
 *
 * On the first user-created category, automatically creates the system
 * "Others" catch-all category (isSystem: true, sortOrder: MAX_INT) per ADR-2.
 */
export async function createCategory(
  prisma: PrismaClient,
  data: CreateCategoryData,
): Promise<BudgetCategory> {
  await assertBudgetDraft(prisma, data.budgetId);

  // Check whether a system "Others" category already exists
  const existingSystemCategory = await prisma.budgetCategory.findFirst({
    where: { budgetId: data.budgetId, isSystem: true },
  });

  // Create the user category first
  const category = await prisma.budgetCategory.create({
    data: {
      budgetId: data.budgetId,
      name: data.name,
      group: data.group ?? null,
      plannedAmount: new Prisma.Decimal(data.plannedAmount ?? 0),
      sortOrder: data.sortOrder ?? 0,
      isSystem: false,
    },
  });

  // Auto-create system "Others" category on first user category creation
  if (!existingSystemCategory) {
    await prisma.budgetCategory.create({
      data: {
        budgetId: data.budgetId,
        name: SYSTEM_CATEGORY_NAME,
        group: null,
        plannedAmount: new Prisma.Decimal(0),
        sortOrder: SYSTEM_CATEGORY_SORT_ORDER,
        isSystem: true,
      },
    });
  }

  return category;
}

/**
 * Update an existing category.
 *
 * Guards:
 * - Parent budget must be DRAFT.
 * - System categories cannot have their name changed.
 * - System categories CAN have plannedAmount and group updated.
 */
export async function updateCategory(
  prisma: PrismaClient,
  id: string,
  data: UpdateCategoryData,
): Promise<BudgetCategory> {
  const category = await prisma.budgetCategory.findUniqueOrThrow({ where: { id } });

  await assertBudgetDraft(prisma, category.budgetId);

  if (category.isSystem && data.name !== undefined) {
    throw new Error(
      `System category "${category.name}" cannot be renamed. Only plannedAmount and group are editable.`,
    );
  }

  return prisma.budgetCategory.update({
    where: { id },
    data: {
      ...(data.name !== undefined && !category.isSystem && { name: data.name }),
      ...(data.group !== undefined && { group: data.group }),
      ...(data.plannedAmount !== undefined && {
        plannedAmount: new Prisma.Decimal(data.plannedAmount),
      }),
    },
  });
}

/**
 * Delete a category by ID.
 *
 * Guards:
 * - Parent budget must be DRAFT.
 * - System categories cannot be deleted.
 */
export async function deleteCategory(prisma: PrismaClient, id: string): Promise<void> {
  const category = await prisma.budgetCategory.findUniqueOrThrow({ where: { id } });

  await assertBudgetDraft(prisma, category.budgetId);

  if (category.isSystem) {
    throw new Error(
      `System category "${category.name}" cannot be deleted.`,
    );
  }

  await prisma.budgetCategory.delete({ where: { id } });
}

/**
 * List all categories for a budget, ordered by sortOrder ascending.
 * The system "Others" category (sortOrder = MAX_INT) will always sort last.
 */
export async function listCategories(
  prisma: PrismaClient,
  budgetId: string,
): Promise<BudgetCategory[]> {
  return prisma.budgetCategory.findMany({
    where: { budgetId },
    orderBy: { sortOrder: 'asc' },
  });
}

/**
 * Reorder categories by providing an ordered array of IDs.
 *
 * The system category is excluded from reordering — it always stays last.
 * IDs in orderedIds that belong to system categories are silently ignored.
 */
export async function reorderCategories(
  prisma: PrismaClient,
  budgetId: string,
  orderedIds: string[],
): Promise<void> {
  // Fetch all non-system categories for this budget
  const userCategories = await prisma.budgetCategory.findMany({
    where: { budgetId, isSystem: false },
    select: { id: true },
  });
  const userCategoryIds = new Set(userCategories.map((c) => c.id));

  // Filter out any system category IDs from orderedIds
  const filteredIds = orderedIds.filter((id) => userCategoryIds.has(id));

  // Update sortOrder for each valid user category
  await Promise.all(
    filteredIds.map((id, index) =>
      prisma.budgetCategory.update({
        where: { id },
        data: { sortOrder: index },
      }),
    ),
  );
}

/**
 * Copy categories (name, group, sortOrder) from a source budget to a target budget.
 * Amounts are NOT copied — they start at 0 on the target budget.
 * A fresh system "Others" category is auto-created on the target.
 *
 * Note: Both budgets must exist; target must be DRAFT.
 */
export async function copyFromPreviousBudget(
  prisma: PrismaClient,
  sourceBudgetId: string,
  targetBudgetId: string,
): Promise<BudgetCategory[]> {
  await assertBudgetDraft(prisma, targetBudgetId);

  // Fetch non-system categories from source, ordered by sortOrder
  const sourceCategories = await prisma.budgetCategory.findMany({
    where: { budgetId: sourceBudgetId, isSystem: false },
    orderBy: { sortOrder: 'asc' },
  });

  const createdCategories: BudgetCategory[] = [];

  // Copy each user category — reset plannedAmount to 0
  for (const src of sourceCategories) {
    const created = await prisma.budgetCategory.create({
      data: {
        budgetId: targetBudgetId,
        name: src.name,
        group: src.group,
        plannedAmount: new Prisma.Decimal(0),
        sortOrder: src.sortOrder,
        isSystem: false,
      },
    });
    createdCategories.push(created);
  }

  // Always create a fresh system "Others" category on the target
  await prisma.budgetCategory.create({
    data: {
      budgetId: targetBudgetId,
      name: SYSTEM_CATEGORY_NAME,
      group: null,
      plannedAmount: new Prisma.Decimal(0),
      sortOrder: SYSTEM_CATEGORY_SORT_ORDER,
      isSystem: true,
    },
  });

  return createdCategories;
}

/**
 * Return total planned amount and count of categories for a budget.
 */
export async function getCategorySummary(
  prisma: PrismaClient,
  budgetId: string,
): Promise<CategorySummary> {
  const categories = await prisma.budgetCategory.findMany({
    where: { budgetId },
    select: { plannedAmount: true },
  });

  const totalPlannedAmount = categories.reduce(
    (sum, c) => sum.add(c.plannedAmount),
    new Prisma.Decimal(0),
  );

  return {
    totalPlannedAmount,
    count: categories.length,
  };
}

/**
 * Return the system "Others" category for a budget, or null if none exists.
 */
export async function getSystemCategory(
  prisma: PrismaClient,
  budgetId: string,
): Promise<BudgetCategory | null> {
  return prisma.budgetCategory.findFirst({
    where: { budgetId, isSystem: true },
  });
}
