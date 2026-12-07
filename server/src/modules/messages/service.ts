/** The message thread of a case, shared by its clients and the firm. */
import type { DownloadLink, Message, Paginated } from '@casebridge/shared';
import mongoose, { type Types } from 'mongoose';
import type { Env } from '../../config/env.js';
import type { Storage } from '../../lib/storage/index.js';
import { AppError } from '../../middleware/errors.js';
import { audit } from '../audit/service.js';
import { randomToken } from '../auth/tokens.js';
import { loadCase, type CaseActor } from '../cases/access.js';
import { userNames } from '../cases/dto.js';
import { recordCase } from '../cases/record.js';
import { inspect } from '../documents/files.js';
import { DOWNLOAD_TTL_SECONDS, type UploadedFile } from '../documents/service.js';
import type { Notifier } from '../notify/notifier.js';
import { toMessage } from './dto.js';
import { MessageModel, type MessageRecord } from './model.js';
import { createMessageNotices } from './notices.js';
import { unreadFilter } from './queries.js';

interface Page {
  page: number;
  limit: number;
}

const notFound = () => new AppError(404, 'NOT_FOUND', 'File not found.');
const via = (actor: CaseActor) => (actor.role === 'client' ? 'portal' : 'team');

function record(actor: CaseActor, action: string, id: unknown, meta: Record<string, unknown>) {
  return audit({
    action,
    entity: 'message',
    userId: actor.id,
    entityId: id as string,
    ip: actor.ip,
    meta,
  });
}

export function createMessageService(deps: { env: Env; notifier: Notifier; storage: Storage }) {
  const { notifier, storage } = deps;
  const notices = createMessageNotices(deps);

  /** Checks every file before keeping any, so one bad file stores nothing. */
  async function checkAll(caseId: string, files: UploadedFile[]) {
    const checked = [];
    for (const file of files) {
      const facts = await inspect(file);
      const storageKey = `cases/${caseId}/messages/${randomToken()}`;
      checked.push({ facts: { ...facts, storageKey }, buffer: file.buffer });
    }
    return checked;
  }

  return {
    /** The newest messages first. */
    async list(
      caseId: string,
      { page, limit }: Page,
      actor: CaseActor,
    ): Promise<Paginated<Message>> {
      const owner = await loadCase(caseId, actor);
      await recordCase(actor, 'case.messages.view', owner._id, { via: via(actor) });
      const filter = { caseId: owner._id };
      const [records, total] = await Promise.all([
        MessageModel.find(filter)
          .sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean<MessageRecord[]>(),
        MessageModel.countDocuments(filter),
      ]);
      const names = await userNames(records.map((r) => r.senderId));
      return { items: records.map((r) => toMessage(r, names, actor.id)), page, limit, total };
    },

    async send(
      caseId: string,
      body: string,
      files: UploadedFile[],
      actor: CaseActor,
    ): Promise<Message> {
      const owner = await loadCase(caseId, actor, { write: true });
      if (!body && files.length === 0) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Write a message or attach a file.', [
          { path: 'body.body', message: 'validation.required' },
        ]);
      }
      const checked = await checkAll(owner._id.toString(), files);
      const stored: string[] = [];
      const emails: Types.ObjectId[] = [];
      let saved: MessageRecord;
      try {
        for (const { facts, buffer } of checked) {
          await storage.put(facts.storageKey, buffer, facts.mimeType);
          stored.push(facts.storageKey);
        }
        saved = await mongoose.connection.transaction(async (session) => {
          // The transaction may be retried, and a retry starts again.
          emails.length = 0;
          const message = new MessageModel({
            caseId: owner._id,
            senderId: actor.id,
            senderRole: actor.role,
            body,
            attachments: checked.map((file) => file.facts),
          });
          await message.save({ session });
          emails.push(...(await notices.queue(owner, actor, session)));
          return message.toObject();
        });
      } catch (error) {
        // Storage holds nothing the database does not know about.
        await Promise.all(stored.map((key) => storage.remove(key)));
        throw error;
      }
      notifier.flush(emails);
      await record(actor, 'message.create', saved._id, {
        caseId,
        attachments: saved.attachments.length,
      });
      return toMessage(saved, await userNames([saved.senderId]), actor.id);
    },

    /** Marks everything others have written on this case as read by this person. */
    async markRead(caseId: string, actor: CaseActor): Promise<number> {
      const owner = await loadCase(caseId, actor);
      const result = await MessageModel.updateMany(unreadFilter(owner._id, actor.id), {
        $addToSet: { readBy: actor.id },
      });
      if (result.modifiedCount > 0) {
        await recordCase(actor, 'case.messages.read', owner._id, { count: result.modifiedCount });
      }
      return result.modifiedCount;
    },

    /** A short-lived link to an attachment, given only after the access check. */
    async downloadLink(id: string, attachmentId: string, actor: CaseActor): Promise<DownloadLink> {
      const message = await MessageModel.findById(id).lean<MessageRecord>();
      if (!message) throw notFound();
      await loadCase(message.caseId, actor);
      const file = message.attachments.find((a) => a._id.toString() === attachmentId);
      if (!file) throw notFound();
      const expiresAt = new Date(Date.now() + DOWNLOAD_TTL_SECONDS * 1000);
      const url = await storage.signedDownload(file.storageKey, {
        fileName: file.fileName,
        contentType: file.mimeType,
        ttlSeconds: DOWNLOAD_TTL_SECONDS,
      });
      await record(actor, 'message.download', message._id, {
        caseId: message.caseId.toString(),
        attachmentId,
        via: via(actor),
      });
      return { url, expiresAt: expiresAt.toISOString() };
    },
  };
}

export type MessageService = ReturnType<typeof createMessageService>;
