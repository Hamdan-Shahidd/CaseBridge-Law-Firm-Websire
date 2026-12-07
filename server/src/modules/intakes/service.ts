/** Intake records, the conflict check on them and the Lawyer's decision. */
import type {
  CreateIntake,
  DecideIntake,
  Intake as IntakeDto,
  IntakeSummary,
  ListIntakesQuery,
  Paginated,
  Role,
  UpdateIntake,
} from '@casebridge/shared';
import mongoose from 'mongoose';
import { isDuplicateKey } from '../../lib/duplicate.js';
import { AppError } from '../../middleware/errors.js';
import { audit } from '../audit/service.js';
import { ConsultationModel } from '../bookings/model.js';
import { CaseModel } from '../cases/model.js';
import { EnquiryModel } from '../enquiries/model.js';
import { UserModel } from '../users/model.js';
import type { Actor } from '../users/service.js';
import { runConflictCheck } from './conflicts.js';
import { toIntakeDto, toSummary, userNames } from './dto.js';
import { errors } from './errors.js';
import { IntakeModel } from './model.js';

export type IntakeActor = Actor & { id: string; role: Role };

/** A check or decision that no longer holds, as stored. */
export const UNCHECKED = {
  status: 'draft' as const,
  conflictCheckedAt: null,
  conflictHits: [],
  conflictDecision: null,
  decisionNote: '',
  decidedBy: null,
  decidedAt: null,
};

export function recordIntake(actor: Actor, action: string, id: unknown, fields?: string[]) {
  return audit({
    action,
    entity: 'intake',
    userId: actor.id,
    entityId: id as string,
    ip: actor.ip,
    meta: fields && { fields },
  });
}

/** The parts of an intake the conflict check reads, for noticing a change. */
const namesOf = (intake: {
  client: { name: string; aliases: string[] };
  opposingParties: { name: string; aliases: string[] }[];
}) =>
  JSON.stringify([intake.client, ...intake.opposingParties].map((p) => [p.name, [...p.aliases]]));

/** The consultation or enquiry must exist; a Lawyer may use only their own consultations. */
async function assertSource(source: CreateIntake['source'], actor: IntakeActor): Promise<void> {
  if (source.type === 'enquiry') {
    if (!(await EnquiryModel.exists({ _id: source.id }))) {
      throw new AppError(404, 'NOT_FOUND', 'Enquiry not found.');
    }
    return;
  }
  const consultation = await ConsultationModel.findOne(
    { _id: source.id, status: mongoose.trusted({ $in: ['confirmed', 'cancelled'] }) },
    { lawyerId: 1 },
  ).lean();
  if (!consultation) throw new AppError(404, 'NOT_FOUND', 'Consultation not found.');
  if (actor.role === 'lawyer' && consultation.lawyerId.toString() !== actor.id) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this.');
  }
}

/**
 * Once an intake has become a case, it holds that case's facts, so a Lawyer may read it only if
 * they are on the case. Before that, any Lawyer may work on it.
 */
async function caseScopeFor(actor: IntakeActor) {
  if (actor.role !== 'lawyer') return {};
  const theirs = await CaseModel.find({ lawyerIds: actor.id }, { _id: 1 }).lean();
  return {
    $or: [
      { caseId: null },
      { caseId: mongoose.trusted({ $in: theirs.map((record) => record._id) }) },
    ],
  };
}

