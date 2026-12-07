import { z } from 'zod';
import { extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
import { userResponseSchema } from './auth.validator.ts';

extendZodWithOpenApi(z);

export const CATEGORIES = ['sale', 'service', 'job', 'other'] as const;

export const createAnnouncementSchema = z.object({
  title: z.string().min(5).max(50),
  description: z.string().min(10).max(2000),
  price: z.coerce.number().positive(),
  category: z.enum(CATEGORIES),
});

export const updateAnnouncementSchema = createAnnouncementSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

// Схеми для документації multipart/form-data (поле image - файл)
const imageFile = z
  .string()
  .openapi({ type: 'string', format: 'binary', description: 'Фото (jpeg, png, webp, gif; до 5 MB)' });

export const createAnnouncementMultipartSchema = createAnnouncementSchema.extend({
  image: imageFile.optional(),
});

export const updateAnnouncementMultipartSchema = createAnnouncementSchema.partial().extend({
  image: imageFile.optional(),
});

export const idParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const listQuerySchema = z.object({
  search: z.string().optional(),
  sort: z.enum(['newest', 'oldest']).optional().default('newest'),
  page: z.coerce.number().int().min(1).optional().default(1),
});

// схеми відповідей (для OpenAPI)
export const announcementResponseSchema = z.object({
  id: z.number(),
  title: z.string(),
  description: z.string(),
  price: z.number(),
  category: z.string(),
  imageUrl: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  user: userResponseSchema,
});

export const announcementListResponseSchema = z.object({
  data: z.array(announcementResponseSchema),
  pagination: z.object({
    total: z.number(),
    page: z.number(),
    totalPages: z.number(),
    perPage: z.number(),
  }),
});
