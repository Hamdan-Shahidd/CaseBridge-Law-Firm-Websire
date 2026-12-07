import mongoose, { type Types } from 'mongoose';
import { MessageModel } from './model.js';

/** Messages from others that this person has not marked as read. */
export const unreadFilter = (caseId: Types.ObjectId, userId: string) => ({
  caseId,
  senderId: mongoose.trusted({ $ne: userId }),
  readBy: mongoose.trusted({ $ne: userId }),
});

export const countUnread = (caseId: Types.ObjectId, userId: string) =>
  MessageModel.countDocuments(unreadFilter(caseId, userId));
