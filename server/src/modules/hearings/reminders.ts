/** The day-before reminder, sent by the due jobs. */
import mongoose from 'mongoose';
import type { Logger } from 'pino';
import type { Env } from '../../config/env.js';
import { HOUR_MS } from '../../lib/time.js';
import { CaseModel } from '../cases/model.js';
import type { Notifier } from '../notify/notifier.js';
import { HearingModel } from './model.js';
import { createHearingNotices } from './notices.js';

/** A reminder this close to the hearing would be no use. */
const LATEST_BEFORE_MS = 2 * HOUR_MS;
/** The most one run takes; the next run takes the rest. */
const BATCH_SIZE = 200;

/**
 * Claims each due hearing and queues its emails in one transaction, so however many runs overlap
 * or fail, a reminder is queued exactly once. Returns how many hearings were reminded.
 */
export async function sendHearingReminders(
  deps: { env: Env; notifier: Notifier; logger: Logger },
  now: Date,
): Promise<number> {
  const notices = createHearingNotices(deps);
  let reminded = 0;
  for (let taken = 0; taken < BATCH_SIZE; taken++) {
    const result = await mongoose.connection.transaction(async (session) => {
      const hearing = await HearingModel.findOneAndUpdate(
        {
          status: 'scheduled',
          reminderDueAt: mongoose.trusted({ $ne: null, $lte: now }),
          reminderSentAt: null,
          startsAt: mongoose.trusted({ $gt: new Date(now.getTime() + LATEST_BEFORE_MS) }),
        },
        { reminderSentAt: now },
        { returnDocument: 'after', session },
      ).lean();
      if (!hearing) return null;
      const record = await CaseModel.findById(hearing.caseId).session(session).lean();
      // A deactivated case is hidden from its people, so they are not written to about it.
      if (!record || record.isActive === false) return { ids: [] };
      return { ids: await notices.queueReminder(record, hearing, session) };
    });
    if (!result) break;
    if (result.ids.length > 0) reminded += 1;
    deps.notifier.flush(result.ids);
  }
  return reminded;
}
