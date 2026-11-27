import { ARTICLE_STATUSES } from '@casebridge/shared';
import { model, Schema, type InferSchemaType } from 'mongoose';

const articleSchema = new Schema(
  {
    title: { type: String, required: true },
    slug: { type: String, required: true, unique: true },
    body: { type: String, required: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    status: { type: String, enum: ARTICLE_STATUSES, default: 'draft', required: true },
    /** Set the first time the article is published, and kept if it is unpublished. */
    publishedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

articleSchema.index({ status: 1, publishedAt: -1 });
articleSchema.index({ updatedAt: -1 });

export type Article = InferSchemaType<typeof articleSchema>;

export const ArticleModel = model('Article', articleSchema);
