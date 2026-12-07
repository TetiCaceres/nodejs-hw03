import { Router } from 'express';
import type { RequestHandler } from 'express';
import { registry } from '../openapi.ts';
import { authenticate } from '../middleware/authenticate.ts';
import { upload } from '../middleware/upload.ts';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.ts';
import {
  createAnnouncementSchema,
  updateAnnouncementSchema,
  createAnnouncementMultipartSchema,
  updateAnnouncementMultipartSchema,
  idParamSchema,
  listQuerySchema,
  announcementResponseSchema,
  announcementListResponseSchema,
} from '../validators/announcements.validator.ts';
import * as controller from '../controllers/announcements.controller.ts';

const router = Router();

router.get('/', validateQuery(listQuerySchema), controller.list);
router.get('/:id', validateParams(idParamSchema), controller.getOne);
// authenticate - ДО multer, щоб неавторизовані запити не записували файли на диск
router.post(
  '/',
  authenticate,
  upload.single('image'),
  validateBody(createAnnouncementSchema),
  controller.create,
);
// PATCH лише з фото (без текстових полів) теж валідний запит
const validateUpdateBody: RequestHandler = (req, res, next) => {
  if (req.file && Object.keys(req.body ?? {}).length === 0) return next();
  return validateBody(updateAnnouncementSchema)(req, res, next);
};

router.patch(
  '/:id',
  authenticate,
  validateParams(idParamSchema),
  upload.single('image'),
  validateUpdateBody,
  controller.update,
);
router.delete('/:id', authenticate, validateParams(idParamSchema), controller.remove);

// ---------- OpenAPI ----------
const json = (schema: any) => ({ content: { 'application/json': { schema } } });
const bearer = [{ bearerAuth: [] }];

registry.registerPath({
  method: 'get',
  path: '/announcements',
  tags: ['Announcements'],
  summary: 'Список оголошень (пагінація, пошук, сортування)',
  request: { query: listQuerySchema },
  responses: {
    200: { description: 'Список', ...json(announcementListResponseSchema) },
  },
});

registry.registerPath({
  method: 'get',
  path: '/announcements/{id}',
  tags: ['Announcements'],
  summary: 'Оголошення за ID',
  request: { params: idParamSchema },
  responses: {
    200: { description: 'Оголошення', ...json(announcementResponseSchema) },
    404: { description: 'Не знайдено' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/announcements',
  tags: ['Announcements'],
  summary: 'Створити оголошення (multipart/form-data, фото - поле image)',
  security: bearer,
  request: {
    body: {
      required: true,
      content: {
        'multipart/form-data': { schema: createAnnouncementMultipartSchema },
        'application/json': { schema: createAnnouncementSchema },
      },
    },
  },
  responses: {
    201: { description: 'Створено', ...json(announcementResponseSchema) },
    400: { description: 'Помилка валідації' },
    401: { description: 'Unauthorized' },
  },
});

registry.registerPath({
  method: 'patch',
  path: '/announcements/{id}',
  tags: ['Announcements'],
  summary: 'Часткове оновлення власного оголошення (multipart/form-data, фото - поле image)',
  security: bearer,
  request: {
    params: idParamSchema,
    body: {
      required: true,
      content: {
        'multipart/form-data': { schema: updateAnnouncementMultipartSchema },
        'application/json': { schema: updateAnnouncementSchema },
      },
    },
  },
  responses: {
    200: { description: 'Оновлено', ...json(announcementResponseSchema) },
    400: { description: 'Помилка валідації' },
    401: { description: 'Unauthorized' },
    403: { description: 'Access denied' },
    404: { description: 'Не знайдено' },
  },
});

registry.registerPath({
  method: 'delete',
  path: '/announcements/{id}',
  tags: ['Announcements'],
  summary: 'Видалити власне оголошення',
  security: bearer,
  request: { params: idParamSchema },
  responses: {
    204: { description: 'Видалено' },
    401: { description: 'Unauthorized' },
    403: { description: 'Access denied' },
    404: { description: 'Не знайдено' },
  },
});

export default router;
