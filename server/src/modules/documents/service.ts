/** Case documents: uploading, versions, who may see them and downloading. */
import type {
  CaseDocument as DocumentDto,
  DocumentVisibility,
  DownloadLink,
  Paginated,
  UploadDocument,
} from '@casebridge/shared';
import mongoose, { type ClientSession, type Types } from 'mongoose';
import type { Storage } from '../../lib/storage/index.js';
import { AppError } from '../../middleware/errors.js';
import { audit } from '../audit/service.js';
import { randomToken } from '../auth/tokens.js';
import { forbidden, loadCase, type CaseActor, type StoredCase } from '../cases/access.js';
import { userNames } from '../cases/dto.js';
import { CaseEventModel } from '../cases/events.model.js';
import { recordEvent } from '../cases/timeline.service.js';
import { inspect } from './files.js';
import { CaseDocumentModel, type CaseDocument } from './model.js';

/** How long a download link works. */
export const DOWNLOAD_TTL_SECONDS = 60;

type Stored = CaseDocument & { _id: Types.ObjectId; createdAt: Date };
type FileFacts = Awaited<ReturnType<typeof inspect>> & { storageKey: string };

interface Page {
  page: number;
  limit: number;
}

export interface UploadedFile {
  buffer: Buffer;
  originalname: string;
}

const notFound = () => new AppError(404, 'NOT_FOUND', 'Document not found.');

function toDto(document: Stored, names: Map<string, string>): DocumentDto {
  return {
    id: document._id.toString(),
    groupId: document.groupId.toString(),
    caseId: document.caseId.toString(),
    version: document.version,
    folder: document.folder,
    fileName: document.fileName,
    mimeType: document.mimeType,
    size: document.size,
    visibility: document.visibility,
    uploadedByName: names.get(document.uploadedBy.toString()) ?? null,
    createdAt: document.createdAt.toISOString(),
  };
}

const dtoOf = async (document: Stored) => toDto(document, await userNames([document.uploadedBy]));

function record(actor: CaseActor, action: string, id: unknown, meta?: Record<string, unknown>) {
  return audit({
    action,
    entity: 'document',
    userId: actor.id,
    entityId: id as string,
    ip: actor.ip,
    meta,
  });
}

/** The timeline entry that tells the client a document is now theirs to see. */
function recordShared(session: ClientSession, document: Stored, actor: CaseActor) {
  return recordEvent(session, {
    caseId: document.caseId,
    type: 'document_shared',
    title: document.fileName,
    date: new Date(),
    visibleToClient: true,
    createdBy: actor.id,
    documentGroupId: document.groupId,
  });
}

/** A withdrawn document's name must leave the client's timeline too. */
function withdrawShared(session: ClientSession, groupId: Types.ObjectId) {
  return CaseEventModel.updateMany(
    { documentGroupId: groupId },
    { visibleToClient: false },
    { session },
  );
}

async function page(filter: object, sort: Record<string, 1 | -1>, { page, limit }: Page) {
  const [documents, total] = await Promise.all([
    CaseDocumentModel.find(filter)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    CaseDocumentModel.countDocuments(filter),
  ]);
  const names = await userNames(documents.map((document) => document.uploadedBy));
  return { items: documents.map((d) => toDto(d, names)), page, limit, total };
}

