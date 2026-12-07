import { FEE_KINDS, INVOICE_STATUSES } from '@casebridge/shared';
import { model, Schema, type InferSchemaType } from 'mongoose';

/** Work done on a case. Removed entries are deactivated, never deleted. */
const timeEntrySchema = new Schema(
  {
    caseId: { type: Schema.Types.ObjectId, ref: 'Case', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    /** The calendar date in Pakistan. */
    date: { type: String, required: true },
    minutes: { type: Number, required: true },
    description: { type: String, required: true },
    billable: { type: Boolean, default: true, required: true },
    /** Set while the time is on an invoice, which freezes it. */
    invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', default: null },
    isActive: { type: Boolean, default: true, required: true },
  },
  { timestamps: true },
);

timeEntrySchema.index({ caseId: 1, isActive: 1, date: -1 });
timeEntrySchema.index({ invoiceId: 1 });
timeEntrySchema.index({ userId: 1, date: -1 });

export type TimeEntry = InferSchemaType<typeof timeEntrySchema>;
export const TimeEntryModel = model('TimeEntry', timeEntrySchema, 'timeEntries');

/** What the firm charges on a case. A new agreement replaces the old one, which is kept. */
const feeAgreementSchema = new Schema(
  {
    caseId: { type: Schema.Types.ObjectId, ref: 'Case', required: true },
    kind: { type: String, enum: FEE_KINDS, required: true },
    /** Paisa: the hourly rate, or the whole fixed fee. */
    amount: { type: Number, required: true },
    terms: { type: String, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    isActive: { type: Boolean, default: true, required: true },
  },
  { timestamps: true },
);

// One agreement in force per case, whatever happens in the code.
feeAgreementSchema.index(
  { caseId: 1 },
  { unique: true, partialFilterExpression: { isActive: true }, name: 'one_active_agreement' },
);

export type FeeAgreement = InferSchemaType<typeof feeAgreementSchema>;
export const FeeAgreementModel = model('FeeAgreement', feeAgreementSchema, 'feeAgreements');

const lineSchema = new Schema(
  {
    description: { type: String, required: true },
    amount: { type: Number, required: true },
    minutes: { type: Number, default: null },
    timeEntryId: { type: Schema.Types.ObjectId, ref: 'TimeEntry', default: null },
  },
  { _id: false },
);

/** An invoice to one of a case's clients. Never deleted: a mistake is voided. */
const invoiceSchema = new Schema(
  {
    /** Such as INV-2026-0001. Given on issue, so voided drafts leave no gap. */
    number: { type: String },
    caseId: { type: Schema.Types.ObjectId, ref: 'Case', required: true },
    clientId: { type: Schema.Types.ObjectId, ref: 'Client', required: true },
    status: { type: String, enum: INVOICE_STATUSES, default: 'draft', required: true },
    lines: { type: [lineSchema], required: true },
    /** Paisa. Stored, so that an invoice never changes after it is made. */
    total: { type: Number, required: true },
    dueDate: { type: String, required: true },
    notes: { type: String, default: '' },
    issuedAt: { type: Date, default: null },
    paidAt: { type: Date, default: null },
    /** The payment that paid it, so a second one is returned rather than counted. */
    paymentRef: { type: Schema.Types.ObjectId, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

invoiceSchema.index(
  { number: 1 },
  { unique: true, partialFilterExpression: { number: { $type: 'string' } } },
);
invoiceSchema.index({ caseId: 1, createdAt: -1 });
invoiceSchema.index({ clientId: 1, status: 1 });
invoiceSchema.index({ status: 1, createdAt: -1 });

export type Invoice = InferSchemaType<typeof invoiceSchema>;
export const InvoiceModel = model('Invoice', invoiceSchema);
