/** Public website content: practice areas, lawyer profiles and articles (M2). */
import { z } from 'zod';
import { objectIdSchema, paginationQuerySchema, VALIDATION } from './common.js';

export const slugSchema = z
  .string()
  .trim()
  .max(80, { message: VALIDATION.tooLong })
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, { message: VALIDATION.slug });

/** An optional slug box: empty means "make one from the name". */
const optionalSlugSchema = z.union([z.literal('').transform(() => undefined), slugSchema]);

export const slugParamsSchema = z.object({ slug: slugSchema });

const requiredText = (max: number) =>
  z
    .string()
    .trim()
    .min(1, { message: VALIDATION.required })
    .max(max, { message: VALIDATION.tooLong });

/** One entry per line. Forms send the textarea's text; the API also accepts a list. */
const lineListSchema = (maxItems: number, maxLength: number) =>
  z.preprocess(
    (value) =>
      typeof value === 'string'
        ? value
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
        : value,
    z.array(requiredText(maxLength)).max(maxItems, { message: VALIDATION.tooMany }),
  );

// ---- Practice areas -------------------------------------------------------------------------

const localizedNameSchema = z.object({
  en: requiredText(80),
  ur: z.union([z.literal('').transform(() => null), z.null(), requiredText(80)]).default(null),
});

export const createPracticeAreaSchema = z.object({
  name: localizedNameSchema,
  slug: optionalSlugSchema.optional(),
  description: requiredText(4000),
  order: z.coerce.number().int().min(0).max(999).default(0),
});

export const updatePracticeAreaSchema = z
  .object({
    name: localizedNameSchema,
    slug: slugSchema,
    description: requiredText(4000),
    order: z.coerce.number().int().min(0).max(999),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, { message: VALIDATION.nothingToUpdate });

export const localizedNameDtoSchema = z.object({ en: z.string(), ur: z.string().nullable() });

export const publicPracticeAreaSchema = z.object({
  slug: z.string(),
  name: localizedNameDtoSchema,
  description: z.string(),
});

export const adminPracticeAreaSchema = publicPracticeAreaSchema.extend({
  id: z.string(),
  order: z.number(),
  isActive: z.boolean(),
});

export type CreatePracticeArea = z.output<typeof createPracticeAreaSchema>;
export type CreatePracticeAreaInput = z.input<typeof createPracticeAreaSchema>;
export type UpdatePracticeArea = z.output<typeof updatePracticeAreaSchema>;
export type PublicPracticeArea = z.infer<typeof publicPracticeAreaSchema>;
export type AdminPracticeArea = z.infer<typeof adminPracticeAreaSchema>;

// ---- Lawyer profiles ------------------------------------------------------------------------

const lawyerFields = {
  slug: optionalSlugSchema.optional(),
  bio: z.string().trim().max(4000, { message: VALIDATION.tooLong }).default(''),
  practiceAreaIds: z.array(objectIdSchema).max(20, { message: VALIDATION.tooMany }).default([]),
  city: requiredText(80),
  courts: lineListSchema(20, 160).default([]),
  education: lineListSchema(20, 160).default([]),
  languages: lineListSchema(10, 60).default([]),
};

export const createLawyerProfileSchema = z.object({
  userId: objectIdSchema.or(z.literal('')).refine((v) => v !== '', {
    message: VALIDATION.required,
  }),
  ...lawyerFields,
});

export const updateLawyerProfileSchema = z
  .object({
    slug: slugSchema,
    bio: z.string().trim().max(4000, { message: VALIDATION.tooLong }),
    practiceAreaIds: z.array(objectIdSchema).max(20, { message: VALIDATION.tooMany }),
    city: requiredText(80),
    courts: lineListSchema(20, 160),
    education: lineListSchema(20, 160),
    languages: lineListSchema(10, 60),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, { message: VALIDATION.nothingToUpdate });

export const listPublicLawyersQuerySchema = paginationQuerySchema.extend({
  area: z.union([z.literal('').transform(() => undefined), slugSchema]).optional(),
  city: z.string().trim().max(80).optional(),
});

const areaRefSchema = z.object({ slug: z.string(), name: localizedNameDtoSchema });

export const publicLawyerSummarySchema = z.object({
  slug: z.string(),
  name: z.string(),
  city: z.string(),
  practiceAreas: z.array(areaRefSchema),
  languages: z.array(z.string()),
});

export const publicLawyerSchema = publicLawyerSummarySchema.extend({
  bio: z.string(),
  courts: z.array(z.string()),
  education: z.array(z.string()),
  photoUrl: z.string().nullable(),
});

export const lawyerCitiesSchema = z.object({ cities: z.array(z.string()) });

export const adminLawyerProfileSchema = z.object({
  id: z.string(),
  userId: z.string(),
  name: z.string(),
  slug: z.string(),
  bio: z.string(),
  practiceAreaIds: z.array(z.string()),
  city: z.string(),
  courts: z.array(z.string()),
  education: z.array(z.string()),
  languages: z.array(z.string()),
  isPublished: z.boolean(),
  /** False when the lawyer's account is deactivated, which hides the profile from the public. */
  userActive: z.boolean(),
});

export type CreateLawyerProfile = z.output<typeof createLawyerProfileSchema>;
export type CreateLawyerProfileInput = z.input<typeof createLawyerProfileSchema>;
export type UpdateLawyerProfile = z.output<typeof updateLawyerProfileSchema>;
export type ListPublicLawyersQuery = z.output<typeof listPublicLawyersQuerySchema>;
export type PublicLawyerSummary = z.infer<typeof publicLawyerSummarySchema>;
export type PublicLawyer = z.infer<typeof publicLawyerSchema>;
export type AdminLawyerProfile = z.infer<typeof adminLawyerProfileSchema>;

// ---- Articles -------------------------------------------------------------------------------

export const ARTICLE_STATUSES = ['draft', 'published'] as const;

export type ArticleStatus = (typeof ARTICLE_STATUSES)[number];

export const createArticleSchema = z.object({
  title: requiredText(160),
  slug: optionalSlugSchema.optional(),
  /** Plain text. A blank line starts a new paragraph; a line starting "## " is a heading. */
  body: requiredText(20_000),
});

export const updateArticleSchema = z
  .object({ title: requiredText(160), slug: slugSchema, body: requiredText(20_000) })
  .partial()
  .refine((body) => Object.keys(body).length > 0, { message: VALIDATION.nothingToUpdate });

export const listAdminArticlesQuerySchema = paginationQuerySchema.extend({
  status: z.enum(ARTICLE_STATUSES).optional(),
});

export const publicArticleSummarySchema = z.object({
  slug: z.string(),
  title: z.string(),
  excerpt: z.string(),
  publishedAt: z.string(),
});

export const publicArticleSchema = publicArticleSummarySchema.extend({ body: z.string() });

export const adminArticleSchema = z.object({
  id: z.string(),
  title: z.string(),
  slug: z.string(),
  body: z.string(),
  status: z.enum(ARTICLE_STATUSES),
  publishedAt: z.string().nullable(),
  updatedAt: z.string(),
  authorName: z.string().nullable(),
});

export type CreateArticle = z.output<typeof createArticleSchema>;
export type CreateArticleInput = z.input<typeof createArticleSchema>;
export type UpdateArticle = z.output<typeof updateArticleSchema>;
export type ListAdminArticlesQuery = z.output<typeof listAdminArticlesQuerySchema>;
export type PublicArticleSummary = z.infer<typeof publicArticleSummarySchema>;
export type PublicArticle = z.infer<typeof publicArticleSchema>;
export type AdminArticle = z.infer<typeof adminArticleSchema>;
