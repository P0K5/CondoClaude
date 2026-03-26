import { z } from 'zod';
import { AnnouncementType } from '@prisma/client';

// Create schema for new Announcement
export const announcementCreateSchema = z.object({
  condominiumId: z.string().uuid('Condominium ID must be a valid UUID'),
  title: z.string().min(1, 'Title is required'),
  content: z.string().min(1, 'Content is required'),
  type: z.nativeEnum(AnnouncementType, {
    errorMap: () => ({ message: 'Invalid announcement type' }),
  }).default('INFO' as const),
  publishedAt: z.coerce.date().default(() => new Date()),
  expiresAt: z.coerce.date().optional().nullable(),
  authorId: z.string().uuid('Author ID must be a valid UUID'),
  sendEmail: z.boolean().default(false),
});

// Update schema for Announcement (all fields optional)
export const announcementUpdateSchema = announcementCreateSchema.partial();

// Filter schema for listing/searching Announcement
export const announcementFilterSchema = z.object({
  condominiumId: z.string().uuid().optional(),
  type: z.nativeEnum(AnnouncementType).optional(),
  authorId: z.string().uuid().optional(),
});

// Type exports
export type CreateAnnouncement = z.infer<typeof announcementCreateSchema>;
export type UpdateAnnouncement = z.infer<typeof announcementUpdateSchema>;
export type FilterAnnouncement = z.infer<typeof announcementFilterSchema>;
