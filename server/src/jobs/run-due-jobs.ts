/**
 * Work that is due by the clock. Safe to run as often as wanted and from several places at once:
 * every item is claimed with an atomic update before anything is done for it.
 */
import mongoose from 'mongoose';
import type { Env } from '../config/env.js';
import { lawyerOfBooking } from '../modules/bookings/lawyer.js';
import { ConsultationModel } from '../modules/bookings/model.js';
import { createBookingNotices } from '../modules/bookings/notices.js';
import type { Notifier } from '../modules/notify/notifier.js';

/** The most reminders one run sends; the next run takes the rest. */
const BATCH_SIZE = 200;

export interface JobsResult {
  expiredHolds: number;
  reminders: number;
}

export async function runDueJobs(
  deps: { env: Env; notifier: Notifier },
  now = new Date(),
): Promise<JobsResult> {
  const expired = await ConsultationModel.updateMany(
    { status: 'held', holdExpiresAt: mongoose.trusted({ $lte: now }) },
    { status: 'expired' },
  );

  const notices = createBookingNotices(deps);
  let reminders = 0;
  while (reminders < BATCH_SIZE) {
    const booking = await ConsultationModel.findOneAndUpdate(
      {
        status: 'confirmed',
        reminderDueAt: mongoose.trusted({ $ne: null, $lte: now }),
        reminderSentAt: null,
        start: mongoose.trusted({ $gt: now }),
      },
      { reminderSentAt: now },
      { returnDocument: 'after' },
    ).lean();
    if (!booking) break;
    try {
      const { lawyer } = await lawyerOfBooking(booking.lawyerId);
      await notices.reminder(booking, lawyer);
    } catch (error) {
      // Nothing was queued, so give the claim back for the next run.
      await ConsultationModel.updateOne({ _id: booking._id }, { reminderSentAt: null });
      throw error;
    }
    reminders += 1;
  }

  return { expiredHolds: expired.modifiedCount, reminders };
}