export function createIntakeService() {
  /** The intake, if it can still be changed. */
  async function findOpenable(id: string) {
    const intake = await IntakeModel.findById(id).lean();
    if (!intake) throw errors.notFound();
    if (intake.caseId) throw errors.alreadyOpened();
    return intake;
  }

  /** Applies a change only while no case has been opened and the guard still holds. */
  async function change(id: string, changes: object, guard: object = {}) {
    const intake = await IntakeModel.findOneAndUpdate(
      { _id: id, caseId: null, ...guard },
      changes,
      { returnDocument: 'after', runValidators: true },
    ).lean();
    if (!intake) {
      await findOpenable(id);
      throw errors.checkChanged();
    }
    return intake;
  }

  return {
    /** Takes a consultation or enquiry in. Asked twice, it returns the same record. */
    async create(
      input: CreateIntake,
      actor: IntakeActor,
    ): Promise<{ intake: IntakeDto; created: boolean }> {
      await assertSource(input.source, actor);
      const bySource = { 'source.type': input.source.type, 'source.id': input.source.id };
      const existing = await IntakeModel.findOne(bySource).lean();
      if (existing) return { intake: await toIntakeDto(existing), created: false };

      try {
        const intake = await IntakeModel.create({ ...input, createdBy: actor.id });
        await recordIntake(actor, 'intake.create', intake._id);
        return { intake: await toIntakeDto(intake.toObject()), created: true };
      } catch (error) {
        const raced = isDuplicateKey(error) ? await IntakeModel.findOne(bySource).lean() : null;
        if (!raced) throw error;
        return { intake: await toIntakeDto(raced), created: false };
      }
    },

    async list(
      { page, limit, status }: ListIntakesQuery,
      actor: IntakeActor,
    ): Promise<Paginated<IntakeSummary>> {
      const filter = { ...(status && { status }), ...(await caseScopeFor(actor)) };
      const [intakes, total] = await Promise.all([
        IntakeModel.find(filter)
          .sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        IntakeModel.countDocuments(filter),
      ]);
      const names = await userNames(intakes.map((intake) => intake.createdBy));
      return { items: intakes.map((i) => toSummary(i, names)), page, limit, total };
    },

    async get(id: string, actor: IntakeActor): Promise<IntakeDto> {
      const intake = await IntakeModel.findById(id).lean();
      if (!intake) throw errors.notFound();
      if (intake.caseId && actor.role === 'lawyer') {
        const onCase = await CaseModel.exists({ _id: intake.caseId, lawyerIds: actor.id });
        if (!onCase) throw new AppError(403, 'FORBIDDEN', 'You do not have access to this.');
      }
      await recordIntake(actor, 'intake.view', intake._id);
      return toIntakeDto(intake);
    },

    /** Changing any name throws away the check and the decision made on it. */
    async update(id: string, changes: UpdateIntake, actor: Actor): Promise<IntakeDto> {
      const current = await findOpenable(id);
      const namesChanged = namesOf({ ...current, ...changes }) !== namesOf(current);
      // Refused if someone else saved in between, so names never change without losing the check.
      const intake = await change(
        id,
        { ...changes, ...(namesChanged && UNCHECKED) },
        { updatedAt: current.updatedAt },
      );
      await recordIntake(actor, 'intake.update', intake._id, Object.keys(changes));
      return toIntakeDto(intake);
    },

    /** Runs the check afresh. Any earlier decision no longer applies. */
    async check(id: string, actor: Actor): Promise<IntakeDto> {
      const current = await findOpenable(id);
      const hits = await runConflictCheck(current);
      const intake = await change(
        id,
        { ...UNCHECKED, status: 'checked', conflictCheckedAt: new Date(), conflictHits: hits },
        // The names must be the ones that were just searched.
        { updatedAt: current.updatedAt },
      );
      await recordIntake(actor, 'intake.conflict_check', intake._id);
      return toIntakeDto(intake);
    },

    async decide(id: string, input: DecideIntake, actor: IntakeActor): Promise<IntakeDto> {
      const current = await findOpenable(id);
      if (!current.conflictCheckedAt) throw errors.checkRequired();
      const cleared = input.decision === 'no_conflict';
      const intake = await change(
        id,
        {
          status: cleared ? 'cleared' : 'conflict',
          conflictDecision: input.decision,
          decisionNote: input.note,
          decidedBy: actor.id,
          decidedAt: new Date(),
        },
        { conflictCheckedAt: new Date(input.checkedAt) },
      );
      await recordIntake(actor, cleared ? 'intake.cleared' : 'intake.conflict_found', intake._id);
      return toIntakeDto(intake);
    },

    async lawyers(): Promise<{ id: string; name: string }[]> {
      const lawyers = await UserModel.find({ role: 'lawyer', isActive: true }, { name: 1 })
        .sort({ name: 1 })
        .lean();
      return lawyers.map((lawyer) => ({ id: lawyer._id.toString(), name: lawyer.name }));
    },
  };
}

export type IntakeService = ReturnType<typeof createIntakeService>;
