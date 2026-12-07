import type { Types } from 'mongoose';

/** What bookings ask of whatever charges for them. Without one, every booking is free. */
export interface BookingCharges {
  /** Throws if a booking may not be confirmed without paying. */
  assertFree(): Promise<void>;
  /** Told of a cancellation, so that anything paid can be returned. */
  cancelled(consultationId: Types.ObjectId, by: 'visitor' | 'firm'): Promise<void>;
}
