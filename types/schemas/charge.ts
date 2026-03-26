import { z } from 'zod';
import { ChargeStatus } from '@prisma/client';

// Create schema for new Charge
export const chargeCreateSchema = z.object({
  condominiumId: z.string().uuid('Condominium ID must be a valid UUID'),
  quotaId: z.string().uuid('Quota ID must be a valid UUID'),
  unitId: z.string().uuid('Unit ID must be a valid UUID'),
  amount: z
    .number()
    .positive('Amount must be a positive number')
    .multipleOf(0.01, 'Amount must have at most 2 decimal places'),
  status: z.nativeEnum(ChargeStatus, {
    errorMap: () => ({ message: 'Invalid charge status' }),
  }).default('PENDING' as const),
  paidAmount: z
    .number()
    .nonnegative('Paid amount must be non-negative')
    .multipleOf(0.01, 'Paid amount must have at most 2 decimal places')
    .default(0),
  paidAt: z.coerce.date().optional().nullable(),
  dueDate: z.coerce.date(),
});

// Update schema for Charge (all fields optional)
export const chargeUpdateSchema = chargeCreateSchema.partial();

// Filter schema for listing/searching Charge
export const chargeFilterSchema = z.object({
  condominiumId: z.string().uuid().optional(),
  quotaId: z.string().uuid().optional(),
  unitId: z.string().uuid().optional(),
  status: z.nativeEnum(ChargeStatus).optional(),
});

// Type exports
export type CreateCharge = z.infer<typeof chargeCreateSchema>;
export type UpdateCharge = z.infer<typeof chargeUpdateSchema>;
export type FilterCharge = z.infer<typeof chargeFilterSchema>;
