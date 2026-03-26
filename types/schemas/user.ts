import { z } from 'zod';
import { UserRole } from '@prisma/client';

// Create schema for new User
export const userCreateSchema = z.object({
  condominiumId: z.string().uuid('Condominium ID must be a valid UUID'),
  email: z.string().email('Email must be a valid email address'),
  name: z.string().min(1, 'Name is required'),
  phone: z.string().optional().nullable(),
  nif: z
    .string()
    .regex(/^\d{9}$/, 'NIF must be 9 digits')
    .optional()
    .nullable(),
  role: z.nativeEnum(UserRole, {
    errorMap: () => ({ message: 'Invalid user role' }),
  }).default('OWNER' as const),
  locale: z.string().default('pt'),
  isActive: z.boolean().default(true),
  tenantUnitId: z.string().uuid('Tenant unit ID must be a valid UUID').optional().nullable(),
});

// Update schema for User (all fields optional)
export const userUpdateSchema = userCreateSchema.partial();

// Filter schema for listing/searching User
export const userFilterSchema = z.object({
  condominiumId: z.string().uuid().optional(),
  email: z.string().email().optional(),
  name: z.string().optional(),
  role: z.nativeEnum(UserRole).optional(),
  isActive: z.boolean().optional(),
});

// Type exports
export type CreateUser = z.infer<typeof userCreateSchema>;
export type UpdateUser = z.infer<typeof userUpdateSchema>;
export type FilterUser = z.infer<typeof userFilterSchema>;
