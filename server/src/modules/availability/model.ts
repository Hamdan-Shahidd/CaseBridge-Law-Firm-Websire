import { CONSULTATION_MODES, SLOT_LENGTHS } from '@casebridge/shared';
import { model, Schema, type InferSchemaType } from 'mongoose';

const timeRange = new Schema(
  {
    day: { type: Number, required: true, min: 1, max: 7 },
    start: { type: String, required: true },
    end: { type: String, required: true },
  },
  { _id: false },
);

/** A lawyer's working week. Times and dates are in Asia/Karachi. */
const availabilitySchema = new Schema(
  {
    lawyerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    slotMinutes: { type: Number, enum: SLOT_LENGTHS, default: 30, required: true },
    weeklyHours: { type: [timeRange], default: [] },
    breaks: { type: [timeRange], default: [] },
    daysOff: { type: [String], default: [] },
    modes: { type: [String], enum: CONSULTATION_MODES, default: () => [...CONSULTATION_MODES] },
    meetingUrl: { type: String, default: null },
  },
  { timestamps: true },
);

export type Availability = InferSchemaType<typeof availabilitySchema>;

export const AvailabilityModel = model('Availability', availabilitySchema, 'availability');
