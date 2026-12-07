/**
 * What a client may see of their cases. Each field is listed on purpose: nothing internal belongs
 * here, and internal notes have no field at all.
 */
import { z } from 'zod';
import { CASE_EVENT_TYPES, eventHearingSchema } from './cases.js';
import { CHECKLIST_ITEM_STATUSES, checklistCountsSchema } from './checklists.js';
import { DOCUMENT_FOLDERS } from './documents.js';
import { CASE_STATUSES, CASE_TYPES } from './intakes.js';

export const portalCaseSchema = z.object({
  id: z.string(),
  caseNumber: z.string(),
  courtCaseNumber: z.string().nullable(),
  title: z.string(),
  type: z.enum(CASE_TYPES),
  status: z.enum(CASE_STATUSES),
  court: z.string().nullable(),
  /** The names of the assigned lawyers. */
  lawyers: z.array(z.string()),
  openedAt: z.string(),
});

export const portalHearingSchema = z.object({
  id: z.string(),
  date: z.string(),
  time: z.string().nullable(),
  court: z.string().nullable(),
  purpose: z.string(),
});

/** A case in the client's list, with what is coming and what is waiting for them. */
export const portalCaseSummarySchema = portalCaseSchema.extend({
  nextHearing: portalHearingSchema.nullable(),
  checklist: checklistCountsSchema,
  unreadMessages: z.number().int(),
});

/** A request for documents as the client sees it: no reviewer, and only their own files. */
export const portalDocumentRequestSchema = z.object({
  id: z.string(),
  dueDate: z.string().nullable(),
  createdAt: z.string(),
  items: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      status: z.enum(CHECKLIST_ITEM_STATUSES),
      /** Why the firm sent it back. */
      rejectReason: z.string().nullable(),
      file: z.object({ fileName: z.string(), size: z.number().int() }).nullable(),
      submittedAt: z.string().nullable(),
    }),
  ),
});

export const portalDocumentRequestResponseSchema = z.object({
  request: portalDocumentRequestSchema,
});

export const portalCaseDetailSchema = z.object({
  case: portalCaseSchema,
  checklist: checklistCountsSchema,
  unreadMessages: z.number().int(),
  events: z.array(
    z.object({
      type: z.enum(CASE_EVENT_TYPES),
      title: z.string(),
      date: z.string(),
      hearing: eventHearingSchema.nullable(),
    }),
  ),
  /** Hearings still to come, the soonest first. */
  hearings: z.array(portalHearingSchema),
  documents: z.array(
    z.object({
      id: z.string(),
      fileName: z.string(),
      folder: z.enum(DOCUMENT_FOLDERS),
      version: z.number().int(),
      size: z.number().int(),
      createdAt: z.string(),
    }),
  ),
});

export type PortalCase = z.infer<typeof portalCaseSchema>;
export type PortalCaseDetail = z.infer<typeof portalCaseDetailSchema>;
export type PortalCaseSummary = z.infer<typeof portalCaseSummarySchema>;
export type PortalHearing = z.infer<typeof portalHearingSchema>;
export type PortalDocumentRequest = z.infer<typeof portalDocumentRequestSchema>;
