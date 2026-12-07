import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import swaggerUi from 'swagger-ui-express';
import { OpenApiGeneratorV3 } from '@asteasolutions/zod-to-openapi';

import { registry } from './src/openapi.ts';
import authRoutes from './src/routes/auth.routes.ts';
import announcementsRoutes from './src/routes/announcements.routes.ts';

const app = express();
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
app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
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
  console.error(err);
  return res.status(500).json({ message: 'Internal server error' });
});

const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, () => {
  console.log(`Server: http://localhost:${PORT}`);
  console.log(`Docs:   http://localhost:${PORT}/api-docs`);
});

export default app;
