/** Time entries and the fee agreement of a case. Both follow the case's access rules. */
import {
  BILLING_ERRORS,
  VALIDATION,
  type CreateFeeAgreement,
  type CreateTimeEntry,
  type FeeAgreement as FeeAgreementDto,
  type ListTimeQuery,
  type Paginated,
  type TimeEntry as TimeEntryDto,
  type UpdateTimeEntry,
} from '@casebridge/shared';
import mongoose, { type Types } from 'mongoose';
import { karachiDate } from '../../lib/time.js';
import { AppError } from '../../middleware/errors.js';
import { audit } from '../audit/service.js';
import { forbidden, loadCase, type CaseActor } from '../cases/access.js';
import { UserModel } from '../users/model.js';
import {
  FeeAgreementModel,
  InvoiceModel,
  TimeEntryModel,
  type FeeAgreement,
  type TimeEntry,
} from './model.js';

type StoredEntry = TimeEntry & { _id: Types.ObjectId };
type StoredAgreement = FeeAgreement & { _id: Types.ObjectId; createdAt: Date };

const notFound = () => new AppError(404, 'NOT_FOUND', 'Time entry not found.');
const billed = () =>
  new AppError(409, BILLING_ERRORS.timeBilled, 'This time is on an invoice. Void it first.');

export async function userNames(ids: Types.ObjectId[]): Promise<Map<string, string>> {
  const users = await UserModel.find({ _id: mongoose.trusted({ $in: ids }) }, { name: 1 }).lean();
  return new Map(users.map((user) => [user._id.toString(), user.name]));
}

/** Lawyers change only their own time; the office staff may correct anyone's. */
const mayChange = (entry: StoredEntry, actor: CaseActor) =>
  actor.role !== 'lawyer' || entry.userId.toString() === actor.id;

async function toDtos(entries: StoredEntry[], actor: CaseActor): Promise<TimeEntryDto[]> {
  const [people, invoices] = await Promise.all([
    userNames(entries.map((entry) => entry.userId)),
    InvoiceModel.find(
      { _id: mongoose.trusted({ $in: entries.flatMap((entry) => entry.invoiceId ?? []) }) },
      { number: 1 },
    ).lean(),
  ]);
  const numbers = new Map(invoices.map((item) => [item._id.toString(), item.number ?? 'draft']));
  return entries.map((entry) => ({
    id: entry._id.toString(),
    caseId: entry.caseId.toString(),
    userName: people.get(entry.userId.toString()) ?? '',
    date: entry.date,
    minutes: entry.minutes,
    description: entry.description,
    billable: entry.billable,
    invoice: entry.invoiceId ? (numbers.get(entry.invoiceId.toString()) ?? 'draft') : null,
    canChange: !entry.invoiceId && mayChange(entry, actor),
  }));
}

async function dtoOf(entry: StoredEntry, actor: CaseActor): Promise<TimeEntryDto> {
  const [dto] = await toDtos([entry], actor);
  if (!dto) throw notFound();
  return dto;
}

function checkDate(date: string | undefined) {
  if (date && date > karachiDate(new Date())) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Time cannot be logged for a future date.', [
      { path: 'body.date', message: VALIDATION.date },
    ]);
  }
}

function record(actor: CaseActor, action: string, entity: string, id: unknown, fields?: string[]) {
  return audit({
    action,
    entity,
    userId: actor.id,
    entityId: id as string,
    ip: actor.ip,
    meta: fields && { fields },
  });
}

export function createTimeService() {
  /** The entry, if it is on a case this person may change and is theirs to change. */
  async function changeable(id: string, actor: CaseActor): Promise<StoredEntry> {
    const entry = await TimeEntryModel.findOne({ _id: id, isActive: true }).lean();
    if (!entry) throw notFound();
    await loadCase(entry.caseId, actor, { write: true });
    if (!mayChange(entry, actor)) throw forbidden();
    if (entry.invoiceId) throw billed();
    return entry;
  }

  return {
    async list(
      caseId: string,
      query: ListTimeQuery,
      actor: CaseActor,
    ): Promise<Paginated<TimeEntryDto>> {
      const owner = await loadCase(caseId, actor);
      const filter = {
        caseId: owner._id,
        isActive: true,
        ...(query.unbilled && { billable: true, invoiceId: null }),
      };
      const [items, total] = await Promise.all([
        TimeEntryModel.find(filter)
          .sort({ date: -1, _id: -1 })
          .skip((query.page - 1) * query.limit)
          .limit(query.limit)
          .lean(),
        TimeEntryModel.countDocuments(filter),
      ]);
      await record(actor, 'time.list', 'case', owner._id);
      return {
        items: await toDtos(items, actor),
        page: query.page,
        limit: query.limit,
        total,
      };
    },

    async add(caseId: string, input: CreateTimeEntry, actor: CaseActor): Promise<TimeEntryDto> {
      const owner = await loadCase(caseId, actor, { write: true });
      checkDate(input.date);
      const entry = await TimeEntryModel.create({ ...input, caseId: owner._id, userId: actor.id });
      await record(actor, 'time.create', 'timeEntry', entry._id);
      return dtoOf(entry.toObject(), actor);
    },

    async update(id: string, input: UpdateTimeEntry, actor: CaseActor): Promise<TimeEntryDto> {
      await changeable(id, actor);
      checkDate(input.date);
      // Only while still unbilled: an invoice may have taken it since the check.
      const entry = await TimeEntryModel.findOneAndUpdate({ _id: id, invoiceId: null }, input, {
        returnDocument: 'after',
      }).lean();
      if (!entry) throw billed();
      await record(actor, 'time.update', 'timeEntry', entry._id, Object.keys(input));
      return dtoOf(entry, actor);
    },

    async remove(id: string, actor: CaseActor): Promise<void> {
      await changeable(id, actor);
      const result = await TimeEntryModel.updateOne(
        { _id: id, invoiceId: null },
        { isActive: false },
      );
      if (result.matchedCount === 0) throw billed();
      await record(actor, 'time.deactivate', 'timeEntry', id);
    },
  };
}

async function agreementDto(agreement: StoredAgreement): Promise<FeeAgreementDto> {
  const people = await userNames([agreement.createdBy]);
  return {
    id: agreement._id.toString(),
    kind: agreement.kind,
    amount: agreement.amount,
    terms: agreement.terms,
    createdAt: agreement.createdAt.toISOString(),
    createdByName: people.get(agreement.createdBy.toString()) ?? null,
  };
}

export function createAgreementService() {
  return {
    async current(caseId: string, actor: CaseActor): Promise<FeeAgreementDto | null> {
      const owner = await loadCase(caseId, actor);
      const found = await FeeAgreementModel.findOne({ caseId: owner._id, isActive: true }).lean();
      await record(actor, 'agreement.view', 'case', owner._id);
      return found ? agreementDto(found) : null;
    },

    /** The new agreement replaces the one in force, which is kept for the record. */
    async set(
      caseId: string,
      input: CreateFeeAgreement,
      actor: CaseActor,
    ): Promise<FeeAgreementDto> {
      const owner = await loadCase(caseId, actor, { write: true });
      const created = await mongoose.connection.transaction(async (session) => {
        await FeeAgreementModel.updateMany(
          { caseId: owner._id, isActive: true },
          { isActive: false },
          { session },
        );
        const agreement = new FeeAgreementModel({
          ...input,
          caseId: owner._id,
          createdBy: actor.id,
        });
        await agreement.save({ session });
        return agreement.toObject();
      });
      await record(actor, 'agreement.create', 'feeAgreement', created._id);
      return agreementDto(created);
    },
  };
}
