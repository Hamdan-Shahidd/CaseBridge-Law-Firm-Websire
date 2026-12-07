/** Who a case email goes to: only people whose account is active. */
import mongoose, { type ClientSession, type Types } from 'mongoose';
import { ClientModel } from '../clients/model.js';
import { UserModel } from '../users/model.js';

const fields = { name: 1, email: 1, language: 1 } as const;

/** Each of these clients whose record and sign-in account are both active. */
export async function activeClientUsers(clientIds: Types.ObjectId[], session: ClientSession) {
  const clients = await ClientModel.find(
    { _id: mongoose.trusted({ $in: clientIds }), isActive: mongoose.trusted({ $ne: false }) },
    { userId: 1 },
  )
    .session(session)
    .lean();
  return activeUsers(
    clients.map((client) => client.userId),
    session,
  );
}

export function activeUsers(userIds: Types.ObjectId[], session: ClientSession) {
  return UserModel.find({ _id: mongoose.trusted({ $in: userIds }), isActive: true }, fields)
    .session(session)
    .lean();
}
