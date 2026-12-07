/** Consultation booking (M3): working hours, open slots, holds, bookings and their changes. */
import { z } from 'zod';
import { emailSchema, linkTokenSchema } from './auth.js';
import {
  LANGUAGES,
  objectIdSchema,
  paginationQuerySchema,
  phoneNumberSchema,
  VALIDATION,
} from './common.js';
import { slugSchema } from './content.js';
import { personNameSchema } from './users.js';

/** Appointments are entered and shown in Pakistan time, and stored in UTC. */
export const TIME_ZONE = 'Asia/Karachi';

/** How long a chosen slot is kept while the visitor fills in their details. */
export const HOLD_MINUTES = 10;
/** Visitors may reschedule or cancel until this long before the start. */
export const CHANGE_CUTOFF_HOURS = 24;
/** The earliest bookable slot starts this long from now. */
export const MIN_NOTICE_HOURS = 3;
/** The latest bookable date is this many days after today. */
export const HORIZON_DAYS = 60;
/** Every working range, break and slot starts and ends on this grid. */
export const SLOT_STEP_MINUTES = 30;

export const SLOT_LENGTHS = [30, 60] as const;
export const CONSULTATION_MODES = ['in_person', 'online'] as const;
export const CONSULTATION_STATUSES = ['held', 'confirmed', 'cancelled', 'expired'] as const;

export type SlotLength = (typeof SLOT_LENGTHS)[number];
export type ConsultationMode = (typeof CONSULTATION_MODES)[number];
export type ConsultationStatus = (typeof CONSULTATION_STATUSES)[number];

export const BOOKING_ERRORS = {
  /** Someone else took the time between choosing it and holding it. */
  slotTaken: 'SLOT_TAKEN',
  /** The time is not one the lawyer offers (any more). */
  slotUnavailable: 'SLOT_UNAVAILABLE',
  holdExpired: 'HOLD_EXPIRED',
  tooLate: 'TOO_LATE_TO_CHANGE',
} as const;

/** "HH:mm" on the half-hour grid. */
export const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):(00|30)$/, { message: VALIDATION.timeStep });

/** A calendar date in Pakistan, "YYYY-MM-DD". */
export const dateSchema = z.string().refine(
  (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  },
  { message: VALIDATION.date },
);

const instantSchema = z.iso.datetime({ message: VALIDATION.date });

// ---- Availability ---------------------------------------------------------------------------

/** Day 1 is Monday and day 7 is Sunday. */
export const timeRangeSchema = z
  .object({
    day: z.coerce.number().int().min(1).max(7),
    start: timeSchema,
    end: timeSchema,
  })
  .refine((range) => range.start < range.end, { message: VALIDATION.timeOrder, path: ['end'] });

export type TimeRange = z.output<typeof timeRangeSchema>;

/** Index of the first range that starts before an earlier one on the same day has ended. */
function firstOverlap(ranges: TimeRange[]): number {
  return ranges.findIndex((range, index) =>
    ranges.some(
      (other, otherIndex) =>
        otherIndex < index &&
        other.day === range.day &&
        range.start < other.end &&
        other.start < range.end,
    ),
  );
}

export const availabilitySchema = z
  .object({
    slotMinutes: z.coerce.number().pipe(z.union([z.literal(30), z.literal(60)])),
    weeklyHours: z.array(timeRangeSchema).max(50, { message: VALIDATION.tooMany }),
    breaks: z.array(timeRangeSchema).max(50, { message: VALIDATION.tooMany }),
    daysOff: z.array(dateSchema).max(200, { message: VALIDATION.tooMany }),
    modes: z.array(z.enum(CONSULTATION_MODES)).min(1, { message: VALIDATION.required }),
    /** The lawyer's own video-call link, sent with online bookings. */
    meetingUrl: z.union([
      z.literal('').transform(() => null),
      z.null(),
      z
        .url({ protocol: /^https$/, message: VALIDATION.httpsUrl })
        .max(500, { message: VALIDATION.tooLong }),
    ]),
  })
  .superRefine((value, context) => {
    for (const field of ['weeklyHours', 'breaks'] as const) {
      const index = firstOverlap(value[field]);
      if (index >= 0) {
        context.addIssue({
          code: 'custom',
          message: VALIDATION.rangeOverlap,
          path: [field, index, 'start'],
        });
      }
    }
    value.breaks.forEach((pause, index) => {
      const inside = value.weeklyHours.some(
        (hours) => hours.day === pause.day && hours.start <= pause.start && pause.end <= hours.end,
      );
      if (!inside) {
        context.addIssue({
          code: 'custom',
          message: VALIDATION.breakOutsideHours,
          path: ['breaks', index, 'start'],
        });
      }
    });
  });

export const lawyerIdParamsSchema = z.object({ lawyerId: objectIdSchema });

