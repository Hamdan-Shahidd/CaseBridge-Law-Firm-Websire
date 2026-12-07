/** Court hearings: the calendar, postponements and outcomes (M6). */
import { z } from 'zod';
import { dateSchema } from './booking.js';
import { objectIdSchema, paginationQuerySchema, VALIDATION } from './common.js';

export const HEARING_STATUSES = ['scheduled', 'held', 'cancelled'] as const;
export type HearingStatus = (typeof HEARING_STATUSES)[number];

/** The longest stretch of days one calendar request may cover: two months. */
export const MAX_CALENDAR_DAYS = 62;

export const HEARING_ERRORS = {
  /** Someone else changed the hearing since it was loaded. */
  changed: 'HEARING_CHANGED',
  notScheduled: 'HEARING_NOT_SCHEDULED',
  caseClosed: 'CASE_CLOSED',
  /** A new date cannot be before today. */
  datePast: 'HEARING_DATE_PAST',
  /** An outcome cannot be recorded before the day of the hearing. */
  notYet: 'HEARING_NOT_YET',
  sameTime: 'HEARING_SAME_TIME',
} as const;

const text = (max: number) => z.string().trim().max(max, { message: VALIDATION.tooLong });
const requiredText = (max: number) => text(max).min(1, { message: VALIDATION.required });
/** An empty box means "not given". */
const optionalText = (max: number) =>
  z.union([z.literal('').transform(() => null), z.null(), requiredText(max)]);

/** "HH:mm", any minute. Empty means the court has not fixed a time. */
export const hearingTimeSchema = z.union([
  z.literal('').transform(() => null),
  z.null(),
  z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { message: VALIDATION.time }),
]);

export const createHearingSchema = z.object({
  date: dateSchema,
  time: hearingTimeSchema.default(null),
  /** Left empty, the case's court. */
  court: optionalText(160).default(null),
  purpose: requiredText(200),
});

export const updateHearingSchema = z
  .object({ court: optionalText(160), purpose: requiredText(200) })
  .partial()
  .refine((body) => Object.keys(body).length > 0, { message: VALIDATION.nothingToUpdate });

/** The hearing as the person saw it, so a change made meanwhile is not overwritten. */
const sequenceSchema = z.number().int().nonnegative();

export const rescheduleHearingSchema = z.object({
  date: dateSchema,
  time: hearingTimeSchema.default(null),
  /** Kept in the hearing's history. Never sent to the client. */
  reason: requiredText(500),
  sequence: sequenceSchema,
});

export const cancelHearingSchema = z.object({
  /** Internal, like a reason for moving. */
  reason: requiredText(500),
  sequence: sequenceSchema,
});

export const hearingOutcomeSchema = z.object({
  /** Shown to the client on the case timeline. */
  outcome: requiredText(1000),
  sequence: sequenceSchema,
});

export const calendarQuerySchema = paginationQuerySchema
  .extend({
    from: dateSchema,
    to: dateSchema,
    lawyerId: objectIdSchema.optional(),
    court: z.string().trim().max(160).optional(),
  })
  .refine(
    ({ from, to }) => {
      const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
      return days >= 0 && days < MAX_CALENDAR_DAYS;
    },
    { message: VALIDATION.date, path: ['to'] },
  );

export const hearingChangeSchema = z.object({
  oldDate: z.string(),
  oldTime: z.string().nullable(),
  newDate: z.string(),
  newTime: z.string().nullable(),
  reason: z.string(),
  changedByName: z.string().nullable(),
  changedAt: z.string(),
});

/** A hearing as the firm sees it. */
export const hearingSchema = z.object({
  id: z.string(),
  caseId: z.string(),
  caseNumber: z.string(),
  caseTitle: z.string(),
  /** The date and time in Pakistan. */
  date: z.string(),
  time: z.string().nullable(),
  court: z.string().nullable(),
  purpose: z.string(),
  status: z.enum(HEARING_STATUSES),
  outcome: z.string().nullable(),
  cancelReason: z.string().nullable(),
  /** Goes up with every change of date or cancellation. */
  sequence: z.number().int(),
  lawyers: z.array(z.object({ id: z.string(), name: z.string() })),
  history: z.array(hearingChangeSchema),
});

export const hearingResponseSchema = z.object({ hearing: hearingSchema });

export const hearingFiltersSchema = z.object({
  courts: z.array(z.string()),
  lawyers: z.array(z.object({ id: z.string(), name: z.string() })),
});

export type CreateHearing = z.output<typeof createHearingSchema>;
export type UpdateHearing = z.output<typeof updateHearingSchema>;
export type RescheduleHearing = z.output<typeof rescheduleHearingSchema>;
export type CancelHearing = z.output<typeof cancelHearingSchema>;
export type HearingOutcome = z.output<typeof hearingOutcomeSchema>;
export type CalendarQuery = z.output<typeof calendarQuerySchema>;
export type Hearing = z.infer<typeof hearingSchema>;
export type HearingChange = z.infer<typeof hearingChangeSchema>;
export type HearingFilters = z.infer<typeof hearingFiltersSchema>;
