/** The document checklist: asking, uploading and reviewing. */
import {
  CHECKLIST_ERRORS,
  type CreateDocumentRequest,
  type DocumentRequest,
  type Paginated,
  type PortalDocumentRequest,
  type ReviewChecklistItem,
} from '@casebridge/shared';
import mongoose, { type QueryFilter, type Types } from 'mongoose';
import type { Env } from '../../config/env.js';
import { karachiDate } from '../../lib/time.js';
import { AppError } from '../../middleware/errors.js';
import { audit } from '../audit/service.js';
import { clientIdsOf, forbidden, loadCase, type CaseActor } from '../cases/access.js';
import { recordCase } from '../cases/record.js';
import { ClientModel } from '../clients/model.js';
import { CaseDocumentModel } from '../documents/model.js';
import type { DocumentService, UploadedFile } from '../documents/service.js';
import type { Notifier } from '../notify/notifier.js';
import { UserModel } from '../users/model.js';
import { toPortalRequests, toTeamRequests } from './dto.js';
import {
  DocumentRequestModel,
  type ChecklistItemRecord,
  type DocumentRequestRecord,
} from './model.js';
import { createChecklistNotices } from './notices.js';

interface Page {
  page: number;
  limit: number;
}

const notFound = () => new AppError(404, 'NOT_FOUND', 'Request not found.');
const changed = () =>
  new AppError(409, CHECKLIST_ERRORS.changed, 'This item has changed. Look at it again.');

function record(actor: CaseActor, action: string, id: unknown, meta: Record<string, unknown>) {
  return audit({
    action,
    entity: 'documentRequest',
    userId: actor.id,
    entityId: id as string,
    ip: actor.ip,
    meta,
  });
}

/**
 * Matches the request only while the item is as it was read, so two people cannot both change it:
 * the second finds nothing to update.
 */
const unchanged = (requestId: Types.ObjectId, item: ChecklistItemRecord) => ({
  _id: requestId,
  items: mongoose.trusted({
    $elemMatch: {
      _id: item._id,
      status: item.status,
      documentId: item.documentId ?? null,
      withdrawnAt: null,
    },
  }),
});

const load = (id: unknown) => DocumentRequestModel.findById(id).lean<DocumentRequestRecord>();

async function findItem(requestId: string, itemId: string) {
  const request = await load(requestId);
  if (!request) throw notFound();
  const item = request.items.find((i) => i._id.toString() === itemId && !i.withdrawnAt);
  return { request, item };
}

async function readPage(filter: QueryFilter<unknown>, { page, limit }: Page) {
  const [requests, total] = await Promise.all([
    DocumentRequestModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean<DocumentRequestRecord[]>(),
    DocumentRequestModel.countDocuments(filter),
  ]);
  return { requests, paging: { page, limit, total } };
}

/** The new values for a review, or 409 if the item is not as the reviewer saw it. */
async function verdict(
  item: ChecklistItemRecord,
  input: Exclude<ReviewChecklistItem, { action: 'withdraw' }>,
  reviewerId: string,
) {
  const exists = item.documentId
    ? await CaseDocumentModel.exists({ _id: item.documentId, isActive: true })
    : null;
  const current = exists ? (item.documentId?.toString() ?? null) : null;
  const accept = input.action === 'accept';
  if (accept && item.status === 'submitted' && !current) {
    throw new AppError(409, CHECKLIST_ERRORS.fileMissing, 'The file is no longer there.');
  }
  const allowed = accept ? ['submitted'] : ['submitted', 'accepted'];
  // Only what the reviewer saw may be judged: the same file, or the same lack of one.
  if (!allowed.includes(item.status) || input.documentId !== current) throw changed();
  return {
    'items.$.status': accept ? 'accepted' : 'rejected',
    'items.$.rejectReason': input.action === 'reject' ? input.reason : null,
    'items.$.reviewedAt': new Date(),
    'items.$.reviewedBy': reviewerId,
  };
}

