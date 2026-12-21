import { CONSULTATION_MODES, CONSULTATION_STATUSES, LANGUAGES } from '@casebridge/shared';
import mongoose, {
  model,
  Schema,
  type InferSchemaType,
  type QueryFilter,
  type Types,
} from 'mongoose';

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
    /** Absent while only held, unless the hold waits for a payment. */
    visitor: { type: visitor },
    summary: { type: String, default: '' },
    /** The language the visitor booked in, used for their emails when they have no account. */
    language: { type: String, enum: LANGUAGES, default: 'en' },
    /** Set when a case is opened for the person who consulted. */
    clientId: { type: Schema.Types.ObjectId, ref: 'Client', default: null },
    /** The client account the booking was made from or created for. */
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    /** Counts changes, so calendar apps replace the older entry. */
    sequence: { type: Number, default: 0, required: true },
    reminderDueAt: { type: Date, default: null },
    reminderSentAt: { type: Date, default: null },
    /** The n8n reminders, 24 hours and 2 hours before. Each is claimed once. */
    reminder24SentAt: { type: Date, default: null },
    reminder2SentAt: { type: Date, default: null },
    confirmedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: String, enum: ['visitor', 'firm', null], default: null },
    /** Set when the visitor's details were saved on a hold that waits to be confirmed. */
    reservedAt: { type: Date, default: null },
    wantsAccount: { type: Boolean, default: false },
    /** What confirmed a reserved booking, such as a payment. */
    paymentRef: { type: Schema.Types.ObjectId, default: null },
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

/** Holds that ran out no longer block their time, whether or not the clean-up has run. */
export function expireStaleHolds(lawyerId: Types.ObjectId, units: number[], now: Date) {
  return ConsultationModel.updateMany(
    {
      lawyerId,
      units: mongoose.trusted({ $in: units }),
      status: 'held',
      holdExpiresAt: mongoose.trusted({ $lte: now }),
    },
    { status: 'expired' },
  );
}
