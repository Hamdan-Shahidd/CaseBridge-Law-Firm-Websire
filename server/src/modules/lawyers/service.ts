import type {
  AdminLawyerProfile,
  CreateLawyerProfile,
  ListPublicLawyersQuery,
  Paginated,
  PublicLawyer,
  PublicLawyerSummary,
  UpdateLawyerProfile,
} from '@casebridge/shared';
import mongoose from 'mongoose';
import { isDuplicateKey } from '../../lib/duplicate.js';
import { resolveSlug } from '../../lib/slug.js';
import { AppError } from '../../middleware/errors.js';
import { audit } from '../audit/service.js';
import { PracticeAreaModel } from '../practice-areas/model.js';
import { UserModel } from '../users/model.js';
import type { Actor } from '../users/service.js';
import { toAdminProfile, toPublicLawyer, toPublicSummary } from './dto.js';
import { LawyerProfileModel } from './model.js';

const notFound = () => new AppError(404, 'NOT_FOUND', 'Lawyer profile not found.');

const cityKey = (city: string) => city.trim().toLowerCase();

function record(actor: Actor, action: string, id: unknown, fields?: string[]) {
  return audit({
    action,
    entity: 'lawyerProfile',
    userId: actor.id,
    entityId: id as string,
    ip: actor.ip,
    meta: fields && { fields },
  });
}

/** Names of the lawyers whose accounts are active. Only these appear on the public site. */
async function activeLawyerNames(): Promise<Map<string, string>> {
  const users = await UserModel.find({ role: 'lawyer', isActive: true }, { name: 1 }).lean();
  return new Map(users.map((user) => [user._id.toString(), user.name]));
}

const activeAreas = () =>
  PracticeAreaModel.find({ isActive: true }).sort({ order: 1, 'name.en': 1 }).lean();

function duplicate(error: unknown): never {
  if (isDuplicateKey(error, 'slug')) {
    throw new AppError(409, 'SLUG_TAKEN', 'This web address is already in use.');
  }
  if (isDuplicateKey(error, 'userId')) {
    throw new AppError(409, 'PROFILE_EXISTS', 'This lawyer already has a profile.');
  }
  throw error;
}

async function assertAreasExist(ids: string[]): Promise<void> {
  const unique = [...new Set(ids)];
  const found = await PracticeAreaModel.countDocuments({ _id: mongoose.trusted({ $in: unique }) });
  if (found !== unique.length) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request', [
      { path: 'body.practiceAreaIds', message: 'validation.required' },
    ]);
  }
}

export function createLawyerService() {
  async function findOr404(id: string) {
    const profile = await LawyerProfileModel.findById(id);
    if (!profile) throw notFound();
    return profile;
  }

  async function userOf(userId: unknown) {
    const user = await UserModel.findById(userId, { name: 1, isActive: 1, role: 1 }).lean();
    return user ?? undefined;
  }

  async function setPublished(id: string, isPublished: boolean, actor: Actor) {
    const profile = await findOr404(id);
    profile.isPublished = isPublished;
    await profile.save();
    await record(
      actor,
      isPublished ? 'lawyerProfile.publish' : 'lawyerProfile.unpublish',
      profile._id,
    );
    return toAdminProfile(profile, await userOf(profile.userId));
  }

  return {
    async listPublic(query: ListPublicLawyersQuery): Promise<Paginated<PublicLawyerSummary>> {
      const { page, limit } = query;
      const empty = { items: [], page, limit, total: 0 };
      const [names, areas] = await Promise.all([activeLawyerNames(), activeAreas()]);

      let areaId: string | undefined;
      if (query.area) {
        areaId = areas.find((area) => area.slug === query.area)?._id.toString();
        if (!areaId) return empty;
      }

      const profiles = await LawyerProfileModel.find({
        isPublished: true,
        userId: mongoose.trusted({ $in: [...names.keys()] }),
        ...(areaId && { practiceAreaIds: areaId }),
        ...(query.city && { cityKey: cityKey(query.city) }),
      }).lean();

      // A firm has a handful of lawyers, so sort by name here: a neutral order with no ranking.
      const sorted = profiles
        .map((profile) => ({ profile, name: names.get(profile.userId.toString()) ?? '' }))
        .sort((a, b) => a.name.localeCompare(b.name, 'en'));
      return {
        items: sorted
          .slice((page - 1) * limit, page * limit)
          .map(({ profile, name }) => toPublicSummary(profile, name, areas)),
        page,
        limit,
        total: sorted.length,
      };
    },

    async getPublic(slug: string): Promise<PublicLawyer> {
      const profile = await LawyerProfileModel.findOne({ slug, isPublished: true }).lean();
      if (!profile) throw notFound();
      const user = await userOf(profile.userId);
      if (!user?.isActive || user.role !== 'lawyer') throw notFound();
      return toPublicLawyer(profile, user.name, await activeAreas());
    },

    /** Cities that have at least one visible lawyer, for the directory filter. */
    async listCities(): Promise<string[]> {
      const names = await activeLawyerNames();
      const profiles = await LawyerProfileModel.find(
        { isPublished: true, userId: mongoose.trusted({ $in: [...names.keys()] }) },
        { city: 1, cityKey: 1 },
      ).lean();
      const byKey = new Map(profiles.map((profile) => [profile.cityKey, profile.city]));
      return [...byKey.values()].sort((a, b) => a.localeCompare(b, 'en'));
    },

    async listAdmin({ page, limit }: { page: number; limit: number }) {
      const [profiles, total] = await Promise.all([
        LawyerProfileModel.find()
          .sort({ createdAt: 1, _id: 1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        LawyerProfileModel.countDocuments(),
      ]);
      const users = await UserModel.find(
        { _id: mongoose.trusted({ $in: profiles.map((profile) => profile.userId) }) },
        { name: 1, isActive: 1 },
      ).lean();
      const byId = new Map(users.map((user) => [user._id.toString(), user]));
      return {
        items: profiles.map((p) => toAdminProfile(p, byId.get(p.userId.toString()))),
        page,
        limit,
        total,
      } satisfies Paginated<AdminLawyerProfile>;
    },

    async create(input: CreateLawyerProfile, actor: Actor): Promise<AdminLawyerProfile> {
      const user = await userOf(input.userId);
      if (!user || user.role !== 'lawyer') {
        throw new AppError(409, 'NOT_A_LAWYER', 'Choose a user with the Lawyer role.');
      }
      await assertAreasExist(input.practiceAreaIds);
      const slug = resolveSlug(input.slug, user.name);
      try {
        const profile = await LawyerProfileModel.create({
          ...input,
          slug,
          cityKey: cityKey(input.city),
        });
        await record(actor, 'lawyerProfile.create', profile._id);
        return toAdminProfile(profile, user);
      } catch (error) {
        return duplicate(error);
      }
    },

    async update(
      id: string,
      changes: UpdateLawyerProfile,
      actor: Actor,
    ): Promise<AdminLawyerProfile> {
      const profile = await findOr404(id);
      if (changes.practiceAreaIds) await assertAreasExist(changes.practiceAreaIds);
      profile.set(changes);
      if (changes.city !== undefined) profile.cityKey = cityKey(changes.city);
      try {
        await profile.save();
      } catch (error) {
        duplicate(error);
      }
      await record(actor, 'lawyerProfile.update', profile._id, Object.keys(changes));
      return toAdminProfile(profile, await userOf(profile.userId));
    },

    publish: (id: string, actor: Actor) => setPublished(id, true, actor),
    unpublish: (id: string, actor: Actor) => setPublished(id, false, actor),
  };
}

export type LawyerService = ReturnType<typeof createLawyerService>;
