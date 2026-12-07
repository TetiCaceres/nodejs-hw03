import fs from 'node:fs';
import type { Request, Response, NextFunction } from 'express';
import type { ZodType } from 'zod';

function formatIssues(issues: { path: PropertyKey[]; message: string }[]) {
  return issues.map((i) => ({
    field: i.path.map(String).join('.'),
    message: i.message,
  }));
}

export const validateBody =
  (schema: ZodType) => (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      // multer уже міг зберегти файл на диск - не залишаємо сміття
      if (req.file) fs.unlink(req.file.path, () => {});
      return res
        .status(400)
        .json({ message: 'Validation error', errors: formatIssues(result.error.issues) });
    }
    req.body = result.data;
    next();
  };

export const validateParams =
  (schema: ZodType) => (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.params);
    if (!result.success) {
      return res
        .status(400)
        .json({ message: 'Validation error', errors: formatIssues(result.error.issues) });
    }
    req.params = result.data as any;
    next();
  };

export const validateQuery =
  (schema: ZodType) => (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      return res
        .status(400)
        .json({ message: 'Validation error', errors: formatIssues(result.error.issues) });
    }
    // у Express 5 req.query - getter, тому перевизначаємо через defineProperty
    Object.defineProperty(req, 'query', {
      value: result.data,
      writable: true,
      configurable: true,
    });
    next();
  };
