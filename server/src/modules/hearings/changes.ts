/** The rules every hearing change follows, and what each change leaves behind. */
import { HEARING_ERRORS } from '@casebridge/shared';
import type { ClientSession } from 'mongoose';
import { karachiDate } from '../../lib/time.js';
import { AppError } from '../../middleware/errors.js';
import { audit } from '../audit/service.js';
import type { CaseActor } from '../cases/access.js';
import type { CaseEvent } from '../cases/events.model.js';
import { recordEvent } from '../cases/timeline.service.js';
import { HearingModel, type StoredHearing } from './model.js';

export interface Moment {
  date: string;
  time: string | null;
}

export const refuse = (code: string, message: string) => new AppError(409, code, message);

const changedMeanwhile = () =>
  refuse(HEARING_ERRORS.changed, 'This hearing was changed meanwhile. Look at it again.');

export function assertNotPast(date: string): void {
  if (date < karachiDate(new Date())) {
    throw refuse(HEARING_ERRORS.datePast, 'Choose today or a later date.');
  }
}

export function assertScheduled(hearing: StoredHearing): void {
  if (hearing.status !== 'scheduled') {
    throw refuse(HEARING_ERRORS.notScheduled, 'This hearing has been held or cancelled.');
  }
}

/** The person changing a hearing must have been looking at it as it is now. */
export function assertSeen(hearing: StoredHearing, sequence: number): void {
  if (hearing.sequence !== sequence) throw changedMeanwhile();
}

/** Changes a scheduled hearing, but only if it is still as it was read. */
export async function apply(session: ClientSession, from: StoredHearing, changes: object) {
  const saved = await HearingModel.findOneAndUpdate(
    { _id: from._id, status: 'scheduled', sequence: from.sequence },
    changes,
    { returnDocument: 'after', runValidators: true, session },
  ).lean();
  if (!saved) throw changedMeanwhile();
  return saved;
}

/** The timeline entry for a change, which the client sees. It never holds a reason. */
export function addToTimeline(
  session: ClientSession,
  hearing: StoredHearing,
  type: CaseEvent['type'],
  actor: CaseActor,
  extra: { title?: string; previous?: Moment } = {},
) {
  return recordEvent(session, {
    caseId: hearing.caseId,
    type,
    title: extra.title ?? '',
    date: new Date(),
    visibleToClient: true,
    createdBy: actor.id,
    hearing: {
      hearingId: hearing._id,
      date: hearing.date,
      time: hearing.time ?? null,
      court: hearing.court ?? null,
      previousDate: extra.previous?.date ?? null,
      previousTime: extra.previous?.time ?? null,
    },
  });
}

export function recordHearing(
  actor: CaseActor,
  action: string,
  hearing: StoredHearing,
  meta: Record<string, unknown> = {},
) {
  return audit({
    action,
    entity: 'hearing',
    userId: actor.id,
    entityId: hearing._id.toString(),
    ip: actor.ip,
    meta: { caseId: hearing.caseId.toString(), ...meta },
  });
}
