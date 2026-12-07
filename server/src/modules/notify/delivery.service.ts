/** The delivery log: what was sent to whom, and what failed. Never the text of an email. */
import type { Delivery, DeliveryQuery, Paginated } from '@casebridge/shared';
import type { Types } from 'mongoose';
import { AppError } from '../../middleware/errors.js';
import { audit } from '../audit/service.js';
import type { Actor } from '../users/service.js';
import { NotificationModel, type Notification } from './model.js';
import type { Notifier } from './notifier.js';

type Stored = Notification & { _id: Types.ObjectId; createdAt: Date };

const toDelivery = (record: Stored): Delivery => ({
  id: record._id.toString(),
  type: record.type,
  to: record.to,
  subject: record.subject,
  status: record.deliveryStatus,
  attempts: record.attempts,
  lastError: record.lastError ?? null,
  createdAt: record.createdAt.toISOString(),
  sentAt: record.sentAt?.toISOString() ?? null,
  nextAttemptAt:
    record.deliveryStatus === 'pending' ? (record.nextAttemptAt?.toISOString() ?? null) : null,
});

export function createDeliveryService(notifier: Notifier) {
  return {
    async list({ page, limit, status, type }: DeliveryQuery): Promise<Paginated<Delivery>> {
      const filter = { ...(status && { deliveryStatus: status }), ...(type && { type }) };
      const [records, total] = await Promise.all([
        NotificationModel.find(filter, { text: 0, attachments: 0 })
          .sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean<Stored[]>(),
        NotificationModel.countDocuments(filter),
      ]);
      return { items: records.map(toDelivery), page, limit, total };
    },

    /** Sends a failed email again, with its retries. */
    async retry(id: string, actor: Actor): Promise<void> {
      const found = await NotificationModel.findOneAndUpdate(
        { _id: id, deliveryStatus: 'failed' },
        { deliveryStatus: 'pending', attempts: 0, nextAttemptAt: new Date() },
      ).lean();
      if (!found) throw new AppError(404, 'NOT_FOUND', 'No failed email with that id.');
      await audit({
        action: 'notification.retry',
        entity: 'notification',
        userId: actor.id,
        entityId: found._id,
        ip: actor.ip,
      });
      notifier.flush([found._id]);
    },
  };
}
