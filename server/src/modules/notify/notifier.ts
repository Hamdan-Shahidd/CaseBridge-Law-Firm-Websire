import type { Language } from '@casebridge/shared';
import mongoose, { type ClientSession, type QueryFilter, type Types } from 'mongoose';
import type { Logger } from 'pino';
import type { Env } from '../../config/env.js';
import type { MailAttachment, Mailer } from './mailer.js';
import { NotificationModel, type Notification } from './model.js';
import { firmName } from '../settings/model.js';
import { DEFAULT_TEMPLATES, loadTemplate, renderTemplate, type TemplateKey } from './templates.js';

/** One send and three retries. */
export const MAX_ATTEMPTS = 4;
/** Wait before each retry. */
const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 30 * 60_000];
/** Sign-in links go to people who may have no bell to see them in. */
const NOT_IN_BELL: readonly TemplateKey[] = ['invite', 'password-reset'];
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
  /** The page of the app the in-app notification opens. */
  link?: string;
}

export interface Notifier {
  /** Queues an email and starts sending it. Resolves once queued, not once sent. */
  notify(input: NotifyInput): Promise<void>;
  /**
   * Queues an email as part of a transaction, so it exists only if the change it reports does.
   * Call flush() with the id after the commit; if that never happens the worker sends it.
   */
  queue(input: NotifyInput, session: ClientSession): Promise<Types.ObjectId>;
  /** Starts sending queued emails now. */
  flush(ids: Types.ObjectId[]): void;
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

  /** Renders the email and stores it in the outbox. */
  async function store(input: NotifyInput, session?: ClientSession): Promise<Types.ObjectId> {
    const { to, userId, templateKey, data, language = 'en', attachments = [], link } = input;
    const values = {
      appName: (await firmName()) ?? 'CaseBridge',
      forgotPasswordUrl: `${env.APP_URL}/forgot-password`,
      ...data,
    };
    const template = await loadTemplate(templateKey);
    let rendered;
    try {
      rendered = renderTemplate(template, values, language);
    } catch (error) {
      // An edited template must never stop the change that sends it.
      logger.error({ err: error, type: templateKey }, 'Edited template failed; used the default');
      rendered = renderTemplate(DEFAULT_TEMPLATES[templateKey], values, language);
    }
    const { subject, text } = rendered;
    const notification = new NotificationModel({
      userId: userId ?? null,
      type: templateKey,
      to,
      subject,
      text,
      attachments,
      link: link ?? null,
      inApp: Boolean(userId) && !NOT_IN_BELL.includes(templateKey),
    });
    await notification.save(session ? { session } : {});
    return notification._id;
  }

  function flush(ids: Types.ObjectId[]): void {
    for (const id of ids) {
      track(
        deliver(id).catch((error: unknown) => {
          logger.error({ err: error, notificationId: id.toString() }, 'Email delivery crashed');
        }),
      );
    }
  }

  return {
    async notify(input) {
      flush([await store(input)]);
    },

    queue: store,
    flush,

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
