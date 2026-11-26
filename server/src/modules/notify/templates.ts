import type { Language } from '@casebridge/shared';
import Handlebars from 'handlebars';
import { EmailTemplateModel } from './model.js';

export const TEMPLATE_KEYS = [
  'invite',
  'password-reset',
  'password-changed',
  'account-locked',
] as const;

export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

export interface EmailTemplate {
  subject: { en: string; ur?: string | null };
  body: { en: string; ur?: string | null };
}

/**
 * Starting text for each email. Plain and factual (see the legal-content-rules skill).
 * Admins will be able to edit them in M9; Urdu versions come with G5.
 */
export const DEFAULT_TEMPLATES: Record<TemplateKey, EmailTemplate> = {
  invite: {
    subject: { en: 'Your {{appName}} account' },
    body: {
      en: [
        'Hello {{name}},',
        '',
        'An account has been created for you on {{appName}}. To choose your password, open this link within 7 days:',
        '',
        '{{link}}',
        '',
        'The link works once. If you were not expecting this email, you can ignore it.',
        '',
        '{{appName}}',
      ].join('\n'),
    },
  },
  'password-reset': {
    subject: { en: 'Reset your {{appName}} password' },
    body: {
      en: [
        'Hello {{name}},',
        '',
        'To choose a new password, open this link within 30 minutes:',
        '',
        '{{link}}',
        '',
        'The link works once. If you did not ask to reset your password, you can ignore this email and your password will stay the same.',
        '',
        '{{appName}}',
      ].join('\n'),
    },
  },
  'password-changed': {
    subject: { en: 'Your {{appName}} password was changed' },
    body: {
      en: [
        'Hello {{name}},',
        '',
        'The password for your {{appName}} account was just changed, and other devices have been signed out.',
        '',
        'If you did not do this, reset your password now and contact the firm:',
        '',
        '{{forgotPasswordUrl}}',
        '',
        '{{appName}}',
      ].join('\n'),
    },
  },
  'account-locked': {
    subject: { en: 'Your {{appName}} account is locked for 15 minutes' },
    body: {
      en: [
        'Hello {{name}},',
        '',
        'There were 5 unsuccessful attempts to sign in to your {{appName}} account, so it is locked for 15 minutes.',
        '',
        'If this was not you, reset your password:',
        '',
        '{{forgotPasswordUrl}}',
        '',
        '{{appName}}',
      ].join('\n'),
    },
  },
};

const compiled = new Map<string, HandlebarsTemplateDelegate>();

function compile(source: string): HandlebarsTemplateDelegate {
  let template = compiled.get(source);
  if (!template) {
    // Plain-text email, so no HTML escaping. Strict mode turns a missing variable into an error
    // instead of a silently broken email.
    template = Handlebars.compile(source, { noEscape: true, strict: true });
    compiled.set(source, template);
  }
  return template;
}

export function renderTemplate(
  template: EmailTemplate,
  data: Record<string, unknown>,
  language: Language,
): { subject: string; text: string } {
  const pick = (text: EmailTemplate['subject']) => (language === 'ur' && text.ur) || text.en;
  return {
    subject: compile(pick(template.subject))(data),
    text: compile(pick(template.body))(data),
  };
}

/** The Admin's edited version if there is one, otherwise the default. */
export async function loadTemplate(key: TemplateKey): Promise<EmailTemplate> {
  const stored = await EmailTemplateModel.findOne({ key }).lean();
  if (stored?.subject && stored.body) return { subject: stored.subject, body: stored.body };
  return DEFAULT_TEMPLATES[key];
}

/** Adds missing default templates to the database, leaving edited ones alone. */
export async function ensureDefaultTemplates(): Promise<void> {
  await EmailTemplateModel.bulkWrite(
    TEMPLATE_KEYS.map((key) => ({
      updateOne: {
        filter: { key },
        update: { $setOnInsert: { key, ...DEFAULT_TEMPLATES[key] } },
        upsert: true,
      },
    })),
  );
}