export const availabilitySettingsSchema = z.object({
  lawyerId: z.string(),
  lawyerName: z.string(),
  /** False until working hours have been saved for the first time. */
  configured: z.boolean(),
  slotMinutes: z.union([z.literal(30), z.literal(60)]),
  weeklyHours: z.array(z.object({ day: z.number(), start: z.string(), end: z.string() })),
  breaks: z.array(z.object({ day: z.number(), start: z.string(), end: z.string() })),
  daysOff: z.array(z.string()),
  modes: z.array(z.enum(CONSULTATION_MODES)),
  meetingUrl: z.string().nullable(),
});

export const availabilityLawyersSchema = z.object({
  lawyers: z.array(z.object({ id: z.string(), name: z.string() })),
});

// ---- Open slots -----------------------------------------------------------------------------

export const slotsQuerySchema = z.object({
  from: dateSchema,
  days: z.coerce
    .number()
    .int()
    .min(1)
    .max(HORIZON_DAYS + 1)
    .default(14),
});

export const slotSchema = z.object({ start: z.string(), end: z.string() });

export const slotsResponseSchema = z.object({
  slotMinutes: z.union([z.literal(30), z.literal(60)]),
  modes: z.array(z.enum(CONSULTATION_MODES)),
  /** Only dates with at least one open slot are listed. */
  days: z.array(z.object({ date: z.string(), slots: z.array(slotSchema) })),
});

// ---- Booking by a visitor -------------------------------------------------------------------

export const createHoldSchema = z.object({
  lawyerSlug: slugSchema,
  start: instantSchema,
  mode: z.enum(CONSULTATION_MODES),
  practiceAreaSlug: slugSchema.optional(),
});

export const holdResultSchema = z.object({
  booking: z.object({
    id: z.string(),
    start: z.string(),
    end: z.string(),
    holdExpiresAt: z.string(),
  }),
  /** Proves the same browser is confirming the hold. */
  holdToken: z.string(),
});

export const releaseHoldSchema = z.object({ holdToken: linkTokenSchema });

export const bookingDetailsSchema = z.object({
  name: personNameSchema,
  email: emailSchema,
  phone: phoneNumberSchema,
  summary: z
    .string()
    .trim()
    .min(10, { message: VALIDATION.messageTooShort })
    .max(2000, { message: VALIDATION.tooLong }),
  createAccount: z.boolean().default(false),
  /** The language of the page they booked on; their emails are written in it. */
  language: z.enum(LANGUAGES).default('en'),
});

export const confirmBookingSchema = bookingDetailsSchema.extend({ holdToken: linkTokenSchema });

/** The secret from the link in the confirmation email. */
export const manageTokenSchema = z.object({ token: linkTokenSchema });

export const rescheduleBookingSchema = manageTokenSchema.extend({
  start: instantSchema,
  mode: z.enum(CONSULTATION_MODES).optional(),
});

/** A booking as its visitor sees it. */
export const publicBookingSchema = z.object({
  id: z.string(),
  status: z.enum(CONSULTATION_STATUSES),
  start: z.string(),
  end: z.string(),
  mode: z.enum(CONSULTATION_MODES),
  lawyerName: z.string(),
  /** Null when the lawyer is no longer listed, so new times cannot be offered. */
  lawyerSlug: z.string().nullable(),
  meetingUrl: z.string().nullable(),
  /** Whether it can still be rescheduled or cancelled online. */
  canChange: z.boolean(),
});

export const bookingResponseSchema = z.object({ booking: publicBookingSchema });

// ---- The firm's side ------------------------------------------------------------------------

export const listConsultationsQuerySchema = paginationQuerySchema.extend({
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  lawyerId: objectIdSchema.optional(),
  status: z.enum(['confirmed', 'cancelled']).optional(),
});

export const consultationSchema = z.object({
  id: z.string(),
  lawyerId: z.string(),
  lawyerName: z.string(),
  start: z.string(),
  end: z.string(),
  mode: z.enum(CONSULTATION_MODES),
  status: z.enum(CONSULTATION_STATUSES),
  visitor: z.object({ name: z.string(), email: z.string(), phone: z.string() }),
  summary: z.string(),
  cancelledBy: z.enum(['visitor', 'firm']).nullable(),
  createdAt: z.string(),
});

export const consultationResponseSchema = z.object({ consultation: consultationSchema });

export type Availability = z.output<typeof availabilitySchema>;
export type AvailabilityInput = z.input<typeof availabilitySchema>;
export type AvailabilitySettings = z.infer<typeof availabilitySettingsSchema>;
export type SlotsQuery = z.output<typeof slotsQuerySchema>;
export type SlotsResponse = z.infer<typeof slotsResponseSchema>;
export type CreateHold = z.output<typeof createHoldSchema>;
export type HoldResult = z.infer<typeof holdResultSchema>;
export type BookingDetailsInput = z.input<typeof bookingDetailsSchema>;
export type ConfirmBooking = z.output<typeof confirmBookingSchema>;
export type RescheduleBooking = z.output<typeof rescheduleBookingSchema>;
export type PublicBooking = z.infer<typeof publicBookingSchema>;
export type ListConsultationsQuery = z.output<typeof listConsultationsQuerySchema>;
export type Consultation = z.infer<typeof consultationSchema>;
