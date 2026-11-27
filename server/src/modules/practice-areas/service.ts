import type {
  AdminPracticeArea,
  CreatePracticeArea,
  Paginated,
  PublicPracticeArea,
  UpdatePracticeArea,
} from '@casebridge/shared';
import { isDuplicateKey } from '../../lib/duplicate.js';
import { resolveSlug } from '../../lib/slug.js';
import { AppError } from '../../middleware/errors.js';
import { audit } from '../audit/service.js';
import type { Actor } from '../users/service.js';
import { toAdminPracticeArea, toPublicPracticeArea } from './dto.js';
import { PracticeAreaModel } from './model.js';

const notFound = () => new AppError(404, 'NOT_FOUND', 'Practice area not found.');
const slugTaken = () => new AppError(409, 'SLUG_TAKEN', 'This web address is already in use.');

type Page = { page: number; limit: number };

const ORDER = { order: 1, 'name.en': 1 } as const;

async function page<T>(
  filter: Record<string, unknown>,
  { page, limit }: Page,
  toDto: (record: never) => T,
): Promise<Paginated<T>> {
  const [records, total] = await Promise.all([
    PracticeAreaModel.find(filter)
      .sort(ORDER)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    PracticeAreaModel.countDocuments(filter),
  ]);
  return { items: records.map((record) => toDto(record as never)), page, limit, total };
}

function record(actor: Actor, action: string, id: unknown, fields?: string[]) {
  return audit({
    action,
    entity: 'practiceArea',
    userId: actor.id,
    entityId: id as string,
    ip: actor.ip,
    meta: fields && { fields },
  });
}

export function createPracticeAreaService() {
  async function findOr404(id: string) {
    const area = await PracticeAreaModel.findById(id);
    if (!area) throw notFound();
    return area;
  }

  async function setActive(id: string, isActive: boolean, actor: Actor) {
    const area = await findOr404(id);
    area.isActive = isActive;
    await area.save();
    await record(actor, isActive ? 'practiceArea.reactivate' : 'practiceArea.deactivate', area._id);
    return toAdminPracticeArea(area);
  }

  return {
    listPublic: (query: Page): Promise<Paginated<PublicPracticeArea>> =>
      page({ isActive: true }, query, toPublicPracticeArea),

    async getPublic(slug: string): Promise<PublicPracticeArea> {
      const area = await PracticeAreaModel.findOne({ slug, isActive: true }).lean();
      if (!area) throw notFound();
      return toPublicPracticeArea(area);
    },

    listAdmin: (query: Page): Promise<Paginated<AdminPracticeArea>> =>
      page({}, query, toAdminPracticeArea),

    async create(input: CreatePracticeArea, actor: Actor): Promise<AdminPracticeArea> {
      const slug = resolveSlug(input.slug, input.name.en);
      try {
        const area = await PracticeAreaModel.create({ ...input, slug });
        await record(actor, 'practiceArea.create', area._id);
        return toAdminPracticeArea(area);
      } catch (error) {
        if (isDuplicateKey(error, 'slug')) throw slugTaken();
        throw error;
      }
    },

    async update(
      id: string,
      changes: UpdatePracticeArea,
      actor: Actor,
    ): Promise<AdminPracticeArea> {
      const area = await findOr404(id);
      area.set(changes);
      try {
        await area.save();
      } catch (error) {
        if (isDuplicateKey(error, 'slug')) throw slugTaken();
        throw error;
      }
      await record(actor, 'practiceArea.update', area._id, Object.keys(changes));
      return toAdminPracticeArea(area);
    },

    deactivate: (id: string, actor: Actor) => setActive(id, false, actor),
    reactivate: (id: string, actor: Actor) => setActive(id, true, actor),
  };
}

export type PracticeAreaService = ReturnType<typeof createPracticeAreaService>;
