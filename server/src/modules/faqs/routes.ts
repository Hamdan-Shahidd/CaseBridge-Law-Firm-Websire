import {
  faqInputSchema,
  faqParamsSchema,
  listFaqsQuerySchema,
  updateFaqSchema,
  type CreateFaq,
  type Faq as FaqDto,
  type ListFaqsQuery,
  type Paginated,
  type UpdateFaq,
} from '@casebridge/shared';
import type { RequestHandler } from 'express';
import type { Types } from 'mongoose';
import { validated } from '../../http/request-info.js';
import { actorOf, idOf, send } from '../../http/respond.js';
import { route, type RouteDefinition } from '../../http/routes.js';
import { AppError } from '../../middleware/errors.js';
import { validate } from '../../middleware/validate.js';
import { audit } from '../audit/service.js';
import { FaqModel, type Faq } from './model.js';

type Stored = Faq & { _id: Types.ObjectId; updatedAt: Date };

const notFound = () => new AppError(404, 'NOT_FOUND', 'Question not found.');

function toDto(faq: Stored): FaqDto {
  return {
    id: faq._id.toString(),
    question: faq.question,
    answer: faq.answer,
    order: faq.order,
    isActive: faq.isActive,
    updatedAt: faq.updatedAt.toISOString(),
  };
}

/** The questions the chatbot may answer from, in the order the Admin set. */
export async function activeFaqs(): Promise<Pick<Faq, 'question' | 'answer'>[]> {
  return FaqModel.find({ isActive: true }, { question: 1, answer: 1 })
    .sort({ order: 1, createdAt: 1 })
    .limit(60)
    .lean();
}

export function faqRoutes(): RouteDefinition[] {
  const admin = { permission: 'admin.content' } as const;
  const base = '/api/v1/admin/faqs';

  const list: RequestHandler = async (_req, res) => {
    const { page, limit } = validated<ListFaqsQuery>(res.locals, 'query');
    const [items, total] = await Promise.all([
      FaqModel.find({})
        .sort({ order: 1, createdAt: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      FaqModel.countDocuments({}),
    ]);
    send(res, { items: items.map(toDto), page, limit, total } satisfies Paginated<FaqDto>);
  };

  const create: RequestHandler = async (req, res) => {
    const faq = await FaqModel.create(validated<CreateFaq>(res.locals, 'body'));
    const actor = actorOf(req, res);
    await audit({
      action: 'faq.create',
      entity: 'faq',
      entityId: faq._id,
      userId: actor.id,
      ip: actor.ip,
    });
    send(res, { faq: toDto(faq.toObject() as Stored) }, 201);
  };

  const update: RequestHandler = async (req, res) => {
    const faq = await FaqModel.findByIdAndUpdate(
      idOf(res),
      validated<UpdateFaq>(res.locals, 'body'),
      {
        returnDocument: 'after',
      },
    ).lean();
    if (!faq) throw notFound();
    const actor = actorOf(req, res);
    await audit({
      action: 'faq.update',
      entity: 'faq',
      entityId: faq._id,
      userId: actor.id,
      ip: actor.ip,
    });
    send(res, { faq: toDto(faq as Stored) });
  };

  return [
    route('get', base, admin, validate({ query: listFaqsQuerySchema }), list),
    route('post', base, admin, validate({ body: faqInputSchema }), create),
    route(
      'patch',
      `${base}/:id`,
      admin,
      validate({ params: faqParamsSchema, body: updateFaqSchema }),
      update,
    ),
  ];
}
