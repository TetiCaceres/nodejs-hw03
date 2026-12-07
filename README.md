# REST API Дошки оголошень (production-ready)

REST API для дошки оголошень з JWT-автентифікацією, refresh-токенами, контролем доступу та покращеннями для production: безпека (helmet, CORS, rate limiting), логування (pino), фото оголошень (multer + Cloudinary) і тести (Vitest).

## Можливості

- Реєстрація, вхід, вихід, профіль; access token (15 хв) + refresh token (7 днів) з token rotation.
- Оголошення: список (пагінація, пошук, сортування), деталі, створення, редагування і видалення лише власних.
- Фото оголошення: `multipart/form-data`, тимчасове збереження через multer, завантаження на Cloudinary, в БД лише URL.
- Безпека: Helmet, CORS за списком origins, rate limiting на auth-маршрути.
- Логування кожного HTTP-запиту та ключових подій (pino, pino-http).
- Валідація Zod, документація OpenAPI/Swagger, тести Vitest.

## Технологічний стек

| Технологія                     | Призначення                          |
| ------------------------------ | ------------------------------------ |
| Node.js, TypeScript            | Середовище виконання                 |
| Express 5                      | Веб-фреймворк                        |
| Prisma 7 + PostgreSQL          | ORM та база даних                    |
| Zod                            | Валідація вхідних даних              |
| bcrypt, jsonwebtoken           | Паролі та JWT                        |
| helmet, cors, express-rate-limit | Базова безпека                     |
| pino, pino-http, pino-pretty   | Логування                            |
| multer, cloudinary             | Завантаження та зберігання фото      |
| @asteasolutions/zod-to-openapi, swagger-ui-express | OpenAPI документація |
| Vitest, supertest              | Тестування                           |

## Встановлення та запуск

1. Встановіть залежності:

```bash
npm install
```

2. Підніміть PostgreSQL (наприклад, через Docker):

```bash
docker compose up -d
```

3. Створіть `.env` на основі шаблону та заповніть значення:

```bash
cp .env.example .env
```

```env
DATABASE_URL=postgresql://postgres:password@localhost:5432/announcements?schema=public
JWT_SECRET=довгий-випадковий-рядок
PORT=3000
ALLOWED_ORIGINS=http://localhost:5173,http://localhost:3000
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret
```

Дані Cloudinary: https://console.cloudinary.com → Dashboard → Product Environment Credentials.
Для роботи Swagger UI в `ALLOWED_ORIGINS` має бути `http://localhost:3000`.

4. Застосуйте міграції та згенеруйте Prisma Client:

```bash
npm run prisma:migrate
npm run prisma:generate
```

5. Запустіть проєкт:

```bash
npm run dev
```

Сервер: http://localhost:3000, документація Swagger: http://localhost:3000/api-docs

## Скрипти

| Команда                   | Опис                                       |
| ------------------------- | ------------------------------------------ |
| `npm run dev`             | Запуск з hot reload (`node --watch`)       |
| `npm start`               | Запуск у виробничому режимі                |
| `npm test`                | Одноразовий запуск тестів (Vitest)         |
| `npm run test:watch`      | Тести в режимі спостереження               |
| `npm run prisma:migrate`  | Створення та застосування міграцій         |
| `npm run prisma:generate` | Генерація Prisma Client                    |

## Маршрути

### Auth (rate limit: 10 запитів / 15 хв з однієї IP)

| Метод | Шлях             | Опис                               | Auth |
| ----- | ---------------- | ---------------------------------- | ---- |
| POST  | `/auth/register` | Реєстрація, повертає пару токенів  | Ні   |
| POST  | `/auth/login`    | Вхід, повертає нову пару токенів   | Ні   |
| POST  | `/auth/refresh`  | Оновлення токенів (rotation)       | Ні   |
| POST  | `/auth/logout`   | Вихід                              | Так  |
| GET   | `/auth/me`       | Профіль поточного користувача      | Так  |

### Оголошення

| Метод  | Шлях                 | Опис                                      | Auth |
| ------ | -------------------- | ----------------------------------------- | ---- |
| GET    | `/announcements`     | Список з пагінацією, пошуком, сортуванням | Ні   |
| GET    | `/announcements/:id` | Деталі оголошення                         | Ні   |
| POST   | `/announcements`     | Створення (JSON або multipart з фото)     | Так  |
| PATCH  | `/announcements/:id` | Часткове оновлення (лише власне)          | Так  |
| DELETE | `/announcements/:id` | Видалення (лише власне)                   | Так  |

## Фото оголошення

`POST /announcements` і `PATCH /announcements/:id` приймають `multipart/form-data` (або звичайний JSON без фото).

