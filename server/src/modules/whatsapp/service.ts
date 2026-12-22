/**
 * The firm's WhatsApp, through WAHA: linking the number, sending, and keeping what comes in.
 * WAHA holds the WhatsApp connection; this service holds the conversations in MongoDB.
 */
import {
  WHATSAPP_STATUSES,
  type ListWhatsappConversationsQuery,
  type Paginated,
  type WhatsappConversation,
  type WhatsappMessage,
  type WhatsappMessageResult,
  type WhatsappStatusView,
  type WhatsAppMessageStatus,
  type WhatsAppStatus,
} from '@casebridge/shared';
import mongoose, { type Types } from 'mongoose';
import type { Logger } from 'pino';
import type { Env } from '../../config/env.js';
import { escapeRegex } from '../../lib/escape-regex.js';
import { AppError } from '../../middleware/errors.js';
import { AuditLogModel } from '../audit/model.js';
import { audit } from '../audit/service.js';
import { userNames } from '../cases/dto.js';
import { inspect } from '../documents/files.js';
import type { Actor } from '../users/service.js';
import { chatIdOf, digitsOfChatId, whatsappDigits } from './phone.js';
import {
  WhatsAppConversationModel,
  WhatsAppMessageModel,
  WhatsAppSessionModel,
  type WhatsAppMessageRecord,
} from './model.js';
import { WahaError, type WahaClient } from './waha.js';

type StoredMessage = WhatsAppMessageRecord & { _id: Types.ObjectId };
type StoredConversation = {
  _id: Types.ObjectId;
  chatId: string;
  phone?: string | null;
  name?: string | null;
  lastMessageAt: Date;
  lastMessage: string;
  lastDirection: 'in' | 'out';
  unread: number;
};

const PREVIEW = 120;

/** WAHA's delivery marks: -1 error, 0 pending, 1 server, 2 device, 3 read, 4 played. */
export function statusOfAck(ack: number): WhatsAppMessageStatus {
  if (ack < 0) return 'failed';
  if (ack === 0) return 'pending';
  if (ack === 1) return 'sent';
  if (ack === 2) return 'delivered';
  return 'read';
}

const RANK: Record<WhatsAppMessageStatus, number> = {
  failed: 0,
  pending: 1,
  sent: 2,
  delivered: 3,
  read: 4,
};

const isDuplicate = (error: unknown) => (error as { code?: number }).code === 11000;

/**
 * What a failed send says. A 5xx or no answer means WAHA may have sent it anyway (the engine can
 * fail after the message has left), so that is said instead of "could not be sent".
 */
function failureText(error: unknown): string {
  if (error instanceof WahaError) {
    return error.status === null || error.status >= 500
      ? 'WhatsApp did not confirm this message. It may still have been delivered: check the phone.'
      : error.message;
  }
  return 'The message could not be sent.';
}

const off = () => new AppError(503, 'WHATSAPP_OFF', 'WhatsApp is not set up on this server.');

/** What went wrong at WAHA, as an error for the caller. */
function upstream(error: unknown): AppError {
  if (error instanceof WahaError) {
    return error.status === null
      ? new AppError(
          502,
          'WHATSAPP_UNAVAILABLE',
          'WAHA, the WhatsApp service, could not be reached.',
        )
      : new AppError(502, 'WHATSAPP_ERROR', error.message);
  }
  return error instanceof AppError
    ? error
    : new AppError(500, 'INTERNAL_ERROR', 'Something went wrong');
}

function asStatus(value: string): WhatsAppStatus {
  return (WHATSAPP_STATUSES as readonly string[]).includes(value)
    ? (value as WhatsAppStatus)
    : 'FAILED';
}

export function toConversation(record: StoredConversation): WhatsappConversation {
  return {
    id: record._id.toString(),
    name: record.name ?? null,
    phone: record.phone ?? null,
    lastMessageAt: record.lastMessageAt.toISOString(),
    lastMessage: record.lastMessage,
    lastDirection: record.lastDirection,
    unread: record.unread,
  };
}

