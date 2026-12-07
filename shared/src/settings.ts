/** Firm details and office hours, set by an Admin and shown on the public site (M10). */
import { z } from 'zod';
import { phoneNumberSchema, VALIDATION } from './common.js';

const text = (max: number) => z.string().trim().max(max, { message: VALIDATION.tooLong });
const requiredText = (max: number) => text(max).min(1, { message: VALIDATION.required });
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { message: VALIDATION.time });

/** One day the office opens. A day without an entry is closed. 1 is Monday. */
const officeDaySchema = z
  .object({ day: z.number().int().min(1).max(7), open: clock, close: clock })
  .refine((day) => day.open < day.close, { message: VALIDATION.timeOrder, path: ['close'] });

export const settingsSchema = z.object({
  name: requiredText(120),
  city: requiredText(80),
  email: z.email({ message: VALIDATION.email }).max(200),
  /** Empty means none is shown. */
  phone: z.union([z.literal('').transform(() => null), z.null(), phoneNumberSchema]),
  address: z.union([z.literal('').transform(() => null), z.null(), requiredText(300)]),
  officeHours: z
    .array(officeDaySchema)
    .max(7)
    .refine((days) => new Set(days.map((d) => d.day)).size === days.length, {
      message: VALIDATION.rangeOverlap,
    }),
});

export const settingsResponseSchema = z.object({ settings: settingsSchema });

/** Made-up demonstration values, used until an Admin saves the firm's own. */
export const DEFAULT_SETTINGS: z.output<typeof settingsSchema> = {
  name: 'CaseBridge Demo Chambers',
  city: 'Lahore',
  email: 'office@example.test',
  phone: null,
  address: null,
  officeHours: [],
};

export type Settings = z.output<typeof settingsSchema>;
export type SettingsInput = z.input<typeof settingsSchema>;
