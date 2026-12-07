import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { registry } from '../openapi.ts';
import { authenticate } from '../middleware/authenticate.ts';
import { validateBody } from '../middleware/validate.ts';
import {
  registerSchema,
  loginSchema,
  refreshSchema,
  authResponseSchema,
  tokensResponseSchema,
  meResponseSchema,
  errorSchema,
} from '../validators/auth.validator.ts';
import * as controller from '../controllers/auth.controller.ts';

const router = Router();

// Не більше 10 запитів з однієї IP за 15 хвилин - лише на auth-маршрути
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many requests, please try again later' },
});
router.use(authLimiter);

router.post('/register', validateBody(registerSchema), controller.register);
router.post('/login', validateBody(loginSchema), controller.login);
router.post('/refresh', validateBody(refreshSchema), controller.refresh);
router.post('/logout', authenticate, controller.logout);
router.get('/me', authenticate, controller.me);

// ---------- OpenAPI ----------
const json = (schema: any) => ({ content: { 'application/json': { schema } } });
const tooMany = { description: 'Too many requests, please try again later', ...json(errorSchema) };

registry.registerPath({
  method: 'post',
  path: '/auth/register',
  tags: ['Auth'],
  summary: 'Реєстрація користувача',
  request: { body: { required: true, ...json(registerSchema) } },
  responses: {
    429: tooMany,
    201: { description: 'Користувача створено', ...json(authResponseSchema) },
    400: { description: 'Помилка валідації' },
    409: { description: 'Username or email already taken', ...json(errorSchema) },
  },
});

registry.registerPath({
  method: 'post',
  path: '/auth/login',
  tags: ['Auth'],
  summary: 'Вхід',
  request: { body: { required: true, ...json(loginSchema) } },
  responses: {
    429: tooMany,
    200: { description: 'Успішний вхід', ...json(authResponseSchema) },
    401: { description: 'Invalid credentials', ...json(errorSchema) },
  },
});

registry.registerPath({
  method: 'post',
  path: '/auth/refresh',
  tags: ['Auth'],
  summary: 'Оновлення пари токенів (token rotation)',
  request: { body: { required: true, ...json(refreshSchema) } },
  responses: {
    429: tooMany,
    200: { description: 'Нова пара токенів', ...json(tokensResponseSchema) },
    401: { description: 'Невалідний refresh token', ...json(errorSchema) },
  },
});

registry.registerPath({
  method: 'post',
  path: '/auth/logout',
  tags: ['Auth'],
  summary: 'Вихід',
  security: [{ bearerAuth: [] }],
  responses: {
    429: tooMany,
    204: { description: 'Вихід виконано' },
    401: { description: 'Unauthorized' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/auth/me',
  tags: ['Auth'],
  summary: 'Профіль поточного користувача',
  security: [{ bearerAuth: [] }],
  responses: {
    429: tooMany,
    200: { description: 'Профіль', ...json(meResponseSchema) },
    401: { description: 'Unauthorized' },
  },
});

export default router;
