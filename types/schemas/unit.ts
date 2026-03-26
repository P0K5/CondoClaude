import { z } from 'zod';
import { UnitType } from '@prisma/client';

// Create schema for new Unit
export const unitCreateSchema = z.object({
  condominiumId: z.string().uuid('Condominium ID must be a valid UUID'),
  identifier: z.string().min(1, 'Unit identifier is required'),
  type: z.nativeEnum(UnitType, {
    errorMap: () => ({ message: 'Invalid unit type' }),
  }),
  floor: z.string().optional().nullable(),
  permilage: z
    .number()
    .min(0, 'Permilage must be between 0 and 1000')
    .max(1000, 'Permilage must be between 0 and 1000')
    .multipleOf(0.001, 'Permilage must have at most 3 decimal places'),
  area: z
    .number()
    .positive('Area must be a positive number')
    .multipleOf(0.01, 'Area must have at most 2 decimal places')
    .optional()
    .nullable(),
  currentOwnerId: z.string().uuid('Owner ID must be a valid UUID').optional().nullable(),
  isActive: z.boolean().default(true),
});

// Update schema for Unit (all fields optional)
export const unitUpdateSchema = unitCreateSchema.partial();

// Filter schema for listing/searching Unit
export const unitFilterSchema = z.object({
  condominiumId: z.string().uuid().optional(),
  identifier: z.string().optional(),
  type: z.nativeEnum(UnitType).optional(),
  isActive: z.boolean().optional(),
});

// Type exports
export type CreateUnit = z.infer<typeof unitCreateSchema>;
export type UpdateUnit = z.infer<typeof unitUpdateSchema>;
export type FilterUnit = z.infer<typeof unitFilterSchema>;
