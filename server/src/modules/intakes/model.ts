import {
  CASE_TYPES,
  CLIENT_KINDS,
  CONFLICT_DECISIONS,
  INTAKE_SOURCE_TYPES,
  INTAKE_STATUSES,
  type ConflictHit,
} from '@casebridge/shared';
import { model, Schema, type InferSchemaType } from 'mongoose';

/** A hit as stored: `key` identifies the pair, to notice ones that appear later. */
export type StoredHit = ConflictHit & { key: string };

const partySchema = new Schema(
  {
    name: { type: String, required: true },
    aliases: { type: [String], default: [] },
  },
  { _id: false },
);

const intakeClientSchema = new Schema(
  {
    kind: { type: String, enum: CLIENT_KINDS, default: 'person', required: true },
    name: { type: String, required: true },
    aliases: { type: [String], default: [] },
    email: { type: String, default: null },
    phone: { type: String, default: null },
  },
  { _id: false },
);

/** Declared on its own because it has a field called "type". */
const sourceSchema = new Schema(
  {
    type: { type: String, enum: INTAKE_SOURCE_TYPES, required: true },
    id: { type: Schema.Types.ObjectId, required: true },
  },
  { _id: false },
);

const intakeSchema = new Schema(
  {
    source: { type: sourceSchema, required: true },
    client: { type: intakeClientSchema, required: true },
    opposingParties: { type: [partySchema], default: [] },
    caseType: { type: String, enum: CASE_TYPES, required: true },
    facts: { type: String, default: '' },
    status: { type: String, enum: INTAKE_STATUSES, default: 'draft', required: true },
    conflictCheckedAt: { type: Date, default: null },
    /** What the check found when it ran, kept as the record of what the Lawyer saw. */
    conflictHits: { type: [Schema.Types.Mixed], default: [] },
    conflictDecision: { type: String, enum: [...CONFLICT_DECISIONS, null], default: null },
    decisionNote: { type: String, default: '' },
    decidedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    decidedAt: { type: Date, default: null },
    caseId: { type: Schema.Types.ObjectId, ref: 'Case', default: null },
    clientId: { type: Schema.Types.ObjectId, ref: 'Client', default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

// A consultation or enquiry is taken in once.
intakeSchema.index({ 'source.type': 1, 'source.id': 1 }, { unique: true });
intakeSchema.index({ status: 1, createdAt: -1 });
intakeSchema.index({ createdAt: -1 });
intakeSchema.index({ caseId: 1 });

export type Intake = InferSchemaType<typeof intakeSchema>;

export const IntakeModel = model('Intake', intakeSchema);
