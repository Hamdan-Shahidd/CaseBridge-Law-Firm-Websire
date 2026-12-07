/**
 * Who may reach which case. Everything that hangs off a case (timeline, notes, documents,
 * hearings) gets it through here, so no query can skip the rules:
 * Admins and Staff reach every case; Lawyers those they are assigned to; Clients their own.
 */
import { CASE_ERRORS, type Role } from '@casebridge/shared';
import mongoose, { type QueryFilter, type Types } from 'mongoose';
import { AppError } from '../../middleware/errors.js';
import { ClientModel } from '../clients/model.js';
import type { Actor } from '../users/service.js';
import { CaseModel, type Case } from './model.js';

export type CaseActor = Actor & { id: string; role: Role };

export type StoredCase = Case & { _id: Types.ObjectId };

export const caseNotFound = () => new AppError(404, 'NOT_FOUND', 'Case not found.');
export const forbidden = () => new AppError(403, 'FORBIDDEN', 'You do not have access to this.');

/** The client records belonging to a signed-in client. */
export async function clientIdsOf(userId: string): Promise<Types.ObjectId[]> {
  const clients = await ClientModel.find(
    { userId, isActive: mongoose.trusted({ $ne: false }) },
    { _id: 1 },
  ).lean();
  return clients.map((client) => client._id);
}

/**
 * The filter for the cases a person may list. Deactivated cases appear only for an Admin who asks
 * for them, in place of the active ones.
 */
export async function caseScope(
  actor: CaseActor,
  options: { deactivated?: boolean | undefined } = {},
): Promise<QueryFilter<Case>> {
  if (options.deactivated && actor.role !== 'admin') return { _id: null };
  const active = {
    isActive: options.deactivated ? false : mongoose.trusted({ $ne: false }),
  };
  if (actor.role === 'lawyer') return { ...active, lawyerIds: actor.id };
  if (actor.role === 'client') {
    return { ...active, clientIds: mongoose.trusted({ $in: await clientIdsOf(actor.id) }) };
  }
  return active;
}

async function isOnCase(record: StoredCase, actor: CaseActor): Promise<boolean> {
  if (actor.role === 'admin' || actor.role === 'staff') return true;
  if (actor.role === 'lawyer') return record.lawyerIds.some((id) => id.toString() === actor.id);
  const mine = await clientIdsOf(actor.id);
  return record.clientIds.some((id) => mine.some((own) => own.equals(id)));
}

/**
 * The case, if this person may reach it: 404 if there is none, 403 if it is not theirs. A
 * deactivated case is 404 to all but Admins, and no one may change it.
 */
export async function loadCase(
  id: unknown,
  actor: CaseActor,
  options: { write?: boolean } = {},
): Promise<StoredCase> {
  const record = await CaseModel.findById(id).lean();
  if (!record) throw caseNotFound();
  if (!(await isOnCase(record, actor))) throw forbidden();
  if (record.isActive === false) {
    if (actor.role !== 'admin') throw caseNotFound();
    if (options.write) {
      throw new AppError(409, CASE_ERRORS.deactivated, 'This case is deactivated.');
    }
  }
  return record;
}
