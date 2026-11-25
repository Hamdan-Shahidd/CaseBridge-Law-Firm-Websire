import type { RequestHandler } from 'express';
import type { z } from 'zod';
import { AppError } from './errors.js';

const PARTS = ['params', 'query', 'body'] as const;

type Part = (typeof PARTS)[number];

/**
 * Validates parts of a request. Parsed values are put on `res.locals.validated`, because Express 5
 * makes `req.query` read-only. Handlers should read from there, not from `req`.
 */
export function validate(schemas: Partial<Record<Part, z.ZodType>>): RequestHandler {
  return (req, res, next) => {
    const validated: Partial<Record<Part, unknown>> = {};
    const details: { path: string; message: string }[] = [];

    for (const part of PARTS) {
      const schema = schemas[part];
      if (!schema) continue;

      const result = schema.safeParse(req[part]);
      if (result.success) {
        validated[part] = result.data;
      } else {
        details.push(
          ...result.error.issues.map((issue) => ({
            path: [part, ...issue.path].map(String).join('.'),
            message: issue.message,
          })),
        );
      }
    }

    if (details.length > 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request', details);
    }

    res.locals.validated = validated;
    next();
  };
}
