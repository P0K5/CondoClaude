import { z } from 'zod';
import { QuotaType, DistributionMethod } from '@prisma/client';

// Create schema for new Quota
export const quotaCreateSchema = z.object({
  condominiumId: z.string().uuid('Condominium ID must be a valid UUID'),
  type: z.nativeEnum(QuotaType),
  description: z.string().min(1, 'Description is required'),
  totalAmount: z
    .number()
    .positive('Total amount must be a positive number')
    .multipleOf(0.01, 'Total amount must have at most 2 decimal places'),
  distributionMethod: z.nativeEnum(DistributionMethod),
  periodStart: z.coerce.date(),
  periodEnd: z.coerce.date(),
  dueDate: z.coerce.date(),
  isRecurring: z.boolean().default(false),
}).refine(
  (data) => data.periodStart < data.periodEnd,
  { message: 'Period start must be before period end', path: ['periodEnd'] }
);

// Update schema for Quota (all fields optional)
export const quotaUpdateSchema = z.object({
  condominiumId: z.string().uuid('Condominium ID must be a valid UUID').optional(),
  type: z.nativeEnum(QuotaType).optional(),
  description: z.string().min(1, 'Description is required').optional(),
  totalAmount: z
    .number()
    .positive('Total amount must be a positive number')
    .multipleOf(0.01, 'Total amount must have at most 2 decimal places')
    .optional(),
  distributionMethod: z.nativeEnum(DistributionMethod).optional(),
  periodStart: z.coerce.date().optional(),
  periodEnd: z.coerce.date().optional(),
  dueDate: z.coerce.date().optional(),
  isRecurring: z.boolean().optional(),
}).refine(
  (data) => !data.periodStart || !data.periodEnd || data.periodStart < data.periodEnd,
  { message: 'Period start must be before period end', path: ['periodEnd'] }
);

// Filter schema for listing/searching Quota
export const quotaFilterSchema = z.object({
  condominiumId: z.string().uuid().optional(),
  type: z.nativeEnum(QuotaType).optional(),
  distributionMethod: z.nativeEnum(DistributionMethod).optional(),
  isRecurring: z.boolean().optional(),
});

// Type exports
export type CreateQuota = z.infer<typeof quotaCreateSchema>;
export type UpdateQuota = z.infer<typeof quotaUpdateSchema>;
export type FilterQuota = z.infer<typeof quotaFilterSchema>;
