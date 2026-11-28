import { CONSULTATION_MODES, CONSULTATION_STATUSES } from '@casebridge/shared';
import mongoose, { model, Schema, type InferSchemaType, type QueryFilter } from 'mongoose';

const visitor = new Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true },
    phone: { type: String, required: true },
  },
  { _id: false },
);

const consultationSchema = new Schema(
  {
    lawyerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    practiceAreaId: { type: Schema.Types.ObjectId, ref: 'PracticeArea', default: null },
    start: { type: Date, required: true },
    end: { type: Date, required: true },
    /** The half-hour blocks covered. No two active bookings of a lawyer may share one. */
    units: { type: [Number], required: true },
    mode: { type: String, enum: CONSULTATION_MODES, required: true },
    status: { type: String, enum: CONSULTATION_STATUSES, required: true },
    holdExpiresAt: { type: Date, default: null },
    holdTokenHash: { type: String },
    /** Hash of the secret in the emailed link. Absent until confirmed. */
    manageTokenHash: { type: String },
    /** Absent while only held: a hold stores no personal data. */
    visitor: { type: visitor },
    summary: { type: String, default: '' },
    /** Set when a case is opened for the person who consulted. */
    clientId: { type: Schema.Types.ObjectId, ref: 'Client', default: null },
    /** The client account the booking was made from or created for. */
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    /** Counts changes, so calendar apps replace the older entry. */
    sequence: { type: Number, default: 0, required: true },
    reminderDueAt: { type: Date, default: null },
    reminderSentAt: { type: Date, default: null },
    confirmedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: String, enum: ['visitor', 'firm', null], default: null },
  },
  { timestamps: true },
);

// The guarantee against double booking. Cancelled and expired bookings drop out of the index.
consultationSchema.index(
  { lawyerId: 1, units: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['held', 'confirmed'] } } },
);
// Removes dead holds a day after they lapsed.
consultationSchema.index(
  { holdExpiresAt: 1 },
  { expireAfterSeconds: 24 * 60 * 60, partialFilterExpression: { status: 'expired' } },
);
consultationSchema.index(
  { manageTokenHash: 1 },
  { unique: true, partialFilterExpression: { manageTokenHash: { $type: 'string' } } },
);
consultationSchema.index({ status: 1, holdExpiresAt: 1 });
consultationSchema.index({ status: 1, reminderDueAt: 1 });
consultationSchema.index({ status: 1, start: 1 });
consultationSchema.index({ lawyerId: 1, start: 1 });
consultationSchema.index({ 'visitor.email': 1, start: 1 });

export type Consultation = InferSchemaType<typeof consultationSchema>;

export const ConsultationModel = model('Consultation', consultationSchema);

/** Bookings that occupy their time: confirmed, or held and not yet lapsed. */
export function activeFilter(now: Date): QueryFilter<Consultation> {
  return {
    $or: [
      { status: 'confirmed' },
      { status: 'held', holdExpiresAt: mongoose.trusted({ $gt: now }) },
    ],
  };
}
