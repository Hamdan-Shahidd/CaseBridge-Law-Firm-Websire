import {
  can,
  type AdminArticle,
  type CreateArticle,
  type ListAdminArticlesQuery,
  type Paginated,
  type PublicArticle,
  type PublicArticleSummary,
  type Role,
  type UpdateArticle,
} from '@casebridge/shared';
import mongoose from 'mongoose';
import { isDuplicateKey } from '../../lib/duplicate.js';
import { resolveSlug } from '../../lib/slug.js';
import { AppError } from '../../middleware/errors.js';
import { audit } from '../audit/service.js';
import { UserModel } from '../users/model.js';
import type { Actor } from '../users/service.js';
import { toAdminArticle, toPublicArticle, toPublicSummary } from './dto.js';
import { ArticleModel } from './model.js';

/** The acting user's role, for the rule that only publishers may change a published article. */
export type ArticleActor = Actor & { role: Role };

const notFound = () => new AppError(404, 'NOT_FOUND', 'Article not found.');
const slugTaken = () => new AppError(409, 'SLUG_TAKEN', 'This web address is already in use.');

function record(actor: Actor, action: string, id: unknown, fields?: string[]) {
  return audit({
    action,
    entity: 'article',
    userId: actor.id,
    entityId: id as string,
    ip: actor.ip,
    meta: fields && { fields },
  });
}

async function authorNames(ids: unknown[]): Promise<Map<string, string>> {
  const users = await UserModel.find(
    { _id: mongoose.trusted({ $in: ids.filter(Boolean) }) },
    { name: 1 },
  ).lean();
  return new Map(users.map((user) => [user._id.toString(), user.name]));
}

export function createArticleService() {
  async function findOr404(id: string) {
    const article = await ArticleModel.findById(id);
    if (!article) throw notFound();
    return article;
  }

  async function adminDto(article: NonNullable<Awaited<ReturnType<typeof findOr404>>>) {
    const names = await authorNames([article.authorId]);
    return toAdminArticle(article, names.get(String(article.authorId)) ?? null);
  }

  return {
    async listPublic({
      page,
      limit,
    }: {
      page: number;
      limit: number;
    }): Promise<Paginated<PublicArticleSummary>> {
      const filter = { status: 'published' as const };
      const [articles, total] = await Promise.all([
        ArticleModel.find(filter)
          .sort({ publishedAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        ArticleModel.countDocuments(filter),
      ]);
      return { items: articles.map(toPublicSummary), page, limit, total };
    },

    async getPublic(slug: string): Promise<PublicArticle> {
      const article = await ArticleModel.findOne({ slug, status: 'published' }).lean();
      if (!article) throw notFound();
      return toPublicArticle(article);
    },

    async listAdmin(query: ListAdminArticlesQuery): Promise<Paginated<AdminArticle>> {
      const filter = query.status ? { status: query.status } : {};
      const [articles, total] = await Promise.all([
        ArticleModel.find(filter)
          .sort({ updatedAt: -1, _id: -1 })
          .skip((query.page - 1) * query.limit)
          .limit(query.limit)
          .lean(),
        ArticleModel.countDocuments(filter),
      ]);
      const names = await authorNames(articles.map((article) => article.authorId));
      return {
        items: articles.map((a) => toAdminArticle(a, names.get(String(a.authorId)) ?? null)),
        page: query.page,
        limit: query.limit,
        total,
      };
    },

    async getAdmin(id: string): Promise<AdminArticle> {
      return adminDto(await findOr404(id));
    },

    /** New articles are always drafts; publishing is a separate, Admin-only step. */
    async create(input: CreateArticle, actor: Actor): Promise<AdminArticle> {
      const slug = resolveSlug(input.slug, input.title);
      try {
        const article = await ArticleModel.create({
          title: input.title,
          body: input.body,
          slug,
          authorId: actor.id,
        });
        await record(actor, 'article.create', article._id);
        return await adminDto(article);
      } catch (error) {
        if (isDuplicateKey(error, 'slug')) throw slugTaken();
        throw error;
      }
    },

    async update(id: string, changes: UpdateArticle, actor: ArticleActor): Promise<AdminArticle> {
      const article = await findOr404(id);
      if (article.status === 'published' && !can(actor.role, 'articles.publish')) {
        throw new AppError(403, 'FORBIDDEN', 'Only an Admin can change a published article.');
      }
      article.set(changes);
      try {
        await article.save();
      } catch (error) {
        if (isDuplicateKey(error, 'slug')) throw slugTaken();
        throw error;
      }
      await record(actor, 'article.update', article._id, Object.keys(changes));
      return adminDto(article);
    },

    async publish(id: string, actor: Actor): Promise<AdminArticle> {
      const article = await findOr404(id);
      article.status = 'published';
      article.publishedAt ??= new Date();
      await article.save();
      await record(actor, 'article.publish', article._id);
      return adminDto(article);
    },

    async unpublish(id: string, actor: Actor): Promise<AdminArticle> {
      const article = await findOr404(id);
      article.status = 'draft';
      await article.save();
      await record(actor, 'article.unpublish', article._id);
      return adminDto(article);
    },
  };
}

export type ArticleService = ReturnType<typeof createArticleService>;
