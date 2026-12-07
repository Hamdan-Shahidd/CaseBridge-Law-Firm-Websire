import type { RequestHandler } from 'express';
import type { Env } from '../../config/env.js';
import { AppError } from '../../middleware/errors.js';
import { createLocalStorage, type LocalStorage } from './local.js';
import { createS3Storage } from './s3.js';
import { attachment, type Storage } from './types.js';

export type { Storage } from './types.js';

export function createStorage(env: Env): { storage: Storage; local: LocalStorage | null } {
  if (env.STORAGE_DRIVER === 's3') {
    // loadEnv has already insisted on all of these.
    const storage = createS3Storage({
      endpoint: env.S3_ENDPOINT as string,
      region: env.S3_REGION as string,
      bucket: env.S3_BUCKET as string,
      accessKeyId: env.S3_ACCESS_KEY_ID as string,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY as string,
    });
    return { storage, local: null };
  }
  const local = createLocalStorage({
    directory: env.STORAGE_DIR,
    secret: env.JWT_ACCESS_SECRET,
    publicUrl: env.API_PUBLIC_URL,
  });
  return { storage: local, local };
}

/** GET /files, for the local store only. The signed link is the whole proof of access. */
export function createFilesHandler(local: LocalStorage): RequestHandler {
  return async (req, res) => {
    const { token } = req.query;
    const file = typeof token === 'string' ? await local.open(token) : null;
    if (!file) {
      throw new AppError(403, 'FORBIDDEN', 'This download link is invalid or has expired.');
    }
    res
      .set({
        'Content-Type': file.contentType,
        'Content-Disposition': attachment(file.fileName),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      })
      .send(file.bytes);
  };
}
