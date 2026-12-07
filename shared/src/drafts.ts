/**
 * First drafts of case documents (G3). The AI service fills a template; a Lawyer edits it, then
 * approves it. A draft reaches a client only after approval. The text is kept as a Tiptap document.
 */
import { z } from 'zod';
import { objectIdSchema, paginationQuerySchema, VALIDATION } from './common.js';

export const DRAFT_TEMPLATES = [
  'legal_notice',
  'affidavit',
  'wakalatnama',
  'fee_agreement',
] as const;
export const DRAFT_STATUSES = ['needs_review', 'approved'] as const;
/** How the free-text parts came about. See the AI service's `/draft` response. */
export const DRAFT_AI_TEXT = ['written', 'skipped', 'none', 'failed'] as const;

export const DRAFT_ERRORS = {
  /** A draft cannot be shared with the client until a Lawyer has approved it. */
  notApproved: 'DRAFT_NOT_APPROVED',
  unavailable: 'DRAFT_UNAVAILABLE',
} as const;

export type DraftTemplate = (typeof DRAFT_TEMPLATES)[number];
export type DraftStatus = (typeof DRAFT_STATUSES)[number];

// ---- The document (Tiptap's JSON, limited to what the editor and the .docx export handle) -----

const NODE_TYPES = [
  'paragraph',
  'heading',
  'text',
  'bulletList',
  'orderedList',
  'listItem',
  'hardBreak',
  'blockquote',
  'horizontalRule',
] as const;
const MARK_TYPES = ['bold', 'italic', 'strike', 'underline'] as const;
const MAX_DEPTH = 8;

export interface TiptapNode {
  type: (typeof NODE_TYPES)[number];
  attrs?: { level?: number | undefined; start?: number | undefined } | undefined;
  content?: TiptapNode[] | undefined;
  text?: string | undefined;
  marks?: { type: (typeof MARK_TYPES)[number] }[] | undefined;
}

export const tiptapNodeSchema: z.ZodType<TiptapNode> = z.lazy(() =>
  z
    .object({
      type: z.enum(NODE_TYPES),
      attrs: z
        .object({
          level: z.number().int().min(1).max(4).optional(),
          start: z.number().int().min(1).max(1000).optional(),
        })
        .strict()
        .optional(),
      content: z.array(tiptapNodeSchema).max(500).optional(),
      text: z.string().max(20_000).optional(),
      marks: z
        .array(z.object({ type: z.enum(MARK_TYPES) }).strict())
        .max(4)
        .optional(),
    })
    .strict(),
);

function depthOf(nodes: TiptapNode[] | undefined): number {
  return nodes?.length ? 1 + Math.max(...nodes.map((node) => depthOf(node.content))) : 0;
}

export const tiptapDocSchema = z
  .object({ type: z.literal('doc'), content: z.array(tiptapNodeSchema).max(500) })
  .strict()
  .refine((doc) => depthOf(doc.content) <= MAX_DEPTH, { message: VALIDATION.tooMany });

export type TiptapDoc = z.infer<typeof tiptapDocSchema>;

// ---- Requests -----------------------------------------------------------------------------------

export const createDraftSchema = z.object({
  template: z.enum(DRAFT_TEMPLATES),
  /** Facts the Lawyer adds beside the case record, which holds no narrative of its own. */
  facts: z
    .string()
    .trim()
    .max(3000, { message: VALIDATION.tooLong })
    .optional()
    .transform((value) => value ?? ''),
});

export const updateDraftSchema = z
  .object({
    title: z.string().trim().min(1, { message: VALIDATION.required }).max(150).optional(),
    content: tiptapDocSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: VALIDATION.nothingToUpdate });

export const draftParamsSchema = z.object({ id: objectIdSchema });
export const listDraftsQuerySchema = paginationQuerySchema;

// ---- Responses ----------------------------------------------------------------------------------

export const draftSummarySchema = z.object({
  id: z.string(),
  caseId: z.string(),
  template: z.enum(DRAFT_TEMPLATES),
  title: z.string(),
  status: z.enum(DRAFT_STATUSES),
  aiText: z.enum(DRAFT_AI_TEXT),
  /** How many `[to be confirmed]` gaps the first draft had. */
  placeholders: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
  approvedAt: z.string().nullable(),
  approvedByName: z.string().nullable(),
  /** The client can see this draft's .docx in their documents. */
  shared: z.boolean(),
});

export const draftSchema = draftSummarySchema.extend({ content: tiptapDocSchema });

// ---- The AI service's answer ---------------------------------------------------------------------

export const aiDraftResponseSchema = z.object({
  sections: z
    .array(z.object({ heading: z.string().max(200), paragraphs: z.array(z.string().max(20_000)) }))
    .min(1)
    .max(40),
  needsReview: z.literal(true),
  aiText: z.enum(DRAFT_AI_TEXT),
  placeholders: z.number().int().min(0),
  usage: z.object({
    provider: z.string(),
    model: z.string().nullable().optional(),
    inputTokens: z.number().int().min(0),
    outputTokens: z.number().int().min(0),
  }),
});

export type CreateDraft = z.output<typeof createDraftSchema>;
export type UpdateDraft = z.output<typeof updateDraftSchema>;
export type DraftSummary = z.infer<typeof draftSummarySchema>;
export type Draft = z.infer<typeof draftSchema>;
export type AiDraftResponse = z.infer<typeof aiDraftResponseSchema>;
