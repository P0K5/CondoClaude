import { z } from 'zod';
import { TicketCategory, TicketPriority, TicketStatus } from '@prisma/client';

// Create schema for new Ticket
export const ticketCreateSchema = z.object({
  condominiumId: z.string().uuid('Condominium ID must be a valid UUID'),
  reportedById: z.string().uuid('Reported by ID must be a valid UUID'),
  title: z.string().min(1, 'Title is required'),
  description: z.string().min(1, 'Description is required'),
  category: z.nativeEnum(TicketCategory, {
    errorMap: () => ({ message: 'Invalid ticket category' }),
  }),
  priority: z.nativeEnum(TicketPriority, {
    errorMap: () => ({ message: 'Invalid ticket priority' }),
  }).default('MEDIUM' as const),
  status: z.nativeEnum(TicketStatus, {
    errorMap: () => ({ message: 'Invalid ticket status' }),
  }).default('OPEN' as const),
  attachments: z.array(z.string()).default([]),
  resolvedAt: z.coerce.date().optional().nullable(),
});

// Update schema for Ticket (all fields optional)
export const ticketUpdateSchema = ticketCreateSchema.partial();

// Filter schema for listing/searching Ticket
export const ticketFilterSchema = z.object({
  condominiumId: z.string().uuid().optional(),
  category: z.nativeEnum(TicketCategory).optional(),
  priority: z.nativeEnum(TicketPriority).optional(),
  status: z.nativeEnum(TicketStatus).optional(),
  reportedById: z.string().uuid().optional(),
});

// Type exports
export type CreateTicket = z.infer<typeof ticketCreateSchema>;
export type UpdateTicket = z.infer<typeof ticketUpdateSchema>;
export type FilterTicket = z.infer<typeof ticketFilterSchema>;
