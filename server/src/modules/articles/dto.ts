import type { AdminArticle, PublicArticle, PublicArticleSummary } from '@casebridge/shared';
import type { Types } from 'mongoose';
import type { Article } from './model.js';

type Stored = Article & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };

const EXCERPT_LENGTH = 160;

/** The start of the first paragraph (headings skipped), cut at a word. */
export function excerptOf(body: string): string {
  const paragraph =
    body
      .split(/\n\s*\n/)
      .map((block) => block.trim())
      .find((block) => block && !block.startsWith('## ')) ?? '';
  const flat = paragraph.replace(/\s+/g, ' ');
  if (flat.length <= EXCERPT_LENGTH) return flat;
  const cut = flat.slice(0, EXCERPT_LENGTH);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 0) || EXCERPT_LENGTH)}…`;
}

export function toPublicSummary(article: Stored): PublicArticleSummary {
  return {
    slug: article.slug,
    title: article.title,
    excerpt: excerptOf(article.body),
    publishedAt: (article.publishedAt ?? article.createdAt).toISOString(),
  };
}

export function toPublicArticle(article: Stored): PublicArticle {
  return { ...toPublicSummary(article), body: article.body };
}

export function toAdminArticle(article: Stored, authorName: string | null): AdminArticle {
  return {
    id: article._id.toString(),
    title: article.title,
    slug: article.slug,
    body: article.body,
    status: article.status,
    publishedAt: article.publishedAt?.toISOString() ?? null,
    updatedAt: article.updatedAt.toISOString(),
    authorName,
  };
}