| Поле          | Опис                                                       |
| ------------- | ---------------------------------------------------------- |
| `title`       | рядок, 5–50 символів                                       |
| `description` | рядок, мінімум 10 символів                                 |
| `price`       | число > 0                                                  |
| `category`    | `sale`, `service`, `job`, `other`                          |
| `image`       | файл (опціонально): jpeg, png, webp, gif, до 5 MB          |

Приклад:

```bash
curl -X POST http://localhost:3000/announcements \
  -H "Authorization: Bearer <accessToken>" \
  -F title="Продам велосипед" \
  -F description="Trek у відмінному стані, розмір L" \
  -F price=8500 -F category=sale \
  -F image=@bike.jpg
```

Як це працює:
1. Multer зберігає файл у `uploads/` під випадковим іменем.
2. Файл завантажується на Cloudinary (папка `announcements`), в БД записується лише `imageUrl`.
3. Локальний файл видаляється завжди: після успіху, при помилці Cloudinary, при невалідних даних і при `403/404`.
4. Якщо Cloudinary недоступний, повертається `502 Image upload failed`. Невалідний файл (не зображення, понад 5 MB) дає `400`.

`PATCH` можна надіслати лише з фото, без текстових полів. Порожній `{}` без фото це `400`.

## Безпека

- **Helmet** підключений у `app.ts` до всіх маршрутів (CSP, HSTS, `X-Content-Type-Options` та ін.).
- **CORS** дозволяє лише origins зі змінної `ALLOWED_ORIGINS`; інші отримують `403 Not allowed by CORS`. Запити без заголовка `Origin` (curl, Postman) не є cross-origin і проходять.
- **Rate limiting** діє лише на `/auth/*`: не більше 10 запитів з однієї IP за 15 хвилин, далі `429 Too many requests, please try again later`. Лічильник зберігається в пам'яті процесу, тому перезапуск сервера його скидає.
- Паролі лише як bcrypt-хеш; однакове `Invalid credentials` для неправильного username і пароля.
- Refresh token одноразовий (rotation). Токени мають claim `type`: middleware приймає лише `access`, `/auth/refresh` лише `refresh`.
- Клієнт не може задати `imageUrl` напряму: URL походить лише з Cloudinary.

## Логування

Логер ініціалізується один раз у `src/logger.ts` (pino). `pino-http` логує кожен HTTP-запит. У контролерах логуються реєстрація, вхід (і невдалі спроби), вихід, створення/оновлення/видалення оголошення, завантаження фото та помилки Cloudinary. Заголовок `Authorization` з логів приховується (`redact`). У development логи форматує `pino-pretty`, у production це чистий JSON.

## Тестування

```bash
npm test
```

Vitest + supertest. База даних і Cloudinary замоковані, тому тести не потребують запущеного PostgreSQL чи інтернету.

| Файл                         | Що перевіряє                                                                  |
| ---------------------------- | ----------------------------------------------------------------------------- |
| `tests/auth.test.ts`         | генерація токенів, bcrypt, `POST /auth/register` (201, 409), `POST /auth/login` (401, 200), відхилення refresh-токена як access |
| `tests/security.test.ts`     | заголовки helmet, CORS для дозволеного та недозволеного origin                |
| `tests/rateLimit.test.ts`    | 10 запитів проходять, 11-й дає `429`, інші маршрути не обмежені               |
| `tests/announcements.test.ts`| multipart з фото, URL з Cloudinary, видалення тимчасового файлу, 400/401/403/502 |

## Структура проєкту

```
├── prisma/
│   ├── schema.prisma
│   ├── client.ts
│   └── migrations/
├── src/
│   ├── controllers/
│   │   ├── auth.controller.ts
│   │   └── announcements.controller.ts
│   ├── middleware/
│   │   ├── authenticate.ts
│   │   ├── validate.ts
│   │   └── upload.ts
│   ├── routes/
│   │   ├── auth.routes.ts
│   │   └── announcements.routes.ts
│   ├── validators/
│   │   ├── auth.validator.ts
│   │   └── announcements.validator.ts
│   ├── logger.ts
│   └── openapi.ts
├── tests/
├── uploads/
├── app.ts
├── vitest.config.ts
├── .env.example
├── package.json
├── tsconfig.json
├── prisma.config.ts
└── README.md
```

## Prisma schema

- `User`: `username` (унікальний), `email` (унікальний), хешований `password`, `name`, `createdAt`
- `RefreshToken`: `token` (унікальний), зв'язок з `User`
- `Announcement`: `title`, `description`, `price`, `category`, **`imageUrl` (опціональний)**, зв'язок з `User`, `createdAt`, `updatedAt`

## Ліцензія

ISC
