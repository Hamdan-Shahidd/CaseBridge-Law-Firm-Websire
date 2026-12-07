/** The case timeline. The system writes some entries as things happen; the firm adds the rest. */
import {
  CASE_ERRORS,
  MANUAL_EVENT_TYPES,
  type CaseEvent as CaseEventDto,
  type CreateCaseEvent,
  type Paginated,
} from '@casebridge/shared';
import type { ClientSession, Types } from 'mongoose';
import { toUtc } from '../../lib/time.js';
import { AppError } from '../../middleware/errors.js';
import { loadCase, type CaseActor } from './access.js';
import { toEventDto, userNames } from './dto.js';
import { CaseEventModel, type CaseEvent } from './events.model.js';
import { recordCase } from './record.js';

export interface SystemEvent {
  caseId: Types.ObjectId;
  type: CaseEvent['type'];
  title?: string;
  date: Date;
  visibleToClient: boolean;
  createdBy?: string | undefined;
  documentGroupId?: Types.ObjectId;
  hearing?: NonNullable<CaseEvent['hearing']>;
}

/**
 * Writes a system event inside the transaction of the change that caused it. That change has its
 * own audit entry, so none is written here.
 */
export async function recordEvent(session: ClientSession, event: SystemEvent): Promise<void> {
  await CaseEventModel.create([event], { session });
}

export function createTimelineService() {
  return {
    async list(
      caseId: string,
      { page, limit }: { page: number; limit: number },
      actor: CaseActor,
    ): Promise<Paginated<CaseEventDto>> {
      const record = await loadCase(caseId, actor);
      await recordCase(actor, 'case.timeline.view', record._id);
      const filter = { caseId: record._id, isActive: true };
      const [events, total] = await Promise.all([
        CaseEventModel.find(filter)
          .sort({ date: -1, createdAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        CaseEventModel.countDocuments(filter),
      ]);
      const names = await userNames(events.map((event) => event.createdBy));
      return { items: events.map((e) => toEventDto(e, names)), page, limit, total };
    },

    async add(caseId: string, input: CreateCaseEvent, actor: CaseActor): Promise<CaseEventDto> {
      const record = await loadCase(caseId, actor, { write: true });
      const event = await CaseEventModel.create({
        ...input,
        caseId: record._id,
        // The date as it is in Pakistan.
        date: toUtc(input.date, '00:00'),
        createdBy: actor.id,
      });
      await recordCase(actor, 'case.event.create', record._id, { eventId: event.id });
      return toEventDto(event.toObject(), await userNames([actor.id]));
    },

    /** Takes a manual entry off the timeline. Nothing is deleted. */
    async hide(eventId: string, actor: CaseActor): Promise<void> {
      const event = await CaseEventModel.findById(eventId).lean();
      if (!event) throw new AppError(404, 'NOT_FOUND', 'Timeline entry not found.');
      await loadCase(event.caseId, actor, { write: true });
      if (!(MANUAL_EVENT_TYPES as readonly string[]).includes(event.type)) {
        throw new AppError(409, CASE_ERRORS.systemEvent, 'This entry cannot be hidden.');
      }
      await CaseEventModel.updateOne({ _id: event._id }, { isActive: false });
      await recordCase(actor, 'case.event.hide', event.caseId, { eventId });
    },
  };
}

export type TimelineService = ReturnType<typeof createTimelineService>;
