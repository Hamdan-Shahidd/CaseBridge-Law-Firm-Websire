import { apiErrorSchema } from '@casebridge/shared';
import { z } from 'zod';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const successSchema = z.object({ data: z.unknown() });

/** GETs an API path, unwraps `{ data }` and checks it against the schema. */
export async function apiGet<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    // Send the session cookies.
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  const body: unknown = await response.json().catch(() => undefined);

  if (!response.ok) {
    const parsed = apiErrorSchema.safeParse(body);
    throw new ApiError(
      response.status,
      parsed.data?.error.code ?? 'UNKNOWN',
      parsed.data?.error.message ?? 'The request failed',
    );
  }

  return schema.parse(successSchema.parse(body).data);
}