export function toMessage(record: StoredMessage, names: Map<string, string>): WhatsappMessage {
  return {
    id: record._id.toString(),
    direction: record.direction,
    body: record.body,
    status: record.status,
    error: record.error ?? null,
    media: record.media
      ? {
          mimetype: record.media.mimetype,
          filename: record.media.filename ?? null,
          // Our own uploads are not kept here; incoming files can be fetched while WAHA has them.
          downloadable: record.direction === 'in' && Boolean(record.media.wahaFile),
        }
      : null,
    sentByName: record.sentBy ? (names.get(record.sentBy.toString()) ?? null) : null,
    timestamp: record.timestamp.toISOString(),
  };
}

export function createWhatsAppService(deps: {
  env: Env;
  waha: WahaClient | null;
  logger?: Logger | undefined;
}) {
  const { env, waha, logger } = deps;
  const sessionName = env.WAHA_SESSION;

  function webhookConfig() {
    return {
      webhooks: [
        {
          url: env.WAHA_WEBHOOK_URL ?? `${env.API_PUBLIC_URL}/api/v1/whatsapp/webhook`,
          events: ['message', 'message.any', 'message.ack', 'session.status'],
          hmac: { key: env.WAHA_WEBHOOK_HMAC_KEY },
          retries: { policy: 'exponential', delaySeconds: 2, attempts: 6 },
        },
      ],
    };
  }

  const record = (actor: Actor, action: string, id?: unknown, meta?: Record<string, unknown>) =>
    audit({
      action,
      entity: 'whatsapp',
      userId: actor.id,
      entityId: id as string | undefined,
      ip: actor.ip,
      meta,
    });

  async function remember(
    status: WhatsAppStatus,
    extra: { phone?: string | null; pushName?: string | null; error?: string | null } = {},
  ) {
    const stored = await WhatsAppSessionModel.findOneAndUpdate(
      { _id: sessionName },
      {
        $set: {
          status,
          statusAt: new Date(),
          lastError: extra.error ?? null,
          ...(extra.phone !== undefined && { phone: extra.phone }),
          ...(extra.pushName !== undefined && { pushName: extra.pushName }),
        },
      },
      { upsert: true, returnDocument: 'after' },
    ).lean();
    return stored;
  }

  async function view(
    status: WhatsAppStatus,
    extra: Parameters<typeof remember>[1] = {},
  ): Promise<WhatsappStatusView> {
    const stored = await remember(status, extra);
    return {
      configured: true,
      status,
      phone: stored.phone ?? null,
      name: stored.pushName ?? null,
      error: stored.lastError ?? null,
      updatedAt: stored.statusAt.toISOString(),
    };
  }

  const digitsOfMe = (id: string | undefined) =>
    id ? id.replace(/@.*$/, '').replace(/\D/g, '') || null : null;

  async function status(): Promise<WhatsappStatusView> {
    if (!waha) {
      return {
        configured: false,
        status: 'NOT_CONFIGURED',
        phone: null,
        name: null,
        error: null,
        updatedAt: null,
      };
    }
    try {
      const session = await waha.getSession(sessionName);
      if (!session) return await view('NOT_CREATED', { phone: null, pushName: null });
      const working = session.status === 'WORKING';
      return await view(asStatus(session.status), {
        phone: working ? digitsOfMe(session.me?.id) : null,
        pushName: working ? (session.me?.pushName ?? null) : null,
      });
    } catch (error) {
      const reason = error instanceof WahaError ? error.message : 'WAHA could not be reached.';
      return view('UNREACHABLE', { error: reason });
    }
  }

  /** Sending needs a linked, working number. */
  async function requireWorking(client: WahaClient) {
    let session;
    try {
      session = await client.getSession(sessionName);
    } catch (error) {
      throw upstream(error);
    }
    if (session?.status !== 'WORKING') {
      throw new AppError(
        409,
        'WHATSAPP_NOT_CONNECTED',
        'WhatsApp is not connected. Connect it first.',
      );
    }
  }

  async function resolveChat(
    client: WahaClient,
    input: { conversationId?: string | undefined; phone?: string | undefined },
  ) {
    if (input.conversationId) {
      const found = await WhatsAppConversationModel.findById(input.conversationId).lean();
      if (!found) throw new AppError(404, 'NOT_FOUND', 'Conversation not found.');
      return found as StoredConversation;
    }
    const digits = whatsappDigits(input.phone ?? '');
    if (!digits) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request', [
        { path: 'body.phone', message: 'validation.phone' },
      ]);
    }
    let chatId = chatIdOf(digits);
    try {
      const found = await client.checkNumber(sessionName, digits);
      if (!found.exists) {
        throw new AppError(422, 'NOT_ON_WHATSAPP', 'That number is not on WhatsApp.');
      }
      chatId = found.chatId ?? chatId;
    } catch (error) {
      throw upstream(error);
    }
    const conversation = await WhatsAppConversationModel.findOneAndUpdate(
      { chatId },
      {
        $setOnInsert: {
          chatId,
          phone: digitsOfChatId(chatId) ?? digits,
          lastMessageAt: new Date(),
          lastMessage: '',
          lastDirection: 'out',
        },
      },
      { upsert: true, returnDocument: 'after' },
    ).lean();
    return conversation as StoredConversation;
  }

  const preview = (body: string, filename: string | null | undefined) =>
    (body.trim() || filename || '').slice(0, PREVIEW);

  return {
    configured: Boolean(waha),
    status,

    /** The QR code to scan, only while WAHA is waiting for it. */
    async qr() {
      if (!waha) throw off();
      const current = await status();
      if (current.status !== 'SCAN_QR_CODE') {
        throw new AppError(409, 'WHATSAPP_NO_QR', 'There is no QR code to scan right now.');
      }
      try {
        return await waha.qr(sessionName);
      } catch (error) {
        throw upstream(error);
      }
    },

    /** Creates the session (or starts or restarts it) so a QR code appears. Safe to repeat. */
    async connect(actor: Actor): Promise<WhatsappStatusView> {
      if (!waha) throw off();
      try {
        const session = await waha.getSession(sessionName);
        if (!session) {
          await waha.createSession(sessionName, webhookConfig());
        } else if (session.status === 'STOPPED') {
          await waha.updateSession(sessionName, webhookConfig());
          await waha.start(sessionName);
        } else if (session.status === 'FAILED') {
          await waha.updateSession(sessionName, webhookConfig());
          await waha.restart(sessionName);
        }
        // WORKING, STARTING or waiting for a scan: nothing to do.
      } catch (error) {
        throw upstream(error);
      }
      await record(actor, 'whatsapp.connect');
      return status();
    },

    /** Starts again from scratch: used when the session is stuck. */
    async restart(actor: Actor): Promise<WhatsappStatusView> {
      if (!waha) throw off();
      try {
        const session = await waha.getSession(sessionName);
        if (!session) await waha.createSession(sessionName, webhookConfig());
        else await waha.restart(sessionName);
      } catch (error) {
        throw upstream(error);
      }
      await record(actor, 'whatsapp.restart');
      return status();
    },

    /** Unlinks the number from WAHA: the next connection needs a new QR scan. */
    async disconnect(actor: Actor): Promise<WhatsappStatusView> {
      if (!waha) throw off();
      try {
        const session = await waha.getSession(sessionName);
        if (session && session.status !== 'STOPPED') {
          // A session that is not logged in answers logout with an error; stopping still follows.
          await waha.logout(sessionName).catch((error: unknown) => {
            if (!(error instanceof WahaError) || error.status === null) throw error;
          });
          await waha.stop(sessionName);
        }
      } catch (error) {
        throw upstream(error);
      }
      await record(actor, 'whatsapp.disconnect');
      return status();
    },

    async listConversations(
      query: ListWhatsappConversationsQuery,
    ): Promise<Paginated<WhatsappConversation>> {
      const filter = query.q
        ? {
            $or: [
              { name: mongoose.trusted({ $regex: escapeRegex(query.q), $options: 'i' }) },
              {
                phone: mongoose.trusted({
                  $regex: escapeRegex(query.q.replace(/\D/g, '') || '$^'),
                }),
              },
            ],
          }
        : {};
      const [items, total] = await Promise.all([
        WhatsAppConversationModel.find(filter)
          .sort({ lastMessageAt: -1, _id: -1 })
          .skip((query.page - 1) * query.limit)
          .limit(query.limit)
          .lean(),
        WhatsAppConversationModel.countDocuments(filter),
      ]);
      return {
        items: items.map((item) => toConversation(item as StoredConversation)),
        page: query.page,
        limit: query.limit,
        total,
      };
    },

    /** A conversation's messages, newest first. Opening it marks it read and is recorded. */
    async messages(
      conversationId: string,
      { page, limit }: { page: number; limit: number },
      actor: Actor,
    ): Promise<Paginated<WhatsappMessage>> {
      const conversation = await WhatsAppConversationModel.findById(conversationId).lean();
      if (!conversation) throw new AppError(404, 'NOT_FOUND', 'Conversation not found.');
      const filter = { conversationId: conversation._id };
      const [items, total] = await Promise.all([
        WhatsAppMessageModel.find(filter)
          .sort({ timestamp: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        WhatsAppMessageModel.countDocuments(filter),
      ]);
      if (conversation.unread > 0) {
        await WhatsAppConversationModel.updateOne({ _id: conversation._id }, { unread: 0 });
      }
      // The page asks again every few seconds: one entry per person and conversation in ten minutes.
      const recently = await AuditLogModel.exists({
        action: 'whatsapp.view',
        userId: actor.id,
        entityId: conversation._id,
        at: mongoose.trusted({ $gte: new Date(Date.now() - 10 * 60_000) }),
      });
      if (!recently) await record(actor, 'whatsapp.view', conversation._id);
      const names = await userNames(items.map((item) => item.sentBy));
      return {
        items: items.map((item) => toMessage(item as StoredMessage, names)),
        page,
        limit,
        total,
      };
    },

    /**
     * Sends a message, or a file with the text as its caption, to a conversation or a new number.
     * The message is saved first and then sent; if WAHA refuses, it stays in the history marked
     * failed, with the reason.
     */
    async send(
      input: { conversationId?: string | undefined; phone?: string | undefined; text: string },
      file: { buffer: Buffer; originalname: string } | undefined,
      actor: Actor,
    ): Promise<WhatsappMessageResult> {
      if (!waha) throw off();
      if (!input.text && !file) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Write a message or attach a file.', [
          { path: 'body.text', message: 'validation.required' },
        ]);
      }
      const checked = file ? await inspect(file) : null;
      await requireWorking(waha);
      const conversation = await resolveChat(waha, input);
      const now = new Date();

      const message = await WhatsAppMessageModel.create({
        conversationId: conversation._id,
        direction: 'out',
        body: input.text,
        media: checked
          ? { mimetype: checked.mimeType, filename: checked.fileName, wahaFile: null }
          : null,
        status: 'pending',
        sentBy: actor.id,
        timestamp: now,
      });

      let failure: string | null = null;
      let sent: { id: string; ack?: number | undefined } | undefined;
      try {
        if (checked && file) {
          const data = {
            mimetype: checked.mimeType,
            filename: checked.fileName,
            data: file.buffer.toString('base64'),
          };
          sent =
            checked.mimeType === 'image/jpeg' || checked.mimeType === 'image/png'
              ? await waha.sendImage(sessionName, conversation.chatId, data, input.text)
              : await waha.sendFile(sessionName, conversation.chatId, data, input.text);
        } else {
          sent = await waha.sendText(sessionName, conversation.chatId, input.text);
        }
      } catch (error) {
        failure = failureText(error);
        logger?.warn(
          { err: error, status: error instanceof WahaError ? error.status : undefined },
          'WhatsApp send was not confirmed by WAHA',
        );
        // WAHA's "message sent" event may already have linked this message: then it did go out.
        await WhatsAppMessageModel.updateOne(
          { _id: message._id, wahaId: null },
          { status: 'failed', error: failure },
        );
      }

      if (sent) {
        // WAHA accepted it, so it has gone out. A problem saving the id never makes it a failure.
        const next = statusOfAck(sent.ack ?? 1);
        const status = next === 'pending' ? 'sent' : next;
        try {
          await WhatsAppMessageModel.updateOne(
            { _id: message._id },
            { status, ...(sent.id && { wahaId: sent.id }) },
          );
        } catch (error) {
          if (isDuplicate(error)) {
            // The webhook already recorded this message from the phone's side: keep that one.
            await WhatsAppMessageModel.updateOne({ wahaId: sent.id }, { sentBy: actor.id });
            await WhatsAppMessageModel.deleteOne({ _id: message._id });
          } else {
            logger?.error(
              { err: error },
              'WhatsApp message sent, but its record could not be saved',
            );
            await WhatsAppMessageModel.updateOne({ _id: message._id }, { status: 'sent' }).catch(
              () => undefined,
            );
          }
        }
      }

      const updated = await WhatsAppConversationModel.findOneAndUpdate(
        { _id: conversation._id },
        {
          lastMessageAt: now,
          lastMessage: preview(input.text, checked?.fileName),
          lastDirection: 'out',
        },
        { returnDocument: 'after' },
      ).lean();
      await record(actor, 'whatsapp.send', conversation._id, {
        withFile: Boolean(checked),
        failed: Boolean(failure),
      });

      const stored =
        (await WhatsAppMessageModel.findById(message._id).lean()) ??
        (await WhatsAppMessageModel.findOne({ conversationId: conversation._id })
          .sort({ timestamp: -1 })
          .lean());
      const names = await userNames([actor.id]);
      return {
        conversation: toConversation(updated as StoredConversation),
        message: toMessage(stored as StoredMessage, names),
      };
    },

    /** An incoming file, fetched from WAHA with the key, for staff who may read the conversation. */
    async media(messageId: string, actor: Actor) {
      if (!waha) throw off();
      const message = await WhatsAppMessageModel.findById(messageId).lean();
      if (!message?.media?.wahaFile || message.direction !== 'in') {
        throw new AppError(404, 'NOT_FOUND', 'File not found.');
      }
      try {
        const file = await waha.download(message.media.wahaFile);
        await record(actor, 'whatsapp.download', message._id);
        return {
          ...file,
          fileName: message.media.filename ?? 'file',
          mimetype: message.media.mimetype,
        };
      } catch (error) {
        if (error instanceof WahaError && error.status === 404) {
          throw new AppError(404, 'NOT_FOUND', 'WAHA no longer has this file.');
        }
        throw upstream(error);
      }
    },

    /* ----- What WAHA tells us (see webhook.ts) ----- */

    async onSessionStatus(newStatus: string, me?: { id?: string; pushName?: string } | null) {
      const mapped = asStatus(newStatus);
      await remember(mapped, {
        ...(mapped === 'WORKING'
          ? { phone: digitsOfMe(me?.id), pushName: me?.pushName ?? null }
          : { phone: null, pushName: null }),
      });
    },

    /** A message from someone else, or one sent from the phone itself. */
    async onMessage(message: IncomingMessage, direction: 'in' | 'out') {
      const chatId = direction === 'in' ? message.from : (message.to ?? '');
      if (!chatId || !isPersonal(chatId)) return;
      const body = message.body ?? '';
      const media = message.hasMedia
        ? {
            mimetype: message.media?.mimetype ?? 'application/octet-stream',
            filename: message.media?.filename ?? null,
            wahaFile: wahaFileOf(message.media?.url),
          }
        : null;
      const at = new Date(message.timestamp * 1000);
      const name = direction === 'in' ? notifyNameOf(message._data) : null;

      const conversation = await WhatsAppConversationModel.findOneAndUpdate(
        { chatId },
        {
          $setOnInsert: {
            chatId,
            phone: digitsOfChatId(chatId),
            lastMessageAt: at,
            lastMessage: '',
            lastDirection: direction,
          },
          ...(name && { $set: { name } }),
        },
        { upsert: true, returnDocument: 'after' },
      ).lean();

      try {
        await WhatsAppMessageModel.create({
          conversationId: conversation._id,
          direction,
          wahaId: message.id,
          body,
          media,
          status: direction === 'in' ? 'read' : 'sent',
          timestamp: at,
        });
      } catch (error) {
        if (isDuplicate(error)) return;
        throw error;
      }
      await WhatsAppConversationModel.updateOne(
        { _id: conversation._id, lastMessageAt: mongoose.trusted({ $lte: at }) },
        {
          lastMessageAt: at,
          lastMessage: preview(body, media?.filename),
          lastDirection: direction,
          ...(direction === 'in' && { $inc: { unread: 1 } }),
        },
      );
      if (direction === 'in' && conversation.lastMessageAt > at) {
        await WhatsAppConversationModel.updateOne(
          { _id: conversation._id },
          { $inc: { unread: 1 } },
        );
      }
    },

    /**
     * WAHA's "message sent" event for something this app sent through the API. The app's own record
     * normally has its id already; when the send call failed or came back without one, this links
     * the two so delivery and read marks reach it and it no longer shows as failed.
     */
    async onOwnSend(message: IncomingMessage) {
      const chatId = message.to;
      if (!chatId) return;
      const conversation = await WhatsAppConversationModel.findOne({ chatId }, { _id: 1 }).lean();
      if (!conversation) return;
      const since = new Date(Date.now() - 10 * 60_000);
      try {
        await WhatsAppMessageModel.findOneAndUpdate(
          {
            conversationId: conversation._id,
            direction: 'out',
            wahaId: null,
            body: message.body ?? '',
            createdAt: mongoose.trusted({ $gte: since }),
          },
          { $set: { wahaId: message.id, status: 'sent' }, $unset: { error: 1 } },
          { sort: { createdAt: -1 } },
        );
      } catch (error) {
        if (!isDuplicate(error)) throw error;
      }
    },

    /** A delivery mark for a message we sent. A mark never moves a message backwards. */
    async onAck(wahaId: string, ack: number) {
      const next = statusOfAck(ack);
      const message = await WhatsAppMessageModel.findOne({ wahaId, direction: 'out' }).lean();
      if (!message) return;
      // An error can still follow a sent mark, but nothing undoes a delivery or a read.
      const worse =
        next === 'failed'
          ? message.status === 'pending' || message.status === 'sent'
          : RANK[next] > RANK[message.status];
      if (!worse) return;
      await WhatsAppMessageModel.updateOne(
        { _id: message._id },
        {
          status: next,
          ...(next === 'failed' && { error: 'WhatsApp could not deliver this message.' }),
        },
      );
    },
  };
}

