import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { OpenApiGeneratorV3 } from '@asteasolutions/zod-to-openapi';

import logger from './src/logger.ts';
import { registry } from './src/openapi.ts';
import authRoutes from './src/routes/auth.routes.ts';
import announcementsRoutes from './src/routes/announcements.routes.ts';

const app = express();

// 1. Helmet - безпечні HTTP-заголовки для ВСІХ маршрутів
//    (поза production вимикаємо лише upgrade-insecure-requests, інакше Swagger UI
//    на http://localhost не завантажує ресурси в Safari)
const isProd = process.env.NODE_ENV === 'production';
app.use(
  helmet(
    isProd
      ? undefined
      : {
          contentSecurityPolicy: {
            directives: {
              ...helmet.contentSecurityPolicy.getDefaultDirectives(),
              'upgrade-insecure-requests': null,
            },
          },
        },
  ),
);

// 2. Логування кожного HTTP-запиту
app.use(pinoHttp({ logger }));

// 3. CORS - лише origins зі змінної ALLOWED_ORIGINS
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      // запити без заголовка Origin (curl, Postman, server-to-server) не є cross-origin
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(Object.assign(new Error('Not allowed by CORS'), { status: 403 }));
    },
  }),
);

app.use(express.json());

app.use('/auth', authRoutes);
app.use('/announcements', announcementsRoutes);

// OpenAPI документ генерується ПІСЛЯ імпорту роутів (вони реєструють шляхи)
const openApiDocument = new OpenApiGeneratorV3(registry.definitions).generateDocument({
  openapi: '3.0.0',
  info: { title: 'Announcements API', version: '1.0.0' },
});
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiDocument));

// 404 для невідомих маршрутів
app.use((_req, res) => {
  res.status(404).json({ message: 'Route not found' });
});

// Глобальний error handler
app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
  if (err?.message === 'Not allowed by CORS') {
    return res.status(403).json({ message: 'Not allowed by CORS' });
  }
  if (err?.name === 'MulterError') {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'File is too large (max 5 MB)'
        : err.code === 'LIMIT_UNEXPECTED_FILE'
          ? 'Unexpected file field, use "image"'
          : err.message;
    return res.status(400).json({ message });
  }
  if (err?.code === 'INVALID_FILE_TYPE') {
    return res.status(400).json({ message: err.message });
  }
  // Prisma-помилки розпізнаємо за кодом (не залежить від шляху генерації клієнта в Prisma 7)
  if (err?.code === 'P2025') {
    return res.status(404).json({ message: 'Record not found' });
  }
  if (err?.code === 'P2002') {
    return res.status(409).json({ message: 'Username or email already taken' });
  }
  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({ message: 'Invalid JSON' });
  }
  logger.error({ err, url: req.originalUrl }, 'Unhandled error');
  return res.status(500).json({ message: 'Internal server error' });
});

const PORT = Number(process.env.PORT) || 3000;

// у тестах (NODE_ENV=test) сервер не стартує - supertest працює напряму з app
if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    logger.info(`Server: http://localhost:${PORT}`);
    logger.info(`Docs:   http://localhost:${PORT}/api-docs`);
  });
}

export default app;
