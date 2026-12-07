/**
 * Hearings. Every change goes in one transaction with its timeline entry and the client's email,
 * so none of the three can happen without the others; the email is sent right after the commit.
 */
import {
  HEARING_ERRORS,
  type CancelHearing,
  type CreateHearing,
  type Hearing as HearingDto,
  type HearingOutcome,
  type RescheduleHearing,
  type UpdateHearing,
} from '@casebridge/shared';
import mongoose, { type ClientSession, type Types } from 'mongoose';
import type { Logger } from 'pino';
import type { Env } from '../../config/env.js';
import { karachiDate } from '../../lib/time.js';
import { AppError } from '../../middleware/errors.js';
import { loadCase, type CaseActor } from '../cases/access.js';
import type { Notifier } from '../notify/notifier.js';
import * as changes from './changes.js';
import { toDto } from './dto.js';
import { HearingModel, type StoredHearing } from './model.js';
import { createHearingNotices, type NoticeCase } from './notices.js';
import { courtFields, timing } from './when.js';

const { addToTimeline, apply, assertNotPast, assertScheduled, assertSeen, refuse } = changes;
const record = changes.recordHearing;

interface Changed {
  hearing: StoredHearing;
  /** Emails queued by the change. */
  ids: Types.ObjectId[];
}

export function createHearingService(deps: { env: Env; notifier: Notifier; logger: Logger }) {
  const { notifier } = deps;
  const notices = createHearingNotices(deps);

  /** The hearing and its case, if this person may change them. */
  async function load(id: string, actor: CaseActor) {
    const hearing = await HearingModel.findById(id).lean();
    if (!hearing) throw new AppError(404, 'NOT_FOUND', 'Hearing not found.');
    const owner = await loadCase(hearing.caseId, actor, { write: true });
    return { hearing, owner };
  }

  /** Runs a change, then sends the emails it queued. */
  async function commit(change: (session: ClientSession) => Promise<Changed>) {
    // The result of the attempt that committed: a retried transaction queues afresh.
    const { hearing, ids } = await mongoose.connection.transaction(change);
    notifier.flush(ids);
    return hearing;
  }

  return {
    async create(caseId: string, input: CreateHearing, actor: CaseActor): Promise<HearingDto> {
      const owner: NoticeCase = await loadCase(caseId, actor, { write: true });
      if (owner.status === 'closed') {
        throw refuse(HEARING_ERRORS.caseClosed, 'Reopen the case before adding a hearing.');
      }
      assertNotPast(input.date);
      const saved = await commit(async (session) => {
        const document = new HearingModel({
          ...timing(input.date, input.time, new Date()),
          ...courtFields(input.court ?? owner.court ?? null),
          caseId: owner._id,
          purpose: input.purpose,
          createdBy: actor.id,
        });
        await document.save({ session });
        const hearing = document.toObject() as StoredHearing;
        const ids = await notices.queueChange('scheduled', owner, hearing, session);
        await addToTimeline(session, hearing, 'hearing_scheduled', actor);
        return { hearing, ids };
      });
      await record(actor, 'hearing.create', saved);
      return toDto(saved);
    },

    async reschedule(id: string, input: RescheduleHearing, actor: CaseActor): Promise<HearingDto> {
      const { hearing, owner } = await load(id, actor);
      assertScheduled(hearing);
      assertSeen(hearing, input.sequence);
      const previous = { date: hearing.date, time: hearing.time ?? null };
      if (input.date === previous.date && input.time === previous.time) {
        throw refuse(HEARING_ERRORS.sameTime, 'Choose a different date or time.');
      }
      assertNotPast(input.date);
      const saved = await commit(async (session) => {
        const now = new Date();
        const moved = await apply(session, hearing, {
          ...timing(input.date, input.time, now),
          sequence: hearing.sequence + 1,
          $push: {
            history: {
              oldDate: previous.date,
              oldTime: previous.time,
              newDate: input.date,
              newTime: input.time,
              reason: input.reason,
              changedBy: actor.id,
              changedAt: now,
            },
          },
        });
        const ids = await notices.queueChange('changed', owner, moved, session, previous);
        await addToTimeline(session, moved, 'hearing_rescheduled', actor, { previous });
        return { hearing: moved, ids };
      });
      await record(actor, 'hearing.reschedule', saved);
      return toDto(saved);
    },

    /** Court and purpose. The date is unchanged, so no email goes; the timeline shows it. */
    async update(id: string, input: UpdateHearing, actor: CaseActor): Promise<HearingDto> {
      const { hearing } = await load(id, actor);
      assertScheduled(hearing);
      const saved = await commit(async (session) => {
        const updated = await apply(session, hearing, {
          ...(input.court !== undefined && courtFields(input.court)),
          ...(input.purpose !== undefined && { purpose: input.purpose }),
        });
        await addToTimeline(session, updated, 'hearing_updated', actor);
        return { hearing: updated, ids: [] };
      });
      await record(actor, 'hearing.update', saved, { fields: Object.keys(input) });
      return toDto(saved);
    },

    async cancel(id: string, input: CancelHearing, actor: CaseActor): Promise<HearingDto> {
      const { hearing, owner } = await load(id, actor);
      assertScheduled(hearing);
      assertSeen(hearing, input.sequence);
      const saved = await commit(async (session) => {
        const cancelled = await apply(session, hearing, {
          status: 'cancelled',
          cancelReason: input.reason,
          sequence: hearing.sequence + 1,
          reminderDueAt: null,
        });
        const ids = await notices.queueChange('cancelled', owner, cancelled, session);
        await addToTimeline(session, cancelled, 'hearing_cancelled', actor);
        return { hearing: cancelled, ids };
      });
      await record(actor, 'hearing.cancel', saved);
      return toDto(saved);
    },

    async recordOutcome(id: string, input: HearingOutcome, actor: CaseActor): Promise<HearingDto> {
      const { hearing } = await load(id, actor);
      assertScheduled(hearing);
      assertSeen(hearing, input.sequence);
      if (hearing.date > karachiDate(new Date())) {
        throw refuse(HEARING_ERRORS.notYet, 'The day of this hearing has not come yet.');
      }
      const saved = await commit(async (session) => {
        const held = await apply(session, hearing, {
          status: 'held',
          outcome: input.outcome,
          reminderDueAt: null,
        });
        await addToTimeline(session, held, 'hearing_held', actor, { title: input.outcome });
        return { hearing: held, ids: [] };
      });
      await record(actor, 'hearing.outcome', saved);
      return toDto(saved);
    },
  };
}

export type HearingService = ReturnType<typeof createHearingService>;
