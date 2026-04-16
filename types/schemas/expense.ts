import { z } from 'zod';
import { ExpenseCategory } from '@prisma/client';

// ---------------------------------------------------------------------------
// Allowed attachment MIME types (stricter than lib/storage.ts)
// ---------------------------------------------------------------------------

export const EXPENSE_ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const EXPENSE_MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
export const EXPENSE_MAX_ATTACHMENTS = 10;

// ---------------------------------------------------------------------------
// Create schema for new Expense
// ---------------------------------------------------------------------------

export const expenseCreateSchema = z.object({
  condominiumId: z.string().uuid('Condominium ID must be a valid UUID'),
  category: z.nativeEnum(ExpenseCategory),
  description: z.string().min(3, 'Description must be at least 3 characters'),
  amount: z
    .number()
    .positive('Amount must be a positive number')
    .multipleOf(0.01, 'Amount must have at most 2 decimal places'),
  date: z.coerce.date(),
  supplier: z.string().optional().nullable(),
  invoiceNumber: z.string().optional().nullable(),
  registeredById: z.string().uuid('Registered by ID must be a valid UUID'),
});

// ---------------------------------------------------------------------------
// Update schema for Expense (all fields optional except id)
// ---------------------------------------------------------------------------

export const expenseUpdateSchema = z.object({
  category: z.nativeEnum(ExpenseCategory).optional(),
  description: z.string().min(3, 'Description must be at least 3 characters').optional(),
  amount: z
    .number()
    .positive('Amount must be a positive number')
    .multipleOf(0.01, 'Amount must have at most 2 decimal places')
    .optional(),
  date: z.coerce.date().optional(),
  supplier: z.string().optional().nullable(),
  invoiceNumber: z.string().optional().nullable(),
});

// ---------------------------------------------------------------------------
// Filter schema for listing/searching Expenses
// ---------------------------------------------------------------------------

export const expenseFilterSchema = z.object({
  category: z.nativeEnum(ExpenseCategory).optional(),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  supplier: z.string().optional(),
  search: z.string().optional(),
});

// ---------------------------------------------------------------------------
// Stats input schema
// ---------------------------------------------------------------------------

export const expenseStatsInputSchema = z.object({
  month: z.number().int().min(1).max(12).optional(),
  year: z.number().int().min(2000).max(2100).optional(),
});

// ---------------------------------------------------------------------------
// Type exports
// ---------------------------------------------------------------------------

export type CreateExpense = z.infer<typeof expenseCreateSchema>;
export type UpdateExpense = z.infer<typeof expenseUpdateSchema>;
export type FilterExpense = z.infer<typeof expenseFilterSchema>;
export type ExpenseStatsInput = z.infer<typeof expenseStatsInputSchema>;
