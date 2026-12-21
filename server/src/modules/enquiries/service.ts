import type {
  CreateEnquiry,
  Enquiry as EnquiryDto,
  ListEnquiriesQuery,
  Paginated,
  UpdateEnquiry,
} from '@casebridge/shared';
import type { Types } from 'mongoose';
import type { Env } from '../../config/env.js';
import { AppError } from '../../middleware/errors.js';
import { audit } from '../audit/service.js';
import { emitAutomationEvent } from '../automation/events.js';
import type { Actor } from '../users/service.js';
import { EnquiryModel, type Enquiry } from './model.js';

type Stored = Enquiry & { _id: Types.ObjectId; createdAt: Date };

const notFound = () => new AppError(404, 'NOT_FOUND', 'Enquiry not found.');

function toDto(enquiry: Stored): EnquiryDto {
  return {
    id: enquiry._id.toString(),
    type: enquiry.type,
    name: enquiry.name,
    email: enquiry.email,
    phone: enquiry.phone ?? null,
    message: enquiry.message,
    source: enquiry.source,
    status: enquiry.status,
    createdAt: enquiry.createdAt.toISOString(),
  };
}

function record(actor: Actor, action: string, id: unknown) {
  return audit({
    action,
    entity: 'enquiry',
    userId: actor.id,
    entityId: id as string,
    ip: actor.ip,
  });
}

/** `env` is optional: without it (or without n8n set up) nothing is sent to n8n. */
export function createEnquiryService(env?: Env) {
  return {
    /** From the public form. Nothing about the saved record is sent back to the visitor. */
    async submit(input: CreateEnquiry, actor: Actor): Promise<void> {
      const enquiry = await EnquiryModel.create({ ...input, source: 'form' });
      await record(actor, 'enquiry.create', enquiry._id);
      // Never throws: the enquiry is saved whatever n8n does.
      if (env) {
        await emitAutomationEvent(env, 'enquiry.created', enquiry._id);
        if (env.AUTOMATION_WHATSAPP_TO)
          await emitAutomationEvent(env, 'enquiry.whatsapp', enquiry._id);
      }
    },

    async list(query: ListEnquiriesQuery): Promise<Paginated<EnquiryDto>> {
      const filter = {
        ...(query.status && { status: query.status }),
        ...(query.type && { type: query.type }),
      };
      const [items, total] = await Promise.all([
        EnquiryModel.find(filter)
          .sort({ createdAt: -1, _id: -1 })
          .skip((query.page - 1) * query.limit)
          .limit(query.limit)
          .lean(),
        EnquiryModel.countDocuments(filter),
      ]);
      return { items: items.map(toDto), page: query.page, limit: query.limit, total };
    },

    async get(id: string, actor: Actor): Promise<EnquiryDto> {
      const enquiry = await EnquiryModel.findById(id).lean();
      if (!enquiry) throw notFound();
      await record(actor, 'enquiry.view', enquiry._id);
      return toDto(enquiry);
    },

    async update(id: string, { status }: UpdateEnquiry, actor: Actor): Promise<EnquiryDto> {
      const enquiry = await EnquiryModel.findByIdAndUpdate(
        id,
        { status },
        { returnDocument: 'after' },
      ).lean();
      if (!enquiry) throw notFound();
      await record(actor, 'enquiry.update', enquiry._id);
      return toDto(enquiry);
    },
  };
}

export type EnquiryService = ReturnType<typeof createEnquiryService>;
