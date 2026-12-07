import { DEFAULT_SETTINGS, type Settings } from '@casebridge/shared';
import { model, Schema, type InferSchemaType } from 'mongoose';

const officeDaySchema = new Schema(
  {
    day: { type: Number, required: true },
    open: { type: String, required: true },
    close: { type: String, required: true },
  },
  { _id: false },
);

/** The firm's own details: one record, under the id "firm". */
const settingsSchema = new Schema(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true },
    city: { type: String, required: true },
    email: { type: String, required: true },
    phone: { type: String, default: null },
    address: { type: String, default: null },
    officeHours: { type: [officeDaySchema], default: [] },
  },
  { timestamps: true },
);

export type SettingsRecord = InferSchemaType<typeof settingsSchema>;

export const SettingsModel = model('Settings', settingsSchema, 'settings');

/** The saved firm name, if an Admin has saved one. */
export async function firmName(): Promise<string | null> {
  const stored = await SettingsModel.findById('firm', { name: 1 }).lean();
  return stored?.name ?? null;
}

/** The saved details, field by field, or the demonstration values until an Admin saves. */
export async function readSettings(): Promise<Settings> {
  const stored = await SettingsModel.findById('firm').lean();
  if (!stored) return DEFAULT_SETTINGS;
  const { name, city, email, phone, address, officeHours } = stored;
  return {
    name,
    city,
    email,
    phone: phone ?? null,
    address: address ?? null,
    officeHours: officeHours.map(({ day, open, close }) => ({ day, open, close })),
  };
}
