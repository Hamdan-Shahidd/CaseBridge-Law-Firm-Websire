/** New-client intake, the conflict check and opening a case (M4). */
import { z } from 'zod';
import { emailSchema } from './auth.js';
import { objectIdSchema, paginationQuerySchema, phoneNumberSchema, VALIDATION } from './common.js';
import { ENQUIRY_TYPES } from './enquiries.js';
import { personNameSchema } from './users.js';

/** Cases are grouped the same way as enquiries. */
export const CASE_TYPES = ENQUIRY_TYPES;
export const CASE_STATUSES = ['open', 'on_hold', 'closed'] as const;
export const CLIENT_KINDS = ['person', 'business'] as const;
export const INTAKE_SOURCE_TYPES = ['consultation', 'enquiry'] as const;
/**
 * draft: not checked since the names last changed. checked: waiting for a Lawyer. cleared and
 * conflict: the Lawyer's decision. opened: a case exists.
 */
export const INTAKE_STATUSES = ['draft', 'checked', 'cleared', 'conflict', 'opened'] as const;
export const CONFLICT_DECISIONS = ['no_conflict', 'conflict_found'] as const;

export type CaseType = (typeof CASE_TYPES)[number];
export type CaseStatus = (typeof CASE_STATUSES)[number];
export type ClientKind = (typeof CLIENT_KINDS)[number];
export type IntakeStatus = (typeof INTAKE_STATUSES)[number];
export type ConflictDecision = (typeof CONFLICT_DECISIONS)[number];

export const INTAKE_ERRORS = {
  checkRequired: 'CHECK_REQUIRED',
  /** The check was run again, or the intake edited, after the Lawyer loaded it. */
  checkChanged: 'CHECK_CHANGED',
  notCleared: 'CONFLICT_NOT_CLEARED',
  /** Records added since the decision produced a new possible conflict. */
  newHits: 'NEW_CONFLICT_HITS',
  alreadyOpened: 'CASE_ALREADY_OPENED',
  emailRequired: 'CLIENT_EMAIL_REQUIRED',
  emailOfTeam: 'EMAIL_BELONGS_TO_TEAM',
  emailOfOtherClient: 'EMAIL_BELONGS_TO_OTHER_CLIENT',
  accountDeactivated: 'CLIENT_ACCOUNT_DEACTIVATED',
} as const;

// ---- Names ----------------------------------------------------------------------------------

/** Other spellings, one per line: for example the Urdu spelling of an English name. */
const aliasesSchema = z.preprocess(
  (value) =>
    typeof value === 'string'
      ? value
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean)
      : value,
  z.array(personNameSchema).max(10, { message: VALIDATION.tooMany }),
);

export const opposingPartySchema = z.object({
  name: personNameSchema,
  aliases: aliasesSchema.default([]),
});

export const intakeClientSchema = z.object({
  kind: z.enum(CLIENT_KINDS).default('person'),
  name: personNameSchema,
  aliases: aliasesSchema.default([]),
  /** Needed before a case can be opened, because the portal invite is emailed. */
  email: z.union([z.literal('').transform(() => null), z.null(), emailSchema]).default(null),
  phone: z.union([z.literal('').transform(() => null), z.null(), phoneNumberSchema]).default(null),
});

const factsSchema = z.string().trim().max(4000, { message: VALIDATION.tooLong });
const opposingPartiesSchema = z.array(opposingPartySchema).max(20, { message: VALIDATION.tooMany });

export const createIntakeSchema = z.object({
  source: z.object({ type: z.enum(INTAKE_SOURCE_TYPES), id: objectIdSchema }),
  client: intakeClientSchema,
  opposingParties: opposingPartiesSchema.default([]),
  caseType: z.enum(CASE_TYPES, { message: VALIDATION.required }),
  facts: factsSchema.default(''),
});

export const updateIntakeSchema = z
  .object({
    client: intakeClientSchema,
    opposingParties: opposingPartiesSchema,
    caseType: z.enum(CASE_TYPES, { message: VALIDATION.required }),
    facts: factsSchema,
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, { message: VALIDATION.nothingToUpdate });

export const listIntakesQuerySchema = paginationQuerySchema.extend({
  status: z.enum(INTAKE_STATUSES).optional(),
});

export const decideIntakeSchema = z.object({
  decision: z.enum(CONFLICT_DECISIONS),
  note: z.string().trim().max(1000, { message: VALIDATION.tooLong }).default(''),
  /** The check the Lawyer looked at, so a newer one is never decided unseen. */
  checkedAt: z.iso.datetime(),
});

export const openCaseSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, { message: VALIDATION.required })
    .max(160, { message: VALIDATION.tooLong }),
  court: z
    .union([
      z.literal('').transform(() => null),
      z.null(),
      z.string().trim().max(160, { message: VALIDATION.tooLong }),
    ])
    .default(null),
  lawyerIds: z
    .array(objectIdSchema)
    .min(1, { message: VALIDATION.required })
    .max(10, { message: VALIDATION.tooMany }),
});

