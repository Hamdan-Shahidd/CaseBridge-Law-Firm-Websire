import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../../../config/env.js';
import { createLocalStorage, type LocalStorage } from '../local.js';
import { createS3Storage } from '../s3.js';

const KEY = `cases/${'a'.repeat(24)}/abc_DEF-123`;
const OPTIONS = { fileName: 'حکم (final).pdf', contentType: 'application/pdf', ttlSeconds: 60 };

const tokenOf = (url: string) => new URL(url).searchParams.get('token') ?? '';

describe('local storage', () => {
  let directory: string;
  let storage: LocalStorage;
  const create = (secret: string) =>
    createLocalStorage({ directory, secret, publicUrl: 'http://localhost:4000' });

  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), 'casebridge-storage-'));
    storage = create('a'.repeat(64));
    await storage.put(KEY, Buffer.from('contents'), 'application/pdf');
  });

  afterEach(async () => {
    vi.useRealTimers();
    await rm(directory, { recursive: true, force: true });
  });

  it('serves a file through its signed link until the link expires', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const token = tokenOf(await storage.signedDownload(KEY, OPTIONS));

    const file = await storage.open(token);
    expect(file?.bytes.toString()).toBe('contents');
    expect(file?.fileName).toBe(OPTIONS.fileName);

    vi.setSystemTime(Date.now() + 61_000);
    expect(await storage.open(token)).toBeNull();
  });

  it('refuses a changed link, one signed with another secret and nonsense', async () => {
    const token = tokenOf(await storage.signedDownload(KEY, OPTIONS));
    const [payload = '', signature = ''] = token.split('.');
    const other = Buffer.from(
      JSON.stringify({ k: KEY, n: 'x.pdf', t: 'text/html', e: 9_999_999_999 }),
    ).toString('base64url');

    expect(await storage.open(`${other}.${signature}`)).toBeNull();
    expect(await storage.open(payload)).toBeNull();
    expect(await storage.open('nonsense.at-all')).toBeNull();
    expect(await create('b'.repeat(64)).open(token)).toBeNull();
  });

  it('never overwrites a file, nor writes outside its folder', async () => {
    await expect(storage.put(KEY, Buffer.from('again'), 'application/pdf')).rejects.toThrow();
    await expect(
      storage.put('cases/../../outside', Buffer.from('x'), 'text/plain'),
    ).rejects.toThrow('Invalid storage key');
  });

  it('gives null for a removed file', async () => {
    const token = tokenOf(await storage.signedDownload(KEY, OPTIONS));
    await storage.remove(KEY);

    expect(await storage.open(token)).toBeNull();
  });
});

describe('S3 storage', () => {
  it('signs a short-lived link that downloads under the file name', async () => {
    const storage = createS3Storage({
      endpoint: 'https://s3.example.test',
      region: 'test-region',
      bucket: 'casebridge-test',
      accessKeyId: 'test-key-id',
      secretAccessKey: 'test-secret-key',
    });

    const url = new URL(await storage.signedDownload(KEY, OPTIONS));

    expect(url.origin).toBe('https://s3.example.test');
    expect(url.pathname).toBe(`/casebridge-test/${KEY}`);
    expect(url.searchParams.get('X-Amz-Expires')).toBe('60');
    expect(url.searchParams.get('X-Amz-Signature')).toBeTruthy();
    expect(url.searchParams.get('response-content-disposition')).toContain(
      `filename*=UTF-8''%D8%AD%DA%A9%D9%85%20%28final%29.pdf`,
    );
    expect(url.search).not.toContain('test-secret-key');
  });
});

describe('storage settings', () => {
  const base = {
    MONGODB_URI: 'mongodb://localhost:27017/test',
    CORS_ORIGINS: 'http://localhost:5173',
    JWT_ACCESS_SECRET: 'a'.repeat(64),
  };

  it('defaults to the local store, linked through the API port', () => {
    const env = loadEnv({ ...base, PORT: '4321' });

    expect(env.STORAGE_DRIVER).toBe('local');
    expect(env.API_PUBLIC_URL).toBe('http://localhost:4321');
  });

  it('insists on every bucket setting for S3', () => {
    expect(() => loadEnv({ ...base, STORAGE_DRIVER: 's3', S3_BUCKET: 'b' })).toThrow(
      /S3_ENDPOINT[\s\S]*S3_SECRET_ACCESS_KEY/,
    );
  });
});
