import { z } from 'zod';
import { PaymentMethod } from '@prisma/client';

// Create schema for new Payment
export const paymentCreateSchema = z.object({
  condominiumId: z.string().uuid('Condominium ID must be a valid UUID'),
  chargeId: z.string().uuid('Charge ID must be a valid UUID'),
  unitId: z.string().uuid('Unit ID must be a valid UUID'),
  amount: z
    .number()
    .positive('Amount must be a positive number')
    .multipleOf(0.01, 'Amount must have at most 2 decimal places'),
  method: z.nativeEnum(PaymentMethod, {
    errorMap: () => ({ message: 'Invalid payment method' }),
  }),
  reference: z.string().optional().nullable(),
  paymentDate: z.coerce.date(),
  registeredById: z.string().uuid('Registered by ID must be a valid UUID'),
  receiptNumber: z.string().min(1, 'Receipt number is required'),
  receiptSentAt: z.coerce.date().optional().nullable(),
  notes: z.string().optional().nullable(),
});

// Update schema for Payment (all fields optional)
export const paymentUpdateSchema = paymentCreateSchema.partial();

// Filter schema for listing/searching Payment
export const paymentFilterSchema = z.object({
  condominiumId: z.string().uuid().optional(),
  chargeId: z.string().uuid().optional(),
  unitId: z.string().uuid().optional(),
  method: z.nativeEnum(PaymentMethod).optional(),
});

// Type exports
export type CreatePayment = z.infer<typeof paymentCreateSchema>;
export type UpdatePayment = z.infer<typeof paymentUpdateSchema>;
export type FilterPayment = z.infer<typeof paymentFilterSchema>;
