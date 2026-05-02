import { z } from 'zod';

// ---------------------------------------------------------------------------
// Create schema — requires name and budgetId; plannedAmount and sortOrder
// default to 0; group is optional
// ---------------------------------------------------------------------------

export const createBudgetCategorySchema = z.object({
  name: z.string().min(1, 'Name is required').max(100, 'Name must be at most 100 characters'),
  budgetId: z.string().min(1, 'Budget ID is required'),
  plannedAmount: z
    .number()
    .min(0, 'Planned amount must be >= 0')
    .multipleOf(0.01, 'Planned amount must have at most 2 decimal places')
    .optional()
    .default(0),
  group: z.string().optional().nullable(),
  sortOrder: z
    .number()
    .int('Sort order must be an integer')
    .min(0, 'Sort order must be >= 0')
    .optional(),
});

// Update schema — all fields optional for partial updates
export const updateBudgetCategorySchema = createBudgetCategorySchema
  .omit({ budgetId: true })
  .partial();

// ---------------------------------------------------------------------------
// Reorder schema — budgetId + ordered list of category IDs
// ---------------------------------------------------------------------------

export const reorderBudgetCategoriesSchema = z.object({
  budgetId: z.string().min(1, 'Budget ID is required'),
  orderedIds: z
    .array(z.string().min(1))
    .min(1, 'At least one category ID is required'),
});

// ---------------------------------------------------------------------------
// Type exports
// ---------------------------------------------------------------------------

export type CreateBudgetCategory = z.infer<typeof createBudgetCategorySchema>;
export type UpdateBudgetCategory = z.infer<typeof updateBudgetCategorySchema>;
export type ReorderBudgetCategories = z.infer<typeof reorderBudgetCategoriesSchema>;
