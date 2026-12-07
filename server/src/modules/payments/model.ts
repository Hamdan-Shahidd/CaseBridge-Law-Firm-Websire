import {
  BOOKING_CHARGES,
  OFFLINE_METHODS,
  PAYMENT_KINDS,
  PAYMENT_PROVIDERS,
  PAYMENT_STATUSES,
} from '@casebridge/shared';
import { model, Schema, type InferSchemaType } from 'mongoose';

/** Every attempt to take money, and every refund of it. Never deleted. */
const paymentSchema = new Schema(
  {
    kind: { type: String, enum: PAYMENT_KINDS, required: true },
    provider: { type: String, enum: PAYMENT_PROVIDERS, required: true },
    status: { type: String, enum: PAYMENT_STATUSES, default: 'pending', required: true },
    /** Paisa. */
    amount: { type: Number, required: true },
    consultationId: { type: Schema.Types.ObjectId, ref: 'Consultation', default: null },
    invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', default: null },
    payer: {
      name: { type: String, required: true },
      email: { type: String, required: true },
      userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    },
    /** Safepay's name for this payment. */
    tracker: { type: String },
    /** Hash of the secret the paying browser holds. */
    keyHash: { type: String },
    /** An unfinished payment is given up after this. */
    expiresAt: { type: Date, default: null },
    paidAt: { type: Date, default: null },
    refundedAt: { type: Date, default: null },
    /** How the office received money itself. */
    method: { type: String, enum: [...OFFLINE_METHODS, null], default: null },
    /** For the office: a typed note, or why a refund needs doing by hand. Never payer data. */
    note: { type: String, default: '' },
    /** Who asked for the refund; null when the system did. */
    refundedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    /** Ids of Safepay's notices already acted on. */
    events: { type: [String], default: [] },
  },
  { timestamps: true },
);

paymentSchema.index(
  { tracker: 1 },
  { unique: true, partialFilterExpression: { tracker: { $type: 'string' } } },
);
paymentSchema.index({ consultationId: 1, status: 1 });
paymentSchema.index({ invoiceId: 1, status: 1 });
paymentSchema.index({ status: 1, expiresAt: 1 });
paymentSchema.index({ createdAt: -1 });
paymentSchema.index({ paidAt: 1 });
paymentSchema.index({ refundedAt: 1 });

export type Payment = InferSchemaType<typeof paymentSchema>;
export const PaymentModel = model('Payment', paymentSchema);

/** The Admin's choices about online payment: one record, under the id "payments". */
const paymentSettingsSchema = new Schema(
  {
    _id: { type: String, required: true },
    bookingCharge: { type: String, enum: BOOKING_CHARGES, default: 'none', required: true },
    consultationFee: { type: Number, default: 0, required: true },
    deposit: { type: Number, default: 0, required: true },
    demoMode: { type: Boolean, default: false, required: true },
  },
  { timestamps: true },
);

export const PaymentSettingsModel = model(
  'PaymentSettings',
  paymentSettingsSchema,
  'paymentSettings',
);
