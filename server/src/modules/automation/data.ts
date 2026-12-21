/** What n8n is given for each kind of event. Plain values only: n8n writes the emails. */
import type { EnquiryType } from '@casebridge/shared';
import mongoose from 'mongoose';
import type { Env } from '../../config/env.js';
import { DAY_MS, HOUR_MS, formatSlotLabel, formatWhen, karachiDate } from '../../lib/time.js';
import { lawyerOfBooking } from '../bookings/lawyer.js';
import { ConsultationModel } from '../bookings/model.js';
import { userNames } from '../cases/dto.js';
import { EnquiryModel } from '../enquiries/model.js';
import { readSettings } from '../settings/model.js';

export const TIMEZONE = 'Asia/Karachi';

const CATEGORY: Record<EnquiryType, string> = {
  family: 'Family law',
  property: 'Property',
  corporate: 'Corporate',
  criminal: 'Criminal',
  other: 'Other',
};

const MODE = { in_person: 'In person', online: 'Online' } as const;

const reference = (prefix: string, id: { toString(): string }) =>
  `${prefix}-${id.toString().slice(-6).toUpperCase()}`;

async function firm(env: Env) {
  const settings = await readSettings();
  return {
    firmName: settings.name,
    firmPhone: settings.phone,
    notifyEmail: env.AUTOMATION_NOTIFY_EMAIL ?? settings.email,
    adminUrl: `${env.APP_URL}/app`,
  };
}

export async function enquiryData(env: Env, id: string) {
  const enquiry = await EnquiryModel.findById(id).lean();
  if (!enquiry) return null;
  return {
    ...(await firm(env)),
    whatsappTo: env.AUTOMATION_WHATSAPP_TO ?? null,
    reference: reference('ENQ', enquiry._id),
    name: enquiry.name,
    email: enquiry.email,
    phone: enquiry.phone ?? null,
    category: CATEGORY[enquiry.type],
    message: enquiry.message,
    receivedAt: formatSlotLabel(enquiry.createdAt),
    timezone: TIMEZONE,
    enquiryUrl: `${env.APP_URL}/app/enquiries`,
  };
}

/** The booking, or null if it is gone. `skip` means it was cancelled before n8n got to it. */
export async function consultationData(env: Env, id: string) {
  const booking = await ConsultationModel.findById(id).lean();
  if (!booking?.visitor) return null;
  if (booking.status !== 'confirmed') return { skip: true as const };
  const { lawyer } = await lawyerOfBooking(booking.lawyerId);
  return {
    skip: false as const,
    ...(await firm(env)),
    reference: reference('CON', booking._id),
    visitorName: booking.visitor.name,
    visitorEmail: booking.visitor.email,
    visitorPhone: booking.visitor.phone,
    lawyerName: lawyer.name,
    when: formatWhen(booking.start, booking.end),
    startsAt: booking.start.toISOString(),
    timezone: TIMEZONE,
    mode: MODE[booking.mode],
    summary: booking.summary,
    consultationsUrl: `${env.APP_URL}/app/consultations`,
  };
}

/** A reminder is due this long before the start, and is skipped if it would be sent later. */
const WINDOWS = [
  { kind: '24h', field: 'reminder24SentAt', from: 22 * HOUR_MS, to: 24 * HOUR_MS },
  { kind: '2h', field: 'reminder2SentAt', from: 1 * HOUR_MS, to: 2 * HOUR_MS },
] as const;

export type ReminderKind = (typeof WINDOWS)[number]['kind'];

const fieldOf = (kind: ReminderKind) => WINDOWS.find((w) => w.kind === kind)?.field;

/**
 * Reminders that are due now, each marked sent in the same atomic step that returns it, so two
 * runs (or two n8n executions) can never both get the same one. Cancelled bookings never match.
 */
export async function claimReminders(env: Env, now = new Date()) {
  const items = [];
  const details = await firm(env);
  for (const { kind, field, from, to } of WINDOWS) {
    for (let taken = 0; taken < 100; taken += 1) {
      const booking = await ConsultationModel.findOneAndUpdate(
        {
          status: 'confirmed',
          [field]: null,
          start: mongoose.trusted({
            $gt: new Date(now.getTime() + from),
            $lte: new Date(now.getTime() + to),
          }),
        },
        { [field]: now },
        { returnDocument: 'after' },
      ).lean();
      if (!booking) break;
      if (!booking.visitor) continue;
      const { lawyer } = await lawyerOfBooking(booking.lawyerId);
      items.push({
        id: booking._id.toString(),
        kind,
        reference: reference('CON', booking._id),
        visitorName: booking.visitor.name,
        visitorEmail: booking.visitor.email,
        lawyerName: lawyer.name,
        when: formatWhen(booking.start, booking.end),
        startsAt: booking.start.toISOString(),
        timezone: TIMEZONE,
        mode: MODE[booking.mode],
        meetingUrl: booking.mode === 'online' ? lawyer.meetingUrl : null,
        firmName: details.firmName,
        firmPhone: details.firmPhone,
      });
    }
  }
  return items;
}

/** Gives a reminder back, because its email could not be sent. */
export async function releaseReminder(id: string, kind: ReminderKind): Promise<boolean> {
  const field = fieldOf(kind);
  if (!field) return false;
  const result = await ConsultationModel.updateOne(
    { _id: id, status: 'confirmed' },
    { [field]: null },
  );
  return result.modifiedCount === 1;
}

export async function summaryData(env: Env, now = new Date()) {
  const since = new Date(now.getTime() - DAY_MS);
  const [newEnquiries, pendingEnquiries, newConsultations, upcoming] = await Promise.all([
    EnquiryModel.countDocuments({ createdAt: mongoose.trusted({ $gte: since }) }),
    EnquiryModel.countDocuments({ status: 'new' }),
    ConsultationModel.countDocuments({
      status: 'confirmed',
      confirmedAt: mongoose.trusted({ $gte: since }),
    }),
    ConsultationModel.find({
      status: 'confirmed',
      start: mongoose.trusted({ $gt: now, $lte: new Date(now.getTime() + 7 * DAY_MS) }),
    })
      .sort({ start: 1 })
      .limit(25)
      .lean(),
  ]);
  const names = await userNames(upcoming.map((booking) => booking.lawyerId));
  return {
    ...(await firm(env)),
    date: karachiDate(now),
    timezone: TIMEZONE,
    newEnquiries,
    pendingEnquiries,
    newConsultations,
    upcoming: upcoming.map((booking) => ({
      when: formatWhen(booking.start, booking.end),
      visitorName: booking.visitor?.name ?? '',
      lawyerName: names.get(booking.lawyerId.toString()) ?? '',
      mode: MODE[booking.mode],
    })),
    enquiriesUrl: `${env.APP_URL}/app/enquiries`,
    consultationsUrl: `${env.APP_URL}/app/consultations`,
  };
}
