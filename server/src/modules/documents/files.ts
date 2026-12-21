/** Receiving an upload and deciding whether the file may be kept. */
import {
  DOCUMENT_ERRORS,
  FILE_TYPES,
  MAX_ATTACHMENTS,
  MAX_FILE_BYTES,
  MAX_MESSAGE_LENGTH,
  MESSAGE_ERRORS,
} from '@casebridge/shared';
import type { RequestHandler } from 'express';
import { fileTypeFromBuffer } from 'file-type';
import { createHash } from 'node:crypto';
import multer, { MulterError } from 'multer';
import { AppError } from '../../middleware/errors.js';

const reader = (limits: multer.Options['limits']) =>
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_FILE_BYTES, ...limits },
    // File names arrive as UTF-8; the default would garble Urdu.
    defParamCharset: 'utf8',
  });

/** Runs a multer parser and turns its refusals into the API's own errors. */
function receive(parse: RequestHandler): RequestHandler {
  return (req, res, next) => {
    void parse(req, res, (error: unknown) => {
      const code = error instanceof MulterError ? error.code : null;
      if (!error) {
        next();
      } else if (code === 'LIMIT_FILE_SIZE') {
        next(new AppError(413, DOCUMENT_ERRORS.tooLarge, 'The file is larger than 10 MB.'));
      } else if (code === 'LIMIT_FILE_COUNT' || code === 'LIMIT_UNEXPECTED_FILE') {
        next(new AppError(400, MESSAGE_ERRORS.tooManyFiles, 'Too many files.'));
      } else {
        next(
          new AppError(400, 'VALIDATION_ERROR', 'Send the files in a form.', [
            { path: 'body.file', message: 'validation.required' },
          ]),
        );
      }
    });
  };
}

/** Reads one file from a multipart form into memory, refusing anything too large. */
export const receiveFile = receive(
  reader({ files: 1, fields: 4, fieldSize: 200, parts: 6 }).single('file'),
);

/** An optional file with a short form (a WhatsApp message): the text may be long. */
export const receiveOutgoingFile = receive(
  reader({ files: 1, fields: 4, fieldSize: 4096 * 4, parts: 6 }).single('file'),
);

/** A message: its text and a few files. The text limit counts bytes, and Urdu takes several. */
export const receiveAttachments = receive(
  reader({
    files: MAX_ATTACHMENTS,
    fields: 2,
    fieldSize: MAX_MESSAGE_LENGTH * 4,
    parts: MAX_ATTACHMENTS + 2,
  }).array('files', MAX_ATTACHMENTS),
);

const refused = () =>
  new AppError(
    400,
    DOCUMENT_ERRORS.typeNotAllowed,
    'Only PDF, JPG, PNG and Word (.docx) files are accepted.',
  );

/** Without folders, control characters or marks that make a name display as something else. */
export function cleanFileName(name: string): string {
  const base = (name.split(/[\\/]/).pop() ?? '')
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex -- removing control characters is the point
    .replace(/[\u0000-\u001f\u007f\p{Bidi_Control}]/gu, '')
    .trim();
  if (base.length <= 150) return base;
  const dot = base.lastIndexOf('.');
  const ending = dot > 0 ? base.slice(dot).slice(0, 10) : '';
  return base.slice(0, 150 - ending.length) + ending;
}

/**
 * The type comes from the file's own bytes, never from what the sender says, and the name's ending
 * must agree with it.
 */
export async function inspect(file: { buffer: Buffer; originalname: string }) {
  const detected = await fileTypeFromBuffer(file.buffer);
  const endings = detected ? FILE_TYPES[detected.mime] : undefined;
  const fileName = cleanFileName(file.originalname);
  const ending = fileName.includes('.') ? fileName.split('.').pop()?.toLowerCase() : undefined;
  if (!detected || !endings || !ending || !endings.includes(ending)) throw refused();

  return {
    fileName,
    mimeType: detected.mime,
    size: file.buffer.length,
    sha256: createHash('sha256').update(file.buffer).digest('hex'),
  };
}
