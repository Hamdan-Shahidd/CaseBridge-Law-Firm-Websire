/**
 * First drafts of case documents. Express gathers the case facts, the AI service fills a template,
 * and a Lawyer edits and approves. Only an approved draft can become a document the client sees.
 */
import {
  DRAFT_ERRORS,
  type CreateDraft,
  type Draft as DraftDto,
  type DraftSummary,
  type DraftTemplate,
  type Paginated,
  type TiptapDoc,
  type UpdateDraft,
} from '@casebridge/shared';
import mongoose, { type Types } from 'mongoose';
import { karachiDate } from '../../lib/time.js';
import { AppError } from '../../middleware/errors.js';
import { AiUnavailableError, type AiClient } from '../ai/client.js';
import { audit } from '../audit/service.js';
import { loadCase, type CaseActor } from '../cases/access.js';
import { ClientModel } from '../clients/model.js';
import { cleanFileName } from '../documents/files.js';
import type { DocumentService } from '../documents/service.js';
import { IntakeModel } from '../intakes/model.js';
import { readSettings } from '../settings/model.js';
import { UserModel } from '../users/model.js';
import { DraftModel, type Draft } from './model.js';
import { docToDocx, sectionsToDoc } from './tiptap.js';

type Stored = Draft & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };
/** A draft listed without its text. */
type Row = Omit<Stored, 'content'>;

export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const LABELS: Record<DraftTemplate, string> = {
  legal_notice: 'Legal notice',
  affidavit: 'Affidavit',
  wakalatnama: 'Wakalatnama',
  fee_agreement: 'Fee agreement',
};

const notFound = () => new AppError(404, 'NOT_FOUND', 'Draft not found.');

async function names(ids: (Types.ObjectId | null | undefined)[]): Promise<Map<string, string>> {
  const wanted = ids.filter((id): id is Types.ObjectId => Boolean(id));
  const users = await UserModel.find(
    { _id: mongoose.trusted({ $in: wanted }) },
    { name: 1 },
  ).lean();
  return new Map(users.map((user) => [user._id.toString(), user.name]));
}

function summary(draft: Row, people: Map<string, string>): DraftSummary {
  return {
    id: draft._id.toString(),
    caseId: draft.caseId.toString(),
    template: draft.template,
    title: draft.title,
    status: draft.status,
    aiText: draft.aiText,
    placeholders: draft.placeholders,
    createdAt: draft.createdAt.toISOString(),
    updatedAt: draft.updatedAt.toISOString(),
    approvedAt: draft.approvedAt?.toISOString() ?? null,
    approvedByName: draft.approvedBy ? (people.get(draft.approvedBy.toString()) ?? null) : null,
    shared: Boolean(draft.sharedDocumentId),
  };
}

async function toDto(draft: Stored): Promise<DraftDto> {
  const people = await names([draft.approvedBy]);
  return { ...summary(draft, people), content: draft.content as TiptapDoc };
}

function record(actor: CaseActor, action: string, id: unknown, meta?: Record<string, unknown>) {
  return audit({
    action,
    entity: 'draft',
    userId: actor.id,
    entityId: id as string,
    ip: actor.ip,
    meta,
  });
}