// ---- Conflict check results -----------------------------------------------------------------

export const MATCH_STRENGTHS = ['exact', 'strong', 'possible'] as const;

/** Why two names were treated as a match. The app writes each out as a sentence. */
export const MATCH_REASONS = [
  'identical',
  'spelling',
  'ignored',
  'order',
  'spacing',
  'typo',
  'sound',
  'initial',
  'muhammad',
  'extra',
  'script',
  'alias',
  'parentSame',
  'parentDiffers',
] as const;

export const matchReasonSchema = z.object({
  code: z.enum(MATCH_REASONS),
  /** Words concerned, such as ignored titles or the words only one name has. */
  words: z.array(z.string()).optional(),
  /** Words treated as matching: [in the intake, in the record]. */
  pairs: z.array(z.tuple([z.string(), z.string()])).optional(),
});

export const conflictHitSchema = z.object({
  /** The name in this intake. */
  subject: z.object({ role: z.enum(['client', 'opposing']), name: z.string() }),
  /** The record it matched. */
  match: z.object({
    name: z.string(),
    /** prospective: someone in another intake for whom no case has been opened. */
    role: z.enum(['client', 'opposing', 'prospective']),
    source: z.enum(['client', 'case', 'intake']),
    /** Case numbers, when there are any. */
    caseNumbers: z.array(z.string()),
    /** Who in the firm to ask about it. */
    contacts: z.array(z.string()),
  }),
  strength: z.enum(MATCH_STRENGTHS),
  /** warning: the two are on opposite sides. info: the same side, such as a returning client. */
  severity: z.enum(['warning', 'info']),
  reasons: z.array(matchReasonSchema),
});

// ---- Responses ------------------------------------------------------------------------------

const partyDtoSchema = z.object({ name: z.string(), aliases: z.array(z.string()) });

export const openedCaseSchema = z.object({
  id: z.string(),
  caseNumber: z.string(),
  title: z.string(),
});

export const intakeSchema = z.object({
  id: z.string(),
  source: z.object({ type: z.enum(INTAKE_SOURCE_TYPES), id: z.string() }),
  client: partyDtoSchema.extend({
    kind: z.enum(CLIENT_KINDS),
    email: z.string().nullable(),
    phone: z.string().nullable(),
  }),
  opposingParties: z.array(partyDtoSchema),
  caseType: z.enum(CASE_TYPES),
  facts: z.string(),
  status: z.enum(INTAKE_STATUSES),
  conflictCheckedAt: z.string().nullable(),
  hits: z.array(conflictHitSchema),
  decision: z.enum(CONFLICT_DECISIONS).nullable(),
  decisionNote: z.string(),
  decidedByName: z.string().nullable(),
  decidedAt: z.string().nullable(),
  case: openedCaseSchema.nullable(),
  createdByName: z.string().nullable(),
  createdAt: z.string(),
});

export const intakeSummarySchema = z.object({
  id: z.string(),
  clientName: z.string(),
  caseType: z.enum(CASE_TYPES),
  status: z.enum(INTAKE_STATUSES),
  createdByName: z.string().nullable(),
  createdAt: z.string(),
});

export const intakeResponseSchema = z.object({ intake: intakeSchema });

export const openCaseResponseSchema = z.object({
  intake: intakeSchema,
  /** already_active: the client can already sign in, so no invite was needed. */
  invite: z.enum(['sent', 'already_active']),
});

export const intakeLawyersSchema = z.object({
  lawyers: z.array(z.object({ id: z.string(), name: z.string() })),
});

export type OpposingParty = z.output<typeof opposingPartySchema>;
export type CreateIntake = z.output<typeof createIntakeSchema>;
export type CreateIntakeInput = z.input<typeof createIntakeSchema>;
export type UpdateIntake = z.output<typeof updateIntakeSchema>;
export type ListIntakesQuery = z.output<typeof listIntakesQuerySchema>;
export type DecideIntake = z.output<typeof decideIntakeSchema>;
export type OpenCase = z.output<typeof openCaseSchema>;
export type MatchStrength = (typeof MATCH_STRENGTHS)[number];
export type MatchReason = z.infer<typeof matchReasonSchema>;
export type ConflictHit = z.infer<typeof conflictHitSchema>;
export type Intake = z.infer<typeof intakeSchema>;
export type IntakeSummary = z.infer<typeof intakeSummarySchema>;
export type OpenCaseResponse = z.infer<typeof openCaseResponseSchema>;
