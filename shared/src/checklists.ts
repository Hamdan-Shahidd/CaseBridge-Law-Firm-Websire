/** The document checklist (M7): the firm asks, the client uploads, the firm accepts or sends back. */
import { z } from 'zod';
import { dateSchema } from './booking.js';
import { objectIdSchema, VALIDATION } from './common.js';

/** requested: waiting for the client. submitted: waiting for the firm. */
export const CHECKLIST_ITEM_STATUSES = ['requested', 'submitted', 'accepted', 'rejected'] as const;
export type ChecklistItemStatus = (typeof CHECKLIST_ITEM_STATUSES)[number];

export const MAX_CHECKLIST_ITEMS = 20;

export const CHECKLIST_ERRORS = {
  /** The item changed since it was loaded: another upload or another review. */
  changed: 'CHECKLIST_CHANGED',
  accepted: 'ITEM_ALREADY_ACCEPTED',
  /** There is no file to accept: none was sent, or the firm removed it. */
  fileMissing: 'CHECKLIST_FILE_MISSING',
  datePast: 'DUE_DATE_PAST',
  /** The chosen client is not on the case or cannot sign in. */
  noClient: 'CHECKLIST_NO_CLIENT',
  caseClosed: 'CASE_CLOSED',
} as const;

const requiredText = (max: number) =>
  z
    .string()
    .trim()
    .min(1, { message: VALIDATION.required })
    .max(max, { message: VALIDATION.tooLong });

export const createDocumentRequestSchema = z.object({
  /** Which of the case's clients is asked. Only they see the request. */
  clientId: objectIdSchema,
  items: z
    .array(z.object({ label: requiredText(120) }))
    .min(1, { message: VALIDATION.required })
    .max(MAX_CHECKLIST_ITEMS, { message: VALIDATION.tooMany }),
  /** A day in Pakistan. Empty means there is none. */
  dueDate: z.union([z.literal('').transform(() => null), z.null(), dateSchema]).default(null),
});

export const checklistItemParamsSchema = z.object({ id: objectIdSchema, itemId: objectIdSchema });

/** `documentId` is the file the reviewer looked at, so a newer upload is never judged unseen. */
export const reviewChecklistItemSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('accept'), documentId: objectIdSchema }),
  z.object({
    action: z.literal('reject'),
    documentId: objectIdSchema.nullable(),
    /** Shown to the client, so they know what to send instead. */
    reason: requiredText(500),
  }),
  z.object({ action: z.literal('withdraw') }),
]);

export const checklistItemSchema = z.object({
  id: z.string(),
  label: z.string(),
  status: z.enum(CHECKLIST_ITEM_STATUSES),
  rejectReason: z.string().nullable(),
  /** Null if nothing was sent, or the firm has since removed the document. */
  file: z
    .object({
      documentId: z.string(),
      fileName: z.string(),
      size: z.number().int(),
      version: z.number().int(),
    })
    .nullable(),
  submittedAt: z.string().nullable(),
  reviewedAt: z.string().nullable(),
  reviewedByName: z.string().nullable(),
});

/** A request as the firm sees it. */
export const documentRequestSchema = z.object({
  id: z.string(),
  caseId: z.string(),
  clientId: z.string(),
  clientName: z.string(),
  dueDate: z.string().nullable(),
  createdAt: z.string(),
  createdByName: z.string().nullable(),
  items: z.array(checklistItemSchema),
});

export const documentRequestResponseSchema = z.object({ request: documentRequestSchema });

/** How far a client's checklist on a case has got. Withdrawn items are not counted. */
export const checklistCountsSchema = z.object({
  total: z.number().int(),
  /** Still to be sent, or sent back. */
  needed: z.number().int(),
  inReview: z.number().int(),
  accepted: z.number().int(),
});

export type CreateDocumentRequest = z.output<typeof createDocumentRequestSchema>;
export type CreateDocumentRequestInput = z.input<typeof createDocumentRequestSchema>;
export type ReviewChecklistItem = z.output<typeof reviewChecklistItemSchema>;
export type ChecklistItem = z.infer<typeof checklistItemSchema>;
export type DocumentRequest = z.infer<typeof documentRequestSchema>;
export type ChecklistCounts = z.infer<typeof checklistCountsSchema>;
