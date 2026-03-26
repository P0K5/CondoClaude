import { z } from 'zod';

// Create schema for new Condominium
export const condominiumCreateSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  address: z.string().min(1, 'Address is required'),
  nif: z.string().regex(/^\d{9}$/, 'NIF must be 9 digits'),
  iban: z.string().optional().nullable(),
  fiscalYear: z.number().int().positive('Fiscal year must be a positive number'),
  reserveFundPercentage: z
    .number()
    .nonnegative('Reserve fund percentage must be non-negative')
    .max(100, 'Reserve fund percentage must not exceed 100'),
  settings: z.record(z.string(), z.unknown()).optional().default({}),
});

// Update schema for Condominium (all fields optional)
export const condominiumUpdateSchema = condominiumCreateSchema.partial();

// Filter schema for listing/searching Condominium
export const condominiumFilterSchema = z.object({
  name: z.string().optional(),
  nif: z.string().optional(),
  fiscalYear: z.number().int().optional(),
});

// Type exports
export type CreateCondominium = z.infer<typeof condominiumCreateSchema>;
export type UpdateCondominium = z.infer<typeof condominiumUpdateSchema>;
export type FilterCondominium = z.infer<typeof condominiumFilterSchema>;
