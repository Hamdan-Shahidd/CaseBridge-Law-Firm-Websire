/** Cases, their timeline and internal notes (M5). */
import { z } from 'zod';
import { dateSchema } from './booking.js';
import { objectIdSchema, paginationQuerySchema, VALIDATION } from './common.js';
import { CASE_STATUSES, CASE_TYPES, opposingPartySchema } from './intakes.js';

/** Events the system writes as things happen. They cannot be added or hidden by hand. */
export const SYSTEM_EVENT_TYPES = [
  'case_opened',
  'hearing_scheduled',
  'hearing_rescheduled',
  'hearing_updated',
  'hearing_held',
  'hearing_cancelled',
  'document_shared',
  'status_changed',
] as const;
/** Events the firm records. */
export const MANUAL_EVENT_TYPES = ['filed', 'order_passed', 'document_received', 'other'] as const;
export const CASE_EVENT_TYPES = [...SYSTEM_EVENT_TYPES, ...MANUAL_EVENT_TYPES] as const;

export type CaseEventType = (typeof CASE_EVENT_TYPES)[number];

export const CASE_ERRORS = {
  /** A deactivated case can be read by an Admin but not changed. */
  deactivated: 'CASE_DEACTIVATED',
  systemEvent: 'SYSTEM_EVENT',
} as const;

const text = (max: number) => z.string().trim().max(max, { message: VALIDATION.tooLong });
const requiredText = (max: number) => text(max).min(1, { message: VALIDATION.required });
/** An empty box means "not known". */
const optionalText = (max: number) =>
  z.union([z.literal('').transform(() => null), z.null(), requiredText(max)]);

export const listCasesQuerySchema = paginationQuerySchema.extend({
  status: z.enum(CASE_STATUSES).optional(),
  court: z.string().trim().max(160).optional(),
  lawyerId: objectIdSchema.optional(),
  clientId: objectIdSchema.optional(),
  /** Searches case numbers, titles and client names. */
  q: z.string().trim().max(100).optional(),
  /** Admins only: show deactivated cases instead of active ones. */
  deactivated: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});

export const updateCaseSchema = z
  .object({
    title: requiredText(160),
    court: optionalText(160),
    courtCaseNumber: optionalText(80),
    judge: optionalText(120),
    type: z.enum(CASE_TYPES),
    status: z.enum(CASE_STATUSES),
    opposingParties: z.array(opposingPartySchema).max(20, { message: VALIDATION.tooMany }),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, { message: VALIDATION.nothingToUpdate });

export const assignLawyersSchema = z.object({
  lawyerIds: z
    .array(objectIdSchema)
    .min(1, { message: VALIDATION.required })
    .max(10, { message: VALIDATION.tooMany }),
});

const personRefSchema = z.object({ id: z.string(), name: z.string() });

export const caseSummarySchema = z.object({
  id: z.string(),
  caseNumber: z.string(),
  courtCaseNumber: z.string().nullable(),
  title: z.string(),
  type: z.enum(CASE_TYPES),
  status: z.enum(CASE_STATUSES),
  court: z.string().nullable(),
  clients: z.array(personRefSchema),
  lawyers: z.array(personRefSchema),
  openedAt: z.string(),
  isActive: z.boolean(),
});

/** When and where a hearing is, in Pakistan time. */
const nextHearingSchema = z.object({
  date: z.string(),
  time: z.string().nullable(),
  court: z.string().nullable(),
});

export const caseDetailSchema = caseSummarySchema.extend({
  /** The soonest hearing still to come. */
  nextHearing: nextHearingSchema.nullable(),
  judge: z.string().nullable(),
  opposingParties: z.array(z.object({ name: z.string(), aliases: z.array(z.string()) })),
  closedAt: z.string().nullable(),
  intakeId: z.string().nullable(),
});

export const caseResponseSchema = z.object({ case: caseDetailSchema });

/** The choices for the list's filters, taken from the cases this person may see. */
export const caseFiltersSchema = z.object({
  courts: z.array(z.string()),
  lawyers: z.array(personRefSchema),
  clients: z.array(personRefSchema),
});

// ---- Timeline -------------------------------------------------------------------------------

export const createCaseEventSchema = z.object({
  type: z.enum(MANUAL_EVENT_TYPES, { message: VALIDATION.required }),
  title: requiredText(200),
  date: dateSchema,
  /** Internal unless ticked. */
  visibleToClient: z.boolean().default(false),
});

/** What a hearing entry is about. Reasons for a change are never part of it. */
export const eventHearingSchema = z.object({
  date: z.string(),
  time: z.string().nullable(),
  court: z.string().nullable(),
  /** Set when the date or time moved. */
  previousDate: z.string().nullable(),
  previousTime: z.string().nullable(),
});

export const caseEventSchema = z.object({
  hearing: eventHearingSchema.nullable(),
  id: z.string(),
  type: z.enum(CASE_EVENT_TYPES),
  /**
   * What was typed for a manual event. For system events: the new status, the file name, or
   * nothing; the app words the event from its type.
   */
  title: z.string(),
  date: z.string(),
  visibleToClient: z.boolean(),
  createdByName: z.string().nullable(),
  /** Manual events can be hidden. */
  manual: z.boolean(),
});

export const caseEventResponseSchema = z.object({ event: caseEventSchema });

// ---- Internal notes -------------------------------------------------------------------------

export const createCaseNoteSchema = z.object({ body: requiredText(5000) });

export const caseNoteSchema = z.object({
  id: z.string(),
  body: z.string(),
  authorName: z.string().nullable(),
  createdAt: z.string(),
  /** The author, or an Admin. */
  mayHide: z.boolean(),
});

export const caseNoteResponseSchema = z.object({ note: caseNoteSchema });

export type ListCasesQuery = z.output<typeof listCasesQuerySchema>;
export type UpdateCase = z.output<typeof updateCaseSchema>;
export type UpdateCaseInput = z.input<typeof updateCaseSchema>;
export type AssignLawyers = z.output<typeof assignLawyersSchema>;
export type CaseSummary = z.infer<typeof caseSummarySchema>;
export type CaseDetail = z.infer<typeof caseDetailSchema>;
export type CaseFilters = z.infer<typeof caseFiltersSchema>;
export type CreateCaseEvent = z.output<typeof createCaseEventSchema>;
export type CaseEvent = z.infer<typeof caseEventSchema>;
export type EventHearing = z.infer<typeof eventHearingSchema>;
export type CreateCaseNote = z.output<typeof createCaseNoteSchema>;
export type CaseNote = z.infer<typeof caseNoteSchema>;
