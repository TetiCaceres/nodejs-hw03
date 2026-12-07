import type { Request, Response } from 'express';
import prisma from '../../prisma/client.ts';
import logger from '../logger.ts';
import { uploadToCloudinary, removeLocalFile } from '../middleware/upload.ts';

const PER_PAGE = 10;

const authorSelect = { id: true, username: true, email: true, name: true } as const;

// Рівно ті поля, що в прикладах відповідей з умови (без userId, лише вкладений user)
const announcementSelect = {
  id: true,
  title: true,
  description: true,
  price: true,
  category: true,
  imageUrl: true,
  createdAt: true,
  updatedAt: true,
  user: { select: authorSelect },
} as const;

export async function list(req: Request, res: Response) {
  const { search, sort, page } = req.query as unknown as {
    search?: string;
    sort: 'newest' | 'oldest';
    page: number;
  };

  const where = search
    ? { title: { contains: search, mode: 'insensitive' as const } }
    : {};

  const orderBy = { createdAt: sort === 'oldest' ? ('asc' as const) : ('desc' as const) };

  const [total, data] = await Promise.all([
    prisma.announcement.count({ where }),
    prisma.announcement.findMany({
      where,
      orderBy,
      skip: (page - 1) * PER_PAGE,
      take: PER_PAGE,
      select: announcementSelect,
    }),
  ]);

  return res.status(200).json({
    data,
    pagination: {
      total,
      page,
      totalPages: Math.ceil(total / PER_PAGE),
      perPage: PER_PAGE,
    },
  });
}

export async function getOne(req: Request, res: Response) {
  const id = Number(req.params.id);
  const announcement = await prisma.announcement.findUnique({
    where: { id },
    select: announcementSelect,
  });
  if (!announcement) {
    return res.status(404).json({ message: 'Announcement not found' });
  }
  return res.status(200).json(announcement);
}

// Завантаження фото на Cloudinary; локальний файл видаляється в будь-якому разі
async function uploadImage(file: Express.Multer.File, userId: number) {
  const imageUrl = await uploadToCloudinary(file.path);
  logger.info({ userId, imageUrl }, 'Announcement image uploaded');
  return imageUrl;
}

export async function create(req: Request, res: Response) {
  const userId = Number(req.user!.sub); // автор - тільки з токена
  const { title, description, price, category } = req.body;

  let imageUrl: string | undefined;
  if (req.file) {
    try {
      imageUrl = await uploadImage(req.file, userId);
    } catch (err) {
      logger.error({ err, userId }, 'Image upload to Cloudinary failed');
      return res.status(502).json({ message: 'Image upload failed' });
    }
  }

  const announcement = await prisma.announcement.create({
    data: { title, description, price, category, imageUrl, userId },
    select: announcementSelect,
  });

  logger.info({ userId, announcementId: announcement.id }, 'Announcement created');
  return res.status(201).json(announcement);
}

export async function update(req: Request, res: Response) {
  const id = Number(req.params.id);
  const userId = Number(req.user!.sub);

  const existing = await prisma.announcement.findUnique({ where: { id } });
  if (!existing) {
    await removeLocalFile(req.file?.path);
    return res.status(404).json({ message: 'Announcement not found' });
  }
  if (existing.userId !== userId) {
    await removeLocalFile(req.file?.path);
    return res.status(403).json({ message: 'Access denied' });
  }

  const data: {
    title?: string;
    description?: string;
    price?: number;
    category?: string;
    imageUrl?: string;
  } = { ...req.body };

  if (req.file) {
    try {
      data.imageUrl = await uploadImage(req.file, userId);
    } catch (err) {
      logger.error({ err, userId, announcementId: id }, 'Image upload to Cloudinary failed');
      return res.status(502).json({ message: 'Image upload failed' });
    }
  }

  const announcement = await prisma.announcement.update({
    where: { id },
    data,
    select: announcementSelect,
  });

  logger.info({ userId, announcementId: id }, 'Announcement updated');
  return res.status(200).json(announcement);
}

export async function remove(req: Request, res: Response) {
  const id = Number(req.params.id);
  const userId = Number(req.user!.sub);

  const existing = await prisma.announcement.findUnique({ where: { id } });
  if (!existing) {
    return res.status(404).json({ message: 'Announcement not found' });
  }
  if (existing.userId !== userId) {
    return res.status(403).json({ message: 'Access denied' });
  }

  await prisma.announcement.delete({ where: { id } });
  logger.info({ userId, announcementId: id }, 'Announcement deleted');
  return res.status(204).end();
}
