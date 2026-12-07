/**
 * The only way Express talks to the AI service. Every call carries the service token, has a
 * timeout, and has its answer checked against a schema before anything uses it. A failure is
 * reported as `AiUnavailableError`, never as a raw network error.
 */
import {
  aiChatResponseSchema,
  aiDraftResponseSchema,
  type AiChatResponse,
  type AiDraftResponse,
} from '@casebridge/shared';
import type { z } from 'zod';
import type { Env } from '../../config/env.js';

export class AiUnavailableError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = 'AiUnavailableError';
  }
}

export interface AiClient {
  /** False when no AI service is set up. */
  readonly enabled: boolean;
  chat(body: unknown): Promise<AiChatResponse>;
  draft(body: unknown): Promise<AiDraftResponse>;
}

export function createAiClient(env: Env, doFetch: typeof fetch = fetch): AiClient {
  const base = env.AI_SERVICE_URL;
  const token = env.AI_SERVICE_TOKEN;
  const enabled = Boolean(base && token && env.INTERNAL_API_TOKEN);

  async function post<T extends z.ZodType>(
    path: string,
    body: unknown,
    schema: T,
  ): Promise<z.output<T>> {
    if (!base || !token) throw new AiUnavailableError('not configured');
    let response: Response;
    try {
      response = await doFetch(new URL(path, base), {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(env.AI_TIMEOUT_MS),
      });
    } catch {
      throw new AiUnavailableError('unreachable or too slow');
    }
    // Only the status goes in the error: a body could echo what the visitor wrote.
    if (!response.ok) throw new AiUnavailableError(`status ${response.status}`);
    const parsed = schema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw new AiUnavailableError('unexpected answer');
    return parsed.data;
  }

  return {
    enabled,
    chat: (body) => post('/chat', body, aiChatResponseSchema),
    draft: (body) => post('/draft', body, aiDraftResponseSchema),
  };
}
