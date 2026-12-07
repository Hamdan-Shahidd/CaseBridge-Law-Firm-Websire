/** How Express calls the AI service, and what it does when the answer cannot be trusted. */
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../../../config/env.js';
import { CHAT_ANSWER } from '../../../test/ai.js';
import { AiUnavailableError, createAiClient } from '../client.js';

const BASE_ENV = {
  NODE_ENV: 'test',
  MONGODB_URI: 'mongodb://localhost:27017/x',
  CORS_ORIGINS: 'http://localhost:5173',
  JWT_ACCESS_SECRET: 'test-only-secret-that-is-long-enough-for-hs256',
};
const ON = {
  ...BASE_ENV,
  AI_SERVICE_URL: 'http://localhost:8000',
  AI_SERVICE_TOKEN: 'a'.repeat(40),
  INTERNAL_API_TOKEN: 'b'.repeat(40),
};

const answering = (response: () => Response | Promise<Response>) => {
  const seen: { url: string; init: RequestInit | undefined }[] = [];
  const fake: typeof fetch = async (input, init) => {
    seen.push({ url: input instanceof URL ? input.href : '', init });
    return response();
  };
  return { seen, client: createAiClient(loadEnv(ON), fake) };
};

describe('AI client', () => {
  it('is off, and says so, without a service address', async () => {
    const client = createAiClient(loadEnv(BASE_ENV));
    expect(client.enabled).toBe(false);
    await expect(client.chat({})).rejects.toBeInstanceOf(AiUnavailableError);
  });

  it('sends the service token and returns a checked answer', async () => {
    const { client, seen } = answering(() => Response.json(CHAT_ANSWER));
    expect(await client.chat({ a: 1 })).toEqual(CHAT_ANSWER);
    expect(seen[0]?.url).toBe('http://localhost:8000/chat');
    expect(new Headers(seen[0]?.init?.headers).get('authorization')).toBe(
      `Bearer ${'a'.repeat(40)}`,
    );
  });

  it.each([
    ['an error status', () => new Response('secret detail', { status: 500 })],
    ['text that is not JSON', () => new Response('<html>')],
    ['an answer of the wrong shape', () => Response.json({ reply: 5 })],
    ['a network failure', () => Promise.reject(new Error('ECONNREFUSED'))],
  ])('reports %s as unavailable, without detail', async (_label, response) => {
    const { client } = answering(response);
    const error = await client.chat({}).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AiUnavailableError);
    expect((error as Error).message).not.toContain('secret');
  });

  it('needs both tokens, and different ones, when a service address is set', () => {
    expect(() => loadEnv({ ...ON, AI_SERVICE_TOKEN: '' })).toThrow('AI_SERVICE_TOKEN');
    expect(() => loadEnv({ ...ON, INTERNAL_API_TOKEN: ON.AI_SERVICE_TOKEN })).toThrow('differ');
  });
});
