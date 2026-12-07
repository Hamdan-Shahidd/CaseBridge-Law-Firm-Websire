import type { Response } from 'express';

/** Sends a file the server has just built, as a download that no cache keeps. */
export function sendAttachment(
  res: Response,
  file: { buffer: Buffer; fileName: string; mimeType: string; fallbackName: string },
): void {
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${file.fallbackName}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
  );
  res.setHeader('Cache-Control', 'no-store');
  res.send(file.buffer);
}