export function createChecklistService(deps: {
  env: Env;
  notifier: Notifier;
  documents: DocumentService;
}) {
  const { notifier, documents } = deps;
  const notices = createChecklistNotices(deps);

  async function teamDto(id: Types.ObjectId): Promise<DocumentRequest> {
    const stored = await load(id);
    const [dto] = await toTeamRequests(stored ? [stored] : []);
    if (!dto) throw notFound();
    return dto;
  }

  /** The client must be on the case, and able to sign in. */
  async function checkClient(onCase: Types.ObjectId[], clientId: string) {
    const listed = onCase.some((id) => id.toString() === clientId);
    const client = listed ? await ClientModel.findById(clientId).lean() : null;
    const user =
      client && client.isActive !== false
        ? await UserModel.exists({ _id: client.userId, isActive: true })
        : null;
    if (!user) {
      throw new AppError(400, CHECKLIST_ERRORS.noClient, 'Choose a client of this case.');
    }
  }

  return {
    async list(caseId: string, query: Page, actor: CaseActor): Promise<Paginated<DocumentRequest>> {
      const owner = await loadCase(caseId, actor);
      await recordCase(actor, 'case.checklist.view', owner._id);
      const filter = { caseId: owner._id, 'items.withdrawnAt': null };
      const { requests, paging } = await readPage(filter, query);
      return { items: await toTeamRequests(requests), ...paging };
    },

    async create(
      caseId: string,
      input: CreateDocumentRequest,
      actor: CaseActor,
    ): Promise<DocumentRequest> {
      const owner = await loadCase(caseId, actor, { write: true });
      if (owner.status === 'closed') {
        throw new AppError(409, CHECKLIST_ERRORS.caseClosed, 'This case is closed.');
      }
      if (input.dueDate && input.dueDate < karachiDate(new Date())) {
        throw new AppError(400, CHECKLIST_ERRORS.datePast, 'The date is in the past.');
      }
      await checkClient(owner.clientIds, input.clientId);

      const emails: Types.ObjectId[] = [];
      const id = await mongoose.connection.transaction(async (session) => {
        // The transaction may be retried, and a retry starts again.
        emails.length = 0;
        const request = new DocumentRequestModel({
          ...input,
          caseId: owner._id,
          createdBy: actor.id,
        });
        await request.save({ session });
        const stored = request.toObject() as DocumentRequestRecord;
        emails.push(...(await notices.requested(owner, stored, session)));
        return request._id;
      });
      notifier.flush(emails);
      await record(actor, 'documentRequest.create', id, { caseId, items: input.items.length });
      return teamDto(id);
    },

    /** Accepts an item, sends it back with a reason, or withdraws it. */
    async review(
      requestId: string,
      itemId: string,
      input: ReviewChecklistItem,
      actor: CaseActor,
    ): Promise<DocumentRequest | null> {
      const { request, item } = await findItem(requestId, itemId);
      const owner = await loadCase(request.caseId, actor, { write: true });
      if (!item) throw notFound();
      const change =
        input.action === 'withdraw'
          ? { 'items.$.withdrawnAt': new Date() }
          : await verdict(item, input, actor.id);

      const emails: Types.ObjectId[] = [];
      await mongoose.connection.transaction(async (session) => {
        emails.length = 0;
        const result = await DocumentRequestModel.updateOne(
          unchanged(request._id, item),
          { $set: change },
          { session },
        );
        if (result.matchedCount === 0) throw changed();
        if (input.action !== 'reject') return;
        const rejected = { label: item.label, reason: input.reason };
        emails.push(...(await notices.rejected(owner, request.clientId, rejected, session)));
      });
      notifier.flush(emails);
      await record(actor, `documentRequest.${input.action}`, request._id, {
        caseId: owner._id.toString(),
        itemId,
      });
      // The last item of a request may just have been withdrawn.
      const left = { _id: request._id, 'items.withdrawnAt': null };
      return (await DocumentRequestModel.exists(left)) ? teamDto(request._id) : null;
    },

    /** What the signed-in client has been asked for on this case. */
    async portalList(
      caseId: string,
      query: Page,
      actor: CaseActor,
    ): Promise<Paginated<PortalDocumentRequest>> {
      const owner = await loadCase(caseId, actor);
      await recordCase(actor, 'case.checklist.view', owner._id, { via: 'portal' });
      const filter = {
        caseId: owner._id,
        clientId: mongoose.trusted({ $in: await clientIdsOf(actor.id) }),
        'items.withdrawnAt': null,
      };
      const { requests, paging } = await readPage(filter, query);
      return { items: await toPortalRequests(requests), ...paging };
    },

    /** The client's file for one item. Sending another replaces it, until the firm accepts. */
    async submit(
      requestId: string,
      itemId: string,
      file: UploadedFile,
      actor: CaseActor,
    ): Promise<PortalDocumentRequest> {
      const { request, item } = await findItem(requestId, itemId);
      const owner = await loadCase(request.caseId, actor, { write: true });
      // Another client on the same case may not answer, or see, this request.
      const mine = await clientIdsOf(actor.id);
      if (!mine.some((id) => id.equals(request.clientId))) throw forbidden();
      if (!item) throw notFound();
      if (item.status === 'accepted') {
        throw new AppError(409, CHECKLIST_ERRORS.accepted, 'This item is already accepted.');
      }

      const previous = item.documentGroupId ?? null;
      await documents.receive(owner, file, previous, actor, async (session, saved) => {
        const sent = {
          'items.$.status': 'submitted',
          'items.$.documentGroupId': saved.groupId,
          'items.$.documentId': saved._id,
          'items.$.rejectReason': null,
          'items.$.submittedAt': new Date(),
          'items.$.reviewedAt': null,
          'items.$.reviewedBy': null,
        };
        const result = await DocumentRequestModel.updateOne(
          unchanged(request._id, item),
          { $set: sent },
          { session },
        );
        if (result.matchedCount === 0) throw changed();
      });
      await record(actor, 'documentRequest.submit', request._id, {
        caseId: owner._id.toString(),
        itemId,
        via: 'portal',
      });
      const stored = await load(request._id);
      const [dto] = await toPortalRequests(stored ? [stored] : []);
      if (!dto) throw notFound();
      return dto;
    },
  };
}

export type ChecklistService = ReturnType<typeof createChecklistService>;
