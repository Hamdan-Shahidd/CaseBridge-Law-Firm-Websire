import { CASE_STATUSES, CASE_TYPES } from '@casebridge/shared';
import { model, Schema, type ClientSession, type InferSchemaType } from 'mongoose';

const partySchema = new Schema(
  {
    name: { type: String, required: true },
    aliases: { type: [String], default: [] },
  },
  { _id: false },
);

/** Opened from a cleared intake (M4). Deactivated, never deleted. */
const caseSchema = new Schema(
  {
    caseNumber: { type: String, required: true, unique: true },
    title: { type: String, required: true },
    court: { type: String, default: null },
    /** The court's own number; caseNumber is the firm's. */
    courtCaseNumber: { type: String, default: null },
    isActive: { type: Boolean, default: true, required: true },
    judge: { type: String, default: null },
    type: { type: String, enum: CASE_TYPES, required: true },
    status: { type: String, enum: CASE_STATUSES, default: 'open', required: true },
    clientIds: [{ type: Schema.Types.ObjectId, ref: 'Client' }],
    lawyerIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    opposingParties: { type: [partySchema], default: [] },
    intakeId: { type: Schema.Types.ObjectId, ref: 'Intake' },
    openedAt: { type: Date, required: true },
    closedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// One case for each intake, whatever happens in the code.
caseSchema.index(
  { intakeId: 1 },
  { unique: true, partialFilterExpression: { intakeId: { $type: 'objectId' } } },
);
caseSchema.index({ lawyerIds: 1, status: 1 });
caseSchema.index({ clientIds: 1 });
caseSchema.index({ status: 1, court: 1, openedAt: -1 });

export type Case = InferSchemaType<typeof caseSchema>;

export const CaseModel = model('Case', caseSchema);

const counterSchema = new Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0, required: true },
});

export const CounterModel = model('Counter', counterSchema);

/** The next case number of a year, such as "2026-0001". Call inside a transaction. */
export async function nextCaseNumber(year: string, session: ClientSession): Promise<string> {
  const counter = await CounterModel.findOneAndUpdate(
    { _id: `case-${year}` },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after', session },
  ).lean();
  return `${year}-${String(counter.seq).padStart(4, '0')}`;
}
