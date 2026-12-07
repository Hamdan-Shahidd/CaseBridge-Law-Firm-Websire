/**
 * Files on this computer's disk, for development and tests. Download links carry their own
 * signature and expiry, so serving them needs no session.
 */
import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Storage } from './types.js';

/** Keys are made for documents and message attachments; anything else never reaches the disk. */
const KEY = /^cases\/[a-f\d]{24}\/(messages\/)?[\w-]+$/;

interface Claims {
  k: string;
  n: string;
  t: string;
  /** Expiry, in seconds since 1970. */
  e: number;
}

export interface LocalStorage extends Storage {
  /** The file a link points at, or null if the link is not genuine or has expired. */
  open(token: string): Promise<{ bytes: Buffer; fileName: string; contentType: string } | null>;
}

export function createLocalStorage(options: {
  directory: string;
  secret: string;
  publicUrl: string;
}): LocalStorage {
  const root = path.resolve(options.directory);
  // A key of its own, derived from the server's secret, so a download link can never pass for
  // any other kind of token.
  const signingKey = Buffer.from(
    hkdfSync('sha256', options.secret, '', 'casebridge:file-download', 32),
  );
  const sign = (payload: string) =>
    createHmac('sha256', signingKey).update(payload).digest('base64url');

  function fileFor(key: string): string {
    if (!KEY.test(key)) throw new Error('Invalid storage key');
    return path.join(root, ...key.split('/'));
  }

  function verify(token: string): Claims | null {
    const [payload = '', signature = ''] = token.split('.');
    const expected = Buffer.from(sign(payload));
    const given = Buffer.from(signature);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as Claims;
    return claims.e * 1000 > Date.now() ? claims : null;
  }

  return {
    async put(key, bytes) {
      const file = fileFor(key);
      await mkdir(path.dirname(file), { recursive: true });
      // Never overwrite: every version has its own key.
      await writeFile(file, bytes, { flag: 'wx' });
    },

    signedDownload(key, { fileName, contentType, ttlSeconds }) {
      const claims: Claims = {
        k: key,
        n: fileName,
        t: contentType,
        e: Math.floor(Date.now() / 1000) + ttlSeconds,
      };
      const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
      // In the query string, which the request log leaves out.
      return Promise.resolve(`${options.publicUrl}/files?token=${payload}.${sign(payload)}`);
    },

    async remove(key) {
      await rm(fileFor(key), { force: true });
    },

    async open(token) {
      const claims = verify(token);
      if (!claims) return null;
      try {
        const bytes = await readFile(fileFor(claims.k));
        return { bytes, fileName: claims.n, contentType: claims.t };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
      }
    },
  };
}
