import { z } from 'zod';
import { ExpenseCategory } from '@prisma/client';

// Create schema for new Expense
export const expenseCreateSchema = z.object({
  condominiumId: z.string().uuid('Condominium ID must be a valid UUID'),
  category: z.nativeEnum(ExpenseCategory, {
    errorMap: () => ({ message: 'Invalid expense category' }),
  }),
  description: z.string().min(1, 'Description is required'),
  amount: z
    .number()
    .positive('Amount must be a positive number')
    .multipleOf(0.01, 'Amount must have at most 2 decimal places'),
  date: z.coerce.date(),
  supplier: z.string().optional().nullable(),
  invoiceNumber: z.string().optional().nullable(),
  attachmentUrl: z.string().url('Attachment URL must be valid').optional().nullable(),
  registeredById: z.string().uuid('Registered by ID must be a valid UUID'),
});

// Update schema for Expense (all fields optional)
export const expenseUpdateSchema = expenseCreateSchema.partial();

// Filter schema for listing/searching Expense
export const expenseFilterSchema = z.object({
  condominiumId: z.string().uuid().optional(),
  category: z.nativeEnum(ExpenseCategory).optional(),
  supplier: z.string().optional(),
});

// Type exports
export type CreateExpense = z.infer<typeof expenseCreateSchema>;
export type UpdateExpense = z.infer<typeof expenseUpdateSchema>;
export type FilterExpense = z.infer<typeof expenseFilterSchema>;