export function createDraftService(deps: { ai: AiClient; documents: DocumentService }) {
  /** The draft, if its case is one this Lawyer may reach. */
  async function load(id: string, actor: CaseActor, options: { write?: boolean } = {}) {
    const draft = await DraftModel.findOne({ _id: id, isActive: true }).lean();
    if (!draft) throw notFound();
    const owner = await loadCase(draft.caseId, actor, options);
    return { draft: draft as Stored, owner };
  }

  async function fileFor(draft: Stored) {
    const buffer = await docToDocx(draft.content as TiptapDoc, {
      title: draft.title,
      approved: draft.status === 'approved',
    });
    return { buffer, fileName: `${cleanFileName(draft.title) || 'Draft'}.docx` };
  }

  return {
    async list(caseId: string, query: { page: number; limit: number }, actor: CaseActor) {
      const owner = await loadCase(caseId, actor);
      const filter = { caseId: owner._id, isActive: true };
      const [items, total] = await Promise.all([
        DraftModel.find(filter, { content: 0 })
          .sort({ createdAt: -1 })
          .skip((query.page - 1) * query.limit)
          .limit(query.limit)
          .lean(),
        DraftModel.countDocuments(filter),
      ]);
      const people = await names(items.map((draft) => draft.approvedBy));
      return {
        items: items.map((draft) => summary(draft as Row, people)),
        page: query.page,
        limit: query.limit,
        total,
      } satisfies Paginated<DraftSummary>;
    },

    async create(caseId: string, input: CreateDraft, actor: CaseActor): Promise<DraftDto> {
      const owner = await loadCase(caseId, actor, { write: true });
      const [settings, clients, lawyer, intake] = await Promise.all([
        readSettings(),
        ClientModel.find({ _id: mongoose.trusted({ $in: owner.clientIds }) }, { name: 1 }).lean(),
        UserModel.findById(actor.id, { name: 1 }).lean(),
        owner.intakeId ? IntakeModel.findById(owner.intakeId, { facts: 1 }).lean() : null,
      ]);

      let answer;
      try {
        answer = await deps.ai.draft({
          template: input.template,
          context: {
            firmName: settings.name,
            firmAddress: settings.address ?? '',
            caseNumber: owner.caseNumber,
            caseTitle: owner.title,
            caseType: owner.type,
            court: owner.court ?? '',
            clientName: clients.map((client) => client.name).join(' and '),
            opposingParties: owner.opposingParties.map((party) => party.name),
            lawyerName: lawyer?.name ?? '',
            // The case record has no narrative of its own: the intake's facts, then the Lawyer's.
            summary: [intake?.facts, input.facts].filter(Boolean).join('\n\n'),
            today: karachiDate(new Date()),
          },
        });
      } catch (error) {
        if (error instanceof AiUnavailableError) {
          throw new AppError(503, DRAFT_ERRORS.unavailable, 'Drafting is not available right now.');
        }
        throw error;
      }

      const title = `${LABELS[input.template]} - ${owner.caseNumber}`;
      const created = await DraftModel.create({
        caseId: owner._id,
        template: input.template,
        title,
        content: sectionsToDoc(answer.sections),
        status: 'needs_review',
        aiText: answer.aiText,
        placeholders: answer.placeholders,
        provider: answer.usage.provider,
        model: answer.usage.model ?? null,
        inputTokens: answer.usage.inputTokens,
        outputTokens: answer.usage.outputTokens,
        createdBy: actor.id,
      });
      await record(actor, 'draft.create', created._id, {
        template: input.template,
        aiText: answer.aiText,
      });
      return toDto(created.toObject());
    },

    async get(id: string, actor: CaseActor): Promise<DraftDto> {
      const { draft } = await load(id, actor);
      await record(actor, 'draft.view', draft._id);
      return toDto(draft);
    },

    /** Any edit puts the draft back to needing review, whoever approved it before. */
    async update(id: string, input: UpdateDraft, actor: CaseActor): Promise<DraftDto> {
      await load(id, actor, { write: true });
      const draft = await DraftModel.findByIdAndUpdate(
        id,
        { ...input, status: 'needs_review', approvedBy: null, approvedAt: null },
        { returnDocument: 'after' },
      ).lean();
      if (!draft) throw notFound();
      await record(actor, 'draft.update', draft._id, { fields: Object.keys(input) });
      return toDto(draft);
    },

    async approve(id: string, actor: CaseActor): Promise<DraftDto> {
      await load(id, actor, { write: true });
      const draft = await DraftModel.findByIdAndUpdate(
        id,
        { status: 'approved', approvedBy: actor.id, approvedAt: new Date() },
        { returnDocument: 'after' },
      ).lean();
      if (!draft) throw notFound();
      await record(actor, 'draft.approve', draft._id);
      return toDto(draft);
    },

    async download(id: string, actor: CaseActor) {
      const { draft } = await load(id, actor);
      await record(actor, 'draft.download', draft._id);
      return fileFor(draft);
    },

    /** Puts the approved text in the client's documents, as a new version if shared before. */
    async share(id: string, actor: CaseActor): Promise<DraftDto> {
      const { draft, owner } = await load(id, actor, { write: true });
      if (draft.status !== 'approved') {
        throw new AppError(
          409,
          DRAFT_ERRORS.notApproved,
          'A Lawyer must approve this draft before it is shared.',
        );
      }
      const { buffer, fileName } = await fileFor(draft);
      const file = { buffer, originalname: fileName };
      const document = draft.sharedDocumentId
        ? await deps.documents
            .addVersion(draft.sharedDocumentId.toString(), file, actor)
            .catch(() => null)
        : null;
      const shared =
        document ??
        (await deps.documents.upload(
          owner._id.toString(),
          file,
          { folder: 'pleadings', visibility: 'client' },
          actor,
        ));
      const updated = await DraftModel.findByIdAndUpdate(
        id,
        { sharedDocumentId: shared.id },
        { returnDocument: 'after' },
      ).lean();
      if (!updated) throw notFound();
      await record(actor, 'draft.share', draft._id, { documentId: shared.id });
      return toDto(updated);
    },
  };
}

export type DraftService = ReturnType<typeof createDraftService>;
