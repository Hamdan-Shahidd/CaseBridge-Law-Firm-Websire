import { describe, expect, it } from 'vitest';
import { loadEnv } from '../env.js';

const valid = {
  MONGODB_URI: 'mongodb://localhost:27017/casebridge',
  CORS_ORIGINS: 'http://localhost:5173, https://www.example.com',
  JWT_ACCESS_SECRET: 'test-only-secret-that-is-long-enough-for-hs256',
};

describe('loadEnv', () => {
  it('splits the origin list and applies defaults', () => {
    const env = loadEnv(valid);

    expect(env.CORS_ORIGINS).toEqual(['http://localhost:5173', 'https://www.example.com']);
    expect(env.PORT).toBe(4000);
  });

  it('prefers API_PORT, and falls back to the PORT a host sets', () => {
    expect(loadEnv({ ...valid, API_PORT: '4100', PORT: '5173' }).PORT).toBe(4100);
    expect(loadEnv({ ...valid, PORT: '10000' }).PORT).toBe(10_000);
  });

  it.each(['*', 'http://localhost:5173/', 'www.example.com', ''])(
    'rejects the origin list %j',
    (origins) => {
      expect(() => loadEnv({ ...valid, CORS_ORIGINS: origins })).toThrow(/CORS_ORIGINS/);
    },
  );

  it('names a bad variable without printing its value', () => {
    const load = () => loadEnv({ ...valid, MONGODB_URI: 'secret-value' });

    expect(load).toThrow(/MONGODB_URI/);
    expect(load).not.toThrow(/secret-value/);
  });
});
