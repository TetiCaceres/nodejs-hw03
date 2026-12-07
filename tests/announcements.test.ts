import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import fs from 'node:fs';
import path from 'node:path';

const CLOUD_URL = 'https://res.cloudinary.com/demo/image/upload/v1/announcements/abc123.jpg';

// Cloudinary і Prisma замоковані: реальні запити в мережу й до БД не потрібні
const cloudinaryMock = vi.hoisted(() => ({
  config: vi.fn(),
  uploader: { upload: vi.fn() },
}));
vi.mock('cloudinary', () => ({ v2: cloudinaryMock }));

const prismaMock = vi.hoisted(() => ({
  announcement: { create: vi.fn(), update: vi.fn(), findUnique: vi.fn() },
}));
vi.mock('../prisma/client.ts', () => ({ default: prismaMock }));

import app from '../app.ts';
import { issueTokens } from '../src/controllers/auth.controller.ts';

const UPLOADS = path.resolve(process.cwd(), 'uploads');
const files = () => fs.readdirSync(UPLOADS).filter((f) => f !== '.gitkeep');
const token = issueTokens(5).accessToken;
const author = { id: 5, username: 'ivan', email: 'i@e.com', name: 'Іван' };

beforeEach(() => {
  vi.resetAllMocks();
  cloudinaryMock.uploader.upload.mockResolvedValue({ secure_url: CLOUD_URL });
  prismaMock.announcement.create.mockImplementation(async ({ data }: any) => ({
    id: 1, ...data, imageUrl: data.imageUrl ?? null, userId: undefined,
    createdAt: new Date(), updatedAt: new Date(), user: author,
  }));
});

const form = () =>
  request(app)
    .post('/announcements')
    .set('Authorization', `Bearer ${token}`)
    .field('title', 'Продам велосипед')
    .field('description', 'Trek у відмінному стані, розмір рами L')
    .field('price', '8500')
    .field('category', 'sale');

describe('POST /announcements з фото (multipart/form-data)', () => {
  it('завантажує фото на Cloudinary, зберігає URL і видаляє локальний файл', async () => {
    const res = await form().attach('image', Buffer.from('fake-image'), {
      filename: 'bike.png', contentType: 'image/png',
    });

    expect(res.status).toBe(201);
    expect(res.body.imageUrl).toBe(CLOUD_URL);
    expect(res.body.price).toBe(8500); // рядок з форми приведено до числа

    const [uploadedPath, options] = cloudinaryMock.uploader.upload.mock.calls[0];
    expect(path.dirname(uploadedPath)).toBe(UPLOADS);
    expect(options.folder).toBe('announcements');
    expect(fs.existsSync(uploadedPath)).toBe(false);
    expect(files()).toEqual([]);

    const saved = prismaMock.announcement.create.mock.calls[0][0].data;
    expect(saved.imageUrl).toBe(CLOUD_URL);
    expect(saved.userId).toBe(5);
  });

  it('фото опціональне: без файлу оголошення створюється, Cloudinary не викликається', async () => {
    const res = await form();
    expect(res.status).toBe(201);
    expect(res.body.imageUrl).toBeNull();
    expect(cloudinaryMock.uploader.upload).not.toHaveBeenCalled();
  });

  it('відхиляє не-зображення (400) і не лишає файлів на диску', async () => {
    const res = await form().attach('image', Buffer.from('text'), {
      filename: 'a.txt', contentType: 'text/plain',
    });
    expect(res.status).toBe(400);
    expect(files()).toEqual([]);
  });

  it('при невалідних полях повертає 400 і видаляє вже збережений файл', async () => {
    const res = await request(app)
      .post('/announcements')
      .set('Authorization', `Bearer ${token}`)
      .field('title', 'abc')
      .field('description', 'short')
      .field('price', '-1')
      .field('category', 'x')
      .attach('image', Buffer.from('img'), { filename: 'a.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
    expect(files()).toEqual([]);
    expect(cloudinaryMock.uploader.upload).not.toHaveBeenCalled();
  });

  it('повертає 502 і чистить диск, якщо Cloudinary недоступний', async () => {
    cloudinaryMock.uploader.upload.mockRejectedValue(new Error('network down'));
    const res = await form().attach('image', Buffer.from('img'), {
      filename: 'a.png', contentType: 'image/png',
    });
    expect(res.status).toBe(502);
    expect(prismaMock.announcement.create).not.toHaveBeenCalled();
    expect(files()).toEqual([]);
  });

  it('без токена повертає 401 і не приймає файл', async () => {
    const res = await request(app)
      .post('/announcements')
      .field('title', 'Продам велосипед')
      .attach('image', Buffer.from('img'), { filename: 'a.png', contentType: 'image/png' });
    expect(res.status).toBe(401);
    expect(files()).toEqual([]);
  });
});

describe('PATCH /announcements/:id з фото', () => {
  it('приймає запит лише з фото, оновлює imageUrl', async () => {
    prismaMock.announcement.findUnique.mockResolvedValue({ id: 1, userId: 5 });
    prismaMock.announcement.update.mockImplementation(async ({ data }: any) => ({
      id: 1, title: 'x', ...data, user: author,
    }));

    const res = await request(app)
      .patch('/announcements/1')
      .set('Authorization', `Bearer ${token}`)
      .attach('image', Buffer.from('img'), { filename: 'a.png', contentType: 'image/png' });

    expect(res.status).toBe(200);
    expect(res.body.imageUrl).toBe(CLOUD_URL);
    expect(files()).toEqual([]);
  });

  it('403 для чужого оголошення і файл видаляється', async () => {
    prismaMock.announcement.findUnique.mockResolvedValue({ id: 1, userId: 999 });
    const res = await request(app)
      .patch('/announcements/1')
      .set('Authorization', `Bearer ${token}`)
      .attach('image', Buffer.from('img'), { filename: 'a.png', contentType: 'image/png' });
    expect(res.status).toBe(403);
    expect(cloudinaryMock.uploader.upload).not.toHaveBeenCalled();
    expect(files()).toEqual([]);
  });

  it('порожній PATCH без фото → 400', async () => {
    const res = await request(app)
      .patch('/announcements/1')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(res.status).toBe(400);
  });
});