export function createDocumentService(deps: { storage: Storage }) {
  const { storage } = deps;

  /** The document and its case, if this person may reach them. */
  async function load(id: string, actor: CaseActor, options: { write?: boolean } = {}) {
    const document = await CaseDocumentModel.findById(id).lean();
    if (!document) throw notFound();
    const owner = await loadCase(document.caseId, actor, options);
    if (!document.isActive) throw notFound();
    return { document, owner };
  }

  /**
   * Stores the file, then writes its record. If the record cannot be written, the file is removed
   * again, so storage holds nothing the database does not know about.
   */
  async function keep<T>(
    owner: StoredCase,
    file: UploadedFile,
    write: (session: ClientSession, facts: FileFacts) => Promise<T>,
  ): Promise<T> {
    const facts = await inspect(file);
    const storageKey = `cases/${owner._id.toString()}/${randomToken()}`;
    await storage.put(storageKey, file.buffer, facts.mimeType);
    try {
      return await mongoose.connection.transaction((session) =>
        write(session, { ...facts, storageKey }),
      );
    } catch (error) {
      await storage.remove(storageKey);
      throw error;
    }
  }

  /**
   * The next version of the document in this group. Its folder and visibility stay as they are.
   * Null if the group has no current version, because the document was removed.
   */
  async function writeNextVersion(
    session: ClientSession,
    groupId: Types.ObjectId,
    facts: FileFacts,
    uploadedBy: string,
  ) {
    const current = await CaseDocumentModel.findOneAndUpdate(
      { groupId, isCurrent: true, isActive: true },
      { isCurrent: false },
      { session },
    ).lean();
    if (!current) return null;
    const next = new CaseDocumentModel({
      ...facts,
      caseId: current.caseId,
      groupId,
      version: current.version + 1,
      isCurrent: true,
      folder: current.folder,
      visibility: current.visibility,
      uploadedBy,
    });
    await next.save({ session });
    return next.toObject() as Stored;
  }

  return {
    /**
     * A file a client sends for their checklist. It is kept with the case's documents, for the
     * firm only: another client on the case must not see it unless the firm shares it. A file
     * sent again becomes the next version. The caller has checked access; `alsoWrite` runs in
     * the same transaction, so the file is kept only if the checklist records it.
     */
    async receive(
      owner: StoredCase,
      file: UploadedFile,
      previousGroupId: Types.ObjectId | null,
      actor: CaseActor,
      alsoWrite: (session: ClientSession, saved: Stored) => Promise<void>,
    ): Promise<void> {
      const saved = await keep(owner, file, async (session, facts) => {
        let stored = previousGroupId
          ? await writeNextVersion(session, previousGroupId, facts, actor.id)
          : null;
        if (!stored) {
          const document = new CaseDocumentModel({
            ...facts,
            caseId: owner._id,
            groupId: new mongoose.Types.ObjectId(),
            version: 1,
            isCurrent: true,
            folder: 'client_documents',
            visibility: 'internal',
            uploadedBy: actor.id,
          });
          await document.save({ session });
          stored = document.toObject();
        }
        await alsoWrite(session, stored);
        return stored;
      });
      const action = saved.version === 1 ? 'document.create' : 'document.version';
      await record(actor, action, saved._id, {
        caseId: owner._id.toString(),
        version: saved.version,
        via: 'portal',
      });
    },

    /** The current version of each document, by folder. */
    async list(caseId: string, query: Page, actor: CaseActor): Promise<Paginated<DocumentDto>> {
      const owner = await loadCase(caseId, actor);
      return page(
        { caseId: owner._id, isCurrent: true, isActive: true },
        { folder: 1, createdAt: -1 },
        query,
      );
    },

    async versions(id: string, query: Page, actor: CaseActor): Promise<Paginated<DocumentDto>> {
      const { document } = await load(id, actor);
      return page({ groupId: document.groupId }, { version: -1 }, query);
    },

    async upload(
      caseId: string,
      file: UploadedFile,
      input: UploadDocument,
      actor: CaseActor,
    ): Promise<DocumentDto> {
      const owner = await loadCase(caseId, actor, { write: true });
      const saved = await keep(owner, file, async (session, facts) => {
        const document = new CaseDocumentModel({
          ...facts,
          ...input,
          caseId: owner._id,
          groupId: new mongoose.Types.ObjectId(),
          version: 1,
          isCurrent: true,
          uploadedBy: actor.id,
        });
        await document.save({ session });
        const stored = document.toObject() as Stored;
        if (input.visibility === 'client') await recordShared(session, stored, actor);
        return stored;
      });
      await record(actor, 'document.create', saved._id, { caseId });
      return dtoOf(saved);
    },

    /** A newer file for the same document. Its folder and visibility stay as they are. */
    async addVersion(id: string, file: UploadedFile, actor: CaseActor): Promise<DocumentDto> {
      const { document, owner } = await load(id, actor, { write: true });
      const saved = await keep(owner, file, async (session, facts) => {
        const next = await writeNextVersion(session, document.groupId, facts, actor.id);
        if (!next) throw notFound();
        return next;
      });
      await record(actor, 'document.version', saved._id, { version: saved.version });
      return dtoOf(saved);
    },

    /** Shares every version with the case's clients, or withdraws them all. */
    async setVisibility(
      id: string,
      visibility: DocumentVisibility,
      actor: CaseActor,
    ): Promise<DocumentDto> {
      const { document } = await load(id, actor, { write: true });
      const current = await mongoose.connection.transaction(async (session) => {
        const before = await CaseDocumentModel.findOne({
          groupId: document.groupId,
          isCurrent: true,
        })
          .session(session)
          .lean();
        if (!before) throw notFound();
        await CaseDocumentModel.updateMany(
          { groupId: document.groupId },
          { visibility },
          { session },
        );
        if (visibility === 'internal') await withdrawShared(session, document.groupId);
        else if (before.visibility !== 'client') await recordShared(session, before, actor);
        return { ...before, visibility };
      });
      await record(actor, 'document.visibility', current._id, { visibility });
      return dtoOf(current);
    },

    /** Hides the whole document. The files are kept. */
    async deactivate(id: string, actor: CaseActor): Promise<void> {
      const { document } = await load(id, actor, { write: true });
      await mongoose.connection.transaction(async (session) => {
        await CaseDocumentModel.updateMany(
          { groupId: document.groupId },
          { isActive: false },
          { session },
        );
        await withdrawShared(session, document.groupId);
      });
      await record(actor, 'document.deactivate', document._id);
    },

    /**
     * A short-lived link, given only after the access check. A client may have one for the
     * current version of a shared document and nothing else. Issuing it counts as the download.
     */
    async downloadLink(id: string, actor: CaseActor): Promise<DownloadLink> {
      const { document } = await load(id, actor);
      const isClient = actor.role === 'client';
      if (isClient && (document.visibility !== 'client' || !document.isCurrent)) {
        throw forbidden();
      }
      const expiresAt = new Date(Date.now() + DOWNLOAD_TTL_SECONDS * 1000);
      const url = await storage.signedDownload(document.storageKey, {
        fileName: document.fileName,
        contentType: document.mimeType,
        ttlSeconds: DOWNLOAD_TTL_SECONDS,
      });
      await record(actor, 'document.download', document._id, {
        version: document.version,
        via: isClient ? 'portal' : 'team',
      });
      return { url, expiresAt: expiresAt.toISOString() };
    },
  };
}

export type DocumentService = ReturnType<typeof createDocumentService>;
