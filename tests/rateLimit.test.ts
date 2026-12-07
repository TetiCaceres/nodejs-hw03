import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';

const prismaMock = vi.hoisted(() => ({
  announcement: { count: vi.fn(), findMany: vi.fn() },
}));
vi.mock('../prisma/client.ts', () => ({ default: prismaMock }));

import app from '../app.ts';

describe('rate limiting на /auth', () => {
  it('пропускає 10 запитів, на 11-й повертає 429; інші маршрути не обмежені', async () => {
    // порожнє тіло -> 400 від валідації (БД не потрібна), але запит рахується в ліміті
    for (let i = 0; i < 10; i++) {
      const res = await request(app).post('/auth/login').send({});
      expect(res.status).toBe(400);
    }

    const limited = await request(app).post('/auth/login').send({});
    expect(limited.status).toBe(429);
    expect(limited.body.message).toBe('Too many requests, please try again later');

    prismaMock.announcement.count.mockResolvedValue(0);
    prismaMock.announcement.findMany.mockResolvedValue([]);
    for (let i = 0; i < 12; i++) {
      const res = await request(app).get('/announcements');
      expect(res.status).toBe(200);
    }
  });
});
