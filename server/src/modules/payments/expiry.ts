import mongoose from 'mongoose';
import { PaymentModel } from './model.js';

/** Gives up unfinished payments. One that arrives later is still acted on or returned. */
export async function expireDuePayments(now: Date): Promise<number> {
  const result = await PaymentModel.updateMany(
    { status: 'pending', expiresAt: mongoose.trusted({ $lte: now }) },
    { status: 'expired' },
  );
  return result.modifiedCount;
}
