import type { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import prisma from '../../prisma/client.ts';
import logger from '../logger.ts';

const publicUser = { id: true, username: true, email: true, name: true } as const;

export function issueTokens(userId: number) {
  const secret = process.env.JWT_SECRET as string;
  const accessToken = jwt.sign({ sub: String(userId), type: 'access' }, secret, { expiresIn: '15m' });
  // jti робить кожен refresh token унікальним (інакше два токени, видані
  // в одну секунду, були б ідентичні і порушили б unique у БД)
  const refreshToken = jwt.sign({ sub: String(userId), type: 'refresh', jti: randomUUID() }, secret, {
    expiresIn: '7d',
  });
  return { accessToken, refreshToken };
}

export async function register(req: Request, res: Response) {
  const { username, email, password, name } = req.body;

  const existing = await prisma.user.findFirst({
    where: { OR: [{ username }, { email }] },
  });
  if (existing) {
    return res.status(409).json({ message: 'Username or email already taken' });
  }

  const hashed = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({
    data: { username, email, password: hashed, name },
    select: publicUser,
  });

  const tokens = issueTokens(user.id);
  await prisma.refreshToken.create({
    data: { token: tokens.refreshToken, userId: user.id },
  });

  logger.info({ userId: user.id, username: user.username }, 'User registered');
  return res.status(201).json({ user, ...tokens });
}

export async function login(req: Request, res: Response) {
  const { username, password } = req.body;

  const user = await prisma.user.findUnique({ where: { username } });
  const valid = user ? await bcrypt.compare(password, user.password) : false;

  if (!user || !valid) {
    logger.warn({ username }, 'Failed login attempt');
    return res.status(401).json({ message: 'Invalid credentials' });
  }

  const tokens = issueTokens(user.id);

  // старий refresh token замінюється новим
  await prisma.$transaction([
    prisma.refreshToken.deleteMany({ where: { userId: user.id } }),
    prisma.refreshToken.create({ data: { token: tokens.refreshToken, userId: user.id } }),
  ]);

  logger.info({ userId: user.id, username: user.username }, 'User logged in');
  return res.status(200).json({
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      name: user.name,
    },
    ...tokens,
  });
}

export async function refresh(req: Request, res: Response) {
  const { refreshToken } = req.body;

  try {
    const decoded = jwt.verify(refreshToken, process.env.JWT_SECRET as string);
    // access-токен не можна використати як refresh
    if (typeof decoded === 'string' || decoded.type !== 'refresh') {
      return res.status(401).json({ message: 'Invalid refresh token' });
    }
  } catch {
    return res.status(401).json({ message: 'Invalid refresh token' });
  }

  const stored = await prisma.refreshToken.findUnique({ where: { token: refreshToken } });
  if (!stored) {
    return res.status(401).json({ message: 'Invalid refresh token' });
  }

  const userId = stored.userId;
  const tokens = issueTokens(userId);

  // token rotation: старий видаляємо, новий записуємо
  await prisma.$transaction([
    prisma.refreshToken.delete({ where: { id: stored.id } }),
    prisma.refreshToken.create({ data: { token: tokens.refreshToken, userId } }),
  ]);

  return res.status(200).json(tokens);
}

export async function logout(req: Request, res: Response) {
  const userId = Number(req.user!.sub);
  await prisma.refreshToken.deleteMany({ where: { userId } });
  logger.info({ userId }, 'User logged out');
  return res.status(204).end();
}

export async function me(req: Request, res: Response) {
  const userId = Number(req.user!.sub);
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { ...publicUser, createdAt: true },
  });
  if (!user) {
    return res.status(404).json({ message: 'User not found' });
  }
  return res.status(200).json(user);
}
