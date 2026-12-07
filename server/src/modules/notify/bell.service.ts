/** A person's own in-app notifications. */
import type { BellItem, Paginated } from '@casebridge/shared';
import { AppError } from '../../middleware/errors.js';
import { NotificationModel, type Notification } from './model.js';
import type { Types } from 'mongoose';

type Stored = Notification & { _id: Types.ObjectId; createdAt: Date };

const mine = (userId: string) => ({ userId, inApp: true });

const toItem = (record: Stored): BellItem => ({
  id: record._id.toString(),
  type: record.type,
  subject: record.subject,
  link: record.link ?? null,
  read: record.readAt !== null,
  createdAt: record.createdAt.toISOString(),
});

export const bellService = {
  /** The newest first. */
  async list(userId: string, page: number, limit: number): Promise<Paginated<BellItem>> {
    const [records, total] = await Promise.all([
      NotificationModel.find(mine(userId))
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<Stored[]>(),
      NotificationModel.countDocuments(mine(userId)),
    ]);
    return { items: records.map(toItem), page, limit, total };
  },

  async unread(userId: string): Promise<number> {
    return NotificationModel.countDocuments({ ...mine(userId), readAt: null });
  },

  /** Someone else's notification is simply not found. */
  async markRead(userId: string, id: string): Promise<void> {
    const found = await NotificationModel.exists({ ...mine(userId), _id: id });
    if (!found) throw new AppError(404, 'NOT_FOUND', 'Notification not found.');
    await NotificationModel.updateOne({ _id: id, readAt: null }, { readAt: new Date() });
  },

  async markAllRead(userId: string): Promise<void> {
    await NotificationModel.updateMany({ ...mine(userId), readAt: null }, { readAt: new Date() });
  },
};
