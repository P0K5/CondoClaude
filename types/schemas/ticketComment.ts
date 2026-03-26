import { z } from 'zod';

// Create schema for new TicketComment
export const ticketCommentCreateSchema = z.object({
  ticketId: z.string().uuid('Ticket ID must be a valid UUID'),
  authorId: z.string().uuid('Author ID must be a valid UUID'),
  content: z.string().min(1, 'Content is required'),
});

// Update schema for TicketComment (all fields optional)
export const ticketCommentUpdateSchema = ticketCommentCreateSchema.partial();

// Filter schema for listing/searching TicketComment
export const ticketCommentFilterSchema = z.object({
  ticketId: z.string().uuid().optional(),
  authorId: z.string().uuid().optional(),
});

// Type exports
export type CreateTicketComment = z.infer<typeof ticketCommentCreateSchema>;
export type UpdateTicketComment = z.infer<typeof ticketCommentUpdateSchema>;
export type FilterTicketComment = z.infer<typeof ticketCommentFilterSchema>;