export interface IncomingMessage {
  id: string;
  timestamp: number;
  from: string;
  to?: string | undefined;
  fromMe: boolean;
  body?: string | null | undefined;
  hasMedia?: boolean | undefined;
  source?: string | undefined;
  media?:
    | {
        url?: string | undefined;
        mimetype?: string | undefined;
        filename?: string | null | undefined;
      }
    | null
    | undefined;
  _data?: unknown;
}

const isPersonal = (chatId: string) => chatId.endsWith('@c.us') || chatId.endsWith('@lid');

/** The name WhatsApp shows for the sender, if the engine passes it on. */
function notifyNameOf(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null;
  const { notifyName } = data as { notifyName?: unknown };
  return typeof notifyName === 'string' && notifyName.trim()
    ? notifyName.trim().slice(0, 120)
    : null;
}

/**
 * The name of a file in WAHA's store, from the URL WAHA put in the event. Only that name is kept:
 * the file is later fetched from the configured WAHA address, never from a URL an event supplied.
 */
export function wahaFileOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const { pathname } = new URL(url);
    const prefix = '/api/files/';
    if (!pathname.startsWith(prefix)) return null;
    const name = decodeURIComponent(pathname.slice(prefix.length));
    return /^[\w@.-]{1,200}$/.test(name) && !name.includes('..') ? name : null;
  } catch {
    return null;
  }
}

export type WhatsAppService = ReturnType<typeof createWhatsAppService>;
