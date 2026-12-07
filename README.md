# REST API Дошки оголошень

REST API для дошки оголошень з JWT-автентифікацією, refresh-токенами та контролем доступу. Реалізовано в рамках курсового завдання.

Чистий JSON API без рендерингу HTML: бекенд обслуговує будь-яких клієнтів (React-застосунки, мобільні додатки) через HTTP-запити.

## Можливості

- Реєстрація, вхід, вихід, профіль поточного користувача.
- JWT: access token (15 хвилин) + refresh token (7 днів), що зберігається в БД.
- Token rotation: при кожному оновленні старий refresh token видаляється, записується новий.
- Анонімні відвідувачі переглядають список оголошень (пагінація, пошук, сортування) та деталі.
- Створювати оголошення можуть лише авторизовані користувачі; редагувати й видаляти — лише власні (інакше `403`).
- Валідація вхідних даних через Zod, документація OpenAPI/Swagger.

## Технологічний стек

| Технологія                     | Призначення                     |
| ------------------------------ | ------------------------------- |
| Node.js, TypeScript            | Середовище виконання            |
| Express 5                      | Веб-фреймворк                   |
| Prisma 7                       | ORM (PostgreSQL)                |
| Zod                            | Валідація вхідних даних         |
| bcrypt                         | Хешування паролів               |
| jsonwebtoken                   | JWT-автентифікація              |
| @asteasolutions/zod-to-openapi | Генерація OpenAPI документації  |
| swagger-ui-express             | Swagger UI                      |
| dotenv                         | Змінні середовища               |

## Встановлення та запуск

1. Встановіть залежності:

```bash
npm install
```

2. Підніміть PostgreSQL (наприклад, у Docker):

```bash
docker run --name postgres-server -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=password \
  -e POSTGRES_DB=announcements -p 5432:5432 -v pgdata:/var/lib/postgresql/data -d postgres:16
```

3. Створіть файл конфігурації та заповніть його:

```bash
cp .env.example .env
```

```env
DATABASE_URL=postgresql://postgres:password@localhost:5432/announcements?schema=public
JWT_SECRET=довгий-випадковий-рядок
PORT=3000
```

`JWT_SECRET` можна згенерувати командою:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

4. Застосуйте міграцію та згенеруйте Prisma Client:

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

| Команда                   | Опис                                 |
| ------------------------- | ------------------------------------ |
| `npm run dev`             | Запуск з hot reload (`node --watch`) |
| `npm start`               | Запуск у виробничому режимі          |
| `npm run prisma:migrate`  | Створення та застосування міграцій   |
| `npm run prisma:generate` | Генерація Prisma Client              |

## Маршрути

### Auth

| Метод | Шлях             | Опис                                      | Auth |
| ----- | ---------------- | ----------------------------------------- | ---- |
| POST  | `/auth/register` | Реєстрація, повертає пару токенів         | Ні   |
| POST  | `/auth/login`    | Вхід, повертає нову пару токенів          | Ні   |
| POST  | `/auth/refresh`  | Оновлення токенів (token rotation)        | Ні   |
| POST  | `/auth/logout`   | Вихід, видаляє refresh token з бази       | Так  |
| GET   | `/auth/me`       | Профіль поточного користувача             | Так  |

### Оголошення

| Метод  | Шлях                 | Опис                                      | Auth |
| ------ | -------------------- | ----------------------------------------- | ---- |
| GET    | `/announcements`     | Список з пагінацією, пошуком, сортуванням | Ні   |
| GET    | `/announcements/:id` | Деталі оголошення                         | Ні   |
| POST   | `/announcements`     | Створення оголошення                      | Так  |
| PATCH  | `/announcements/:id` | Часткове оновлення (лише власне)          | Так  |
| DELETE | `/announcements/:id` | Видалення (лише власне)                   | Так  |

Захищені маршрути потребують заголовка `Authorization: Bearer <accessToken>`.

## Параметри та валідація

### GET /announcements

| Параметр | Опис                                            |
| -------- | ----------------------------------------------- |
| `search` | Пошук підрядка в `title` (нечутливий до регістру) |
| `sort`   | `newest` (за замовчуванням) або `oldest`        |
| `page`   | Номер сторінки (ціле число ≥ 1), 10 записів     |

Відповідь:

```json
{
  "data": [ { "id": 5, "title": "...", "user": { "id": 1, "username": "..." } } ],
  "pagination": { "total": 23, "page": 2, "totalPages": 3, "perPage": 10 }
}
```

### POST /auth/register

| Поле       | Вимоги                                  |
| ---------- | --------------------------------------- |
| `username` | рядок, 3–30 символів                    |
| `email`    | коректний email                         |
| `password` | рядок, мінімум 6 символів               |
| `name`     | рядок, мінімум 2 символи                |

### POST /announcements

| Поле          | Вимоги                                       |
| ------------- | -------------------------------------------- |
| `title`       | рядок, 5–50 символів                         |
| `description` | рядок, мінімум 10 символів                   |
| `price`       | число, > 0                                   |
| `category`    | одне зі значень: `sale`, `service`, `job`, `other` |

`PATCH` використовує ті самі правила, але всі поля опціональні; порожнє тіло `{}` — `400`.
Автор оголошення береться з токена, а не з тіла запиту.

## Коди відповідей

| Код | Коли                                                                 |
| --- | -------------------------------------------------------------------- |
| 200 | Успішний запит                                                       |
| 201 | Створено (реєстрація, оголошення)                                    |
| 204 | Успішно, без тіла (logout, видалення оголошення)                     |
| 400 | Помилка валідації (`errors` містить поле та повідомлення)            |
| 401 | Немає або невалідний токен; неправильні дані входу; невалідний refresh token |
| 403 | Спроба змінити чуже оголошення (`Access denied`)                     |
| 404 | Оголошення не знайдено                                               |
| 409 | Username або email уже зайнятий                                      |

## Безпека

- Паролі зберігаються лише як bcrypt-хеш і ніколи не повертаються у відповідях.
- Вхід повертає однакове повідомлення `Invalid credentials` і для неправильного username, і для неправильного пароля.
- Refresh token одноразовий: після використання він видаляється з бази. Повторне використання дає `401`.
- Кожен refresh token містить унікальний `jti`, тому токени, видані в одну секунду, не збігаються.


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
│   │   └── validate.ts
│   ├── routes/
│   │   ├── auth.routes.ts
│   │   └── announcements.routes.ts
│   ├── validators/
│   │   ├── auth.validator.ts
│   │   └── announcements.validator.ts
│   └── openapi.ts
├── tests/
├── app.ts
├── .env.example
├── package.json
├── tsconfig.json
├── prisma.config.ts
└── README.md
```

## Prisma schema

Три моделі: `User`, `RefreshToken`, `Announcement`.

- `User` — `username` (унікальний), `email` (унікальний), хешований `password`, `name`, `createdAt`
- `RefreshToken` — `token` (унікальний), зв'язок з `User` (каскадне видалення)
- `Announcement` — `title`, `description`, `price`, `category`, зв'язок з `User`, `createdAt`, `updatedAt`

## Ліцензія

ISC
