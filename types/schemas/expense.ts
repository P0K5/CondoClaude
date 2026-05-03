import { z } from 'zod';
import { ExpenseCategory } from '@prisma/client';

// ---------------------------------------------------------------------------
// Create schema — requires explicit category, description, amount, date
// ---------------------------------------------------------------------------

export const expenseCreateSchema = z.object({
  category: z.nativeEnum(ExpenseCategory),
  description: z.string().min(3, 'Description must be at least 3 characters'),
  amount: z
    .number()
    .positive('Amount must be a positive number')
    .multipleOf(0.01, 'Amount must have at most 2 decimal places'),
  date: z.coerce.date().refine((d) => d <= new Date(), {
    message: 'Date cannot be in the future',
  }),
  supplier: z.string().optional().nullable(),
  invoiceNumber: z.string().optional().nullable(),
  budgetCategoryId: z.string().optional().nullable(),
});

// Update schema — all fields optional for partial updates
export const expenseUpdateSchema = expenseCreateSchema.partial();

// ---------------------------------------------------------------------------
// Filter schema — for listing/searching
// ---------------------------------------------------------------------------

export const expenseFilterSchema = z.object({
  category: z.nativeEnum(ExpenseCategory).optional(),
  supplier: z.string().optional(),
  search: z.string().optional(),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
});

// ---------------------------------------------------------------------------
// Stats input schema
// ---------------------------------------------------------------------------

export const expenseStatsSchema = z.object({
  month: z.number().int().min(1).max(12).optional(),
  year: z.number().int().min(2000).max(2100).optional(),
});

// ---------------------------------------------------------------------------
// Type exports
// ---------------------------------------------------------------------------

export type CreateExpense = z.infer<typeof expenseCreateSchema>;
export type UpdateExpense = z.infer<typeof expenseUpdateSchema>;
export type FilterExpense = z.infer<typeof expenseFilterSchema>;
export type ExpenseStatsInput = z.infer<typeof expenseStatsSchema>;
