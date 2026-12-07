/** Case documents: folders, versions, visibility and upload limits (M5). */
import { z } from 'zod';

export const DOCUMENT_FOLDERS = [
  'pleadings',
  'evidence',
  'orders',
  'correspondence',
  'client_documents',
  'other',
] as const;

/** internal: the firm only. client: also shown to the case's clients. */
export const DOCUMENT_VISIBILITIES = ['internal', 'client'] as const;

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

/** The accepted types and the file name endings each may have. */
export const FILE_TYPES: Record<string, readonly string[]> = {
  'application/pdf': ['pdf'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['docx'],
};

export const FILE_EXTENSIONS: readonly string[] = Object.values(FILE_TYPES).flat();

export const DOCUMENT_ERRORS = {
  tooLarge: 'FILE_TOO_LARGE',
  typeNotAllowed: 'FILE_TYPE_NOT_ALLOWED',
} as const;

export type DocumentFolder = (typeof DOCUMENT_FOLDERS)[number];
export type DocumentVisibility = (typeof DOCUMENT_VISIBILITIES)[number];

/** The text fields sent beside the file in an upload form. */
export const uploadDocumentSchema = z.object({
  folder: z.enum(DOCUMENT_FOLDERS),
  visibility: z.enum(DOCUMENT_VISIBILITIES).default('internal'),
});

export const setVisibilitySchema = z.object({ visibility: z.enum(DOCUMENT_VISIBILITIES) });

export const documentSchema = z.object({
  /** One version. The links of every version of a document share `groupId`. */
  id: z.string(),
  groupId: z.string(),
  caseId: z.string(),
  version: z.number().int(),
  folder: z.enum(DOCUMENT_FOLDERS),
  fileName: z.string(),
  mimeType: z.string(),
  size: z.number().int(),
  visibility: z.enum(DOCUMENT_VISIBILITIES),
  uploadedByName: z.string().nullable(),
  createdAt: z.string(),
});

export const documentResponseSchema = z.object({ document: documentSchema });

export const downloadLinkSchema = z.object({ url: z.string(), expiresAt: z.string() });

export type UploadDocument = z.output<typeof uploadDocumentSchema>;
export type CaseDocument = z.infer<typeof documentSchema>;
export type DownloadLink = z.infer<typeof downloadLinkSchema>;
