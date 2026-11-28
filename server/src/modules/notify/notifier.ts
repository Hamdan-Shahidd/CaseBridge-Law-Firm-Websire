import type { Language } from '@casebridge/shared';
import mongoose, { type QueryFilter, type Types } from 'mongoose';
import type { Logger } from 'pino';
import type { Env } from '../../config/env.js';
import type { MailAttachment, Mailer } from './mailer.js';
import { NotificationModel, type Notification } from './model.js';
import { loadTemplate, renderTemplate, type TemplateKey } from './templates.js';

export const MAX_ATTEMPTS = 3;
/** Wait before the 2nd and 3rd attempts. */
const RETRY_DELAYS_MS = [60_000, 5 * 60_000];
/** A send claimed this long ago without finishing is assumed lost (the process died). */
const STALE_CLAIM_MS = 5 * 60_000;
const BATCH_SIZE = 50;

export interface NotifyInput {
  to: string;
  userId?: Types.ObjectId | string | undefined;
  templateKey: TemplateKey;
  data: Record<string, unknown>;
  language?: Language;
  attachments?: MailAttachment[];
}

export interface Notifier {
  /** Queues an email and starts sending it. Resolves once queued, not once sent. */
  notify(input: NotifyInput): Promise<void>;
  /** Retries queued emails that are due. Returns how many sends it attempted. */
  processOutbox(): Promise<number>;
  /** Waits for sends already started. For tests and scripts. */
  idle(): Promise<void>;
}

/**
 * Notifications ready to send: queued and due, or claimed by a send that never finished.
 * Each operator is marked trusted on its own, because sanitizeFilter checks every level.
 */
function dueFilter(now: Date): QueryFilter<Notification> {
  return {
    $or: [
      { deliveryStatus: 'pending', nextAttemptAt: mongoose.trusted({ $lte: now }) },
      {
        deliveryStatus: 'sending',
        claimedAt: mongoose.trusted({ $lte: new Date(now.getTime() - STALE_CLAIM_MS) }),
      },
    ],
  };
}

export function createNotifier(deps: { env: Env; logger: Logger; mailer: Mailer }): Notifier {
  const { env, logger, mailer } = deps;
  const inFlight = new Set<Promise<unknown>>();

  function track(promise: Promise<unknown>): void {
    const tracked = promise.finally(() => inFlight.delete(tracked));
    inFlight.add(tracked);
  }

  /** Claims one notification, sends it and records the outcome. Returns false if not claimable. */
  async function deliver(id: Types.ObjectId): Promise<boolean> {
    const now = new Date();
    const claimed = await NotificationModel.findOneAndUpdate(
      { _id: id, ...dueFilter(now) },
      { deliveryStatus: 'sending', claimedAt: now },
      { returnDocument: 'after' },
    ).lean();
    if (!claimed) return false;

    const attempts = claimed.attempts + 1;
    try {
      const attachments = (claimed.attachments ?? []).map((file) => ({
        filename: file.filename,
        contentType: file.contentType,
        content: file.content,
      }));
      await mailer.send({
        to: claimed.to,
        subject: claimed.subject,
        text: claimed.text,
        ...(attachments.length > 0 && { attachments }),
      });
      await NotificationModel.updateOne(
        { _id: id },
        { deliveryStatus: 'sent', attempts, sentAt: new Date(), lastError: null, claimedAt: null },
      );
    } catch (error) {
      const failed = attempts >= MAX_ATTEMPTS;
      const delay = RETRY_DELAYS_MS[attempts - 1] ?? 0;
      const message = error instanceof Error ? error.message : String(error);
      await NotificationModel.updateOne(
        { _id: id },
        {
          deliveryStatus: failed ? 'failed' : 'pending',
          attempts,
          nextAttemptAt: new Date(Date.now() + delay),
          lastError: message.slice(0, 500),
          claimedAt: null,
        },
      );
      // The error text can contain the address, so it stays in the database, not the log.
      logger.error(
        { notificationId: id.toString(), type: claimed.type, attempt: attempts, final: failed },
        'Email send failed',
      );
    }
    return true;
  }

  return {
    async notify({ to, userId, templateKey, data, language = 'en', attachments = [] }) {
      const template = await loadTemplate(templateKey);
      const { subject, text } = renderTemplate(
        template,
        { appName: 'CaseBridge', forgotPasswordUrl: `${env.APP_URL}/forgot-password`, ...data },
        language,
      );
      const notification = await NotificationModel.create({
        userId: userId ?? null,
        type: templateKey,
        to,
        subject,
        text,
        attachments,
      });
      track(
        deliver(notification._id).catch((error: unknown) => {
          logger.error({ err: error, notificationId: notification.id }, 'Email delivery crashed');
        }),
      );
    },

    async processOutbox() {
      const now = new Date();
      const due = await NotificationModel.find(dueFilter(now), { _id: 1 })
        .sort({ nextAttemptAt: 1 })
        .limit(BATCH_SIZE)
        .lean();

      let attempted = 0;
      for (const { _id } of due) {
        if (await deliver(_id)) attempted += 1;
      }
      return attempted;
    },

    async idle() {
      while (inFlight.size > 0) {
        await Promise.allSettled([...inFlight]);
      }
    },
  };
}
