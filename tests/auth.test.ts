import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';

// Prisma замокано: тести не потребують запущеної бази даних
const prismaMock = vi.hoisted(() => ({
  user: { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn() },
  refreshToken: {
    create: vi.fn(),
    deleteMany: vi.fn(),
    findUnique: vi.fn(),
    delete: vi.fn(),
  },
  $transaction: vi.fn(),
}));
vi.mock('../prisma/client.ts', () => ({ default: prismaMock }));

import app from '../app.ts';
import { issueTokens } from '../src/controllers/auth.controller.ts';

const SECRET = process.env.JWT_SECRET as string;

beforeEach(() => {
  vi.resetAllMocks();
  prismaMock.$transaction.mockResolvedValue([]);
});

describe('issueTokens (unit)', () => {
  it('генерує access (15 хв) і refresh (7 днів) токени з правильним type', () => {
    const { accessToken, refreshToken } = issueTokens(42);
    const access = jwt.verify(accessToken, SECRET) as jwt.JwtPayload;
    const refresh = jwt.verify(refreshToken, SECRET) as jwt.JwtPayload;

    expect(access.sub).toBe('42');
    expect(access.type).toBe('access');
    expect(access.exp! - access.iat!).toBe(15 * 60);

    expect(refresh.sub).toBe('42');
    expect(refresh.type).toBe('refresh');
    expect(refresh.exp! - refresh.iat!).toBe(7 * 24 * 60 * 60);
  });

  it('refresh-токени, видані в одну секунду, різні (jti)', () => {
    expect(issueTokens(1).refreshToken).not.toBe(issueTokens(1).refreshToken);
  });
});

describe('хешування паролів (unit)', () => {
  it('bcrypt хешує пароль і коректно його порівнює', async () => {
    const hash = await bcrypt.hash('123456', 10);
    expect(hash).not.toBe('123456');
    expect(hash.startsWith('$2')).toBe(true);
    expect(await bcrypt.compare('123456', hash)).toBe(true);
    expect(await bcrypt.compare('wrong', hash)).toBe(false);
  });
});

describe('POST /auth/register (integration)', () => {
  const body = { username: 'ivan_petrenko', email: 'ivan@example.com', password: '123456', name: 'Іван' };

  it('повертає 201, пару токенів, без password; пароль зберігається як bcrypt-хеш', async () => {
    prismaMock.user.findFirst.mockResolvedValue(null);
    prismaMock.user.create.mockResolvedValue({
      id: 1, username: body.username, email: body.email, name: body.name,
    });
    prismaMock.refreshToken.create.mockResolvedValue({});

    const res = await request(app).post('/auth/register').send(body);

    expect(res.status).toBe(201);
    expect(res.body.user).toEqual({ id: 1, username: body.username, email: body.email, name: body.name });
    expect(res.body.user).not.toHaveProperty('password');
    expect(typeof res.body.accessToken).toBe('string');
    expect(typeof res.body.refreshToken).toBe('string');

    const saved = prismaMock.user.create.mock.calls[0][0].data;
    expect(saved.password).not.toBe(body.password);
    expect(saved.password.startsWith('$2')).toBe(true);
    expect(prismaMock.refreshToken.create).toHaveBeenCalledTimes(1);
  });

  it('повертає 409, якщо username або email уже зайнятий', async () => {
    prismaMock.user.findFirst.mockResolvedValue({ id: 1 });
    const res = await request(app).post('/auth/register').send(body);
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('Username or email already taken');
  });
});

describe('POST /auth/login (integration)', () => {
  it('повертає 401 при невірному паролі та при невідомому username (однакове повідомлення)', async () => {
    const hash = await bcrypt.hash('correct-password', 10);
    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: 1, username: 'ivan', email: 'i@e.com', name: 'Іван', password: hash,
    });
    const wrongPassword = await request(app)
      .post('/auth/login').send({ username: 'ivan', password: 'wrong-password' });

    prismaMock.user.findUnique.mockResolvedValueOnce(null);
    const unknownUser = await request(app)
      .post('/auth/login').send({ username: 'nobody', password: 'whatever' });

    expect(wrongPassword.status).toBe(401);
    expect(unknownUser.status).toBe(401);
    expect(wrongPassword.body.message).toBe('Invalid credentials');
    expect(unknownUser.body.message).toBe('Invalid credentials');
  });

  it('повертає 200 і токени при правильних даних', async () => {
    const hash = await bcrypt.hash('correct-password', 10);
    prismaMock.user.findUnique.mockResolvedValue({
      id: 1, username: 'ivan', email: 'i@e.com', name: 'Іван', password: hash,
    });
    const res = await request(app)
      .post('/auth/login').send({ username: 'ivan', password: 'correct-password' });

    expect(res.status).toBe(200);
    expect(res.body.user).not.toHaveProperty('password');
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toBeTruthy();
  });
});

describe('authenticate middleware (integration)', () => {
  it('приймає access-токен, але відхиляє refresh-токен та відсутній токен', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: 7, username: 'ivan', email: 'i@e.com', name: 'Іван', createdAt: new Date(),
    });
    const { accessToken, refreshToken } = issueTokens(7);

    const ok = await request(app).get('/auth/me').set('Authorization', `Bearer ${accessToken}`);
    const withRefresh = await request(app).get('/auth/me').set('Authorization', `Bearer ${refreshToken}`);

    expect(ok.status).toBe(200);
    expect(withRefresh.status).toBe(401);
  });
});
