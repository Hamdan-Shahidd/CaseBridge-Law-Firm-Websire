import type { Types } from 'mongoose';
import { AvailabilityModel } from '../availability/model.js';
import { LawyerProfileModel } from '../lawyers/model.js';
import { UserModel } from '../users/model.js';
import type { BookingLawyer } from './notices.js';

/** What a booking needs to know about its lawyer, even one no longer listed. */
export async function lawyerOfBooking(lawyerId: Types.ObjectId) {
  const [user, profile, availability] = await Promise.all([
    UserModel.findById(lawyerId, { name: 1, email: 1, language: 1, isActive: 1, role: 1 }).lean(),
    LawyerProfileModel.findOne({ userId: lawyerId, isPublished: true }, { slug: 1 }).lean(),
    AvailabilityModel.findOne({ lawyerId }, { meetingUrl: 1 }).lean(),
  ]);
  const lawyer: BookingLawyer = {
    id: String(lawyerId),
    name: user?.name ?? '',
    email: user?.email ?? '',
    language: user?.language ?? 'en',
    meetingUrl: availability?.meetingUrl ?? null,
  };
  /** Set only while new times can still be offered. */
  const slug = user?.isActive && user.role === 'lawyer' ? (profile?.slug ?? null) : null;
  return { lawyer, slug };
}
