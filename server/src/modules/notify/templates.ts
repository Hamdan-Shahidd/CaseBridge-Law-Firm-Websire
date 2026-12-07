import type { Language } from '@casebridge/shared';
import Handlebars from 'handlebars';
import { URDU_TEMPLATES } from './templates.ur.js';
import { EmailTemplateModel } from './model.js';

export const TEMPLATE_KEYS = [
  'invite',
  'password-reset',
  'password-changed',
  'account-locked',
  'booking-confirmed',
  'booking-rescheduled',
  'booking-cancelled',
  'booking-reminder',
  'lawyer-booking',
  'lawyer-booking-changed',
  'hearing-scheduled',
  'hearing-changed',
  'hearing-cancelled',
  'hearing-reminder',
  'lawyer-hearing-reminder',
  'documents-requested',
  'document-rejected',
  'new-message',
  'task-assigned',
  'invoice-issued',
  'payment-received',
  'payment-refunded',
  'booking-not-confirmed',
] as const;

export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

export interface EmailTemplate {
  subject: { en: string; ur?: string | null };
  body: { en: string; ur?: string | null };
}

/**
 * Starting text for each email. Plain and factual (see the legal-content-rules skill).
 * Admins can edit them. The Urdu text is in templates.ur.ts.
 */
const ENGLISH: Record<TemplateKey, EmailTemplate> = {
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
  'booking-confirmed': {
    subject: { en: 'Your consultation: {{when}}' },
    body: {
      en: [
        'Hello {{name}},',
        '',
        'Your consultation with {{lawyerName}} is booked.',
        '',
        'When: {{when}}',
        'How: {{how}}',
        '',
        'You can add it to your calendar with the attached file.',
        '',
        'To change or cancel it, open this link. This is possible until 24 hours before the start:',
        '',
        '{{manageLink}}',
        '',
        'Keep this email, because it holds your link.',
        '',
        'A booking does not make you a client of the firm; that happens only when the firm agrees to act for you.',
        '',
        '{{appName}}',
      ].join('\n'),
    },
  },
  'booking-rescheduled': {
    subject: { en: 'Your consultation has moved: {{when}}' },
    body: {
      en: [
        'Hello {{name}},',
        '',
        'Your consultation with {{lawyerName}} has a new time.',
        '',
        'When: {{when}}',
        'How: {{how}}',
        '',
        'The attached file updates your calendar.',
        '',
        'To change or cancel it, open this link. This is possible until 24 hours before the start:',
        '',
        '{{manageLink}}',
        '',
        '{{appName}}',
      ].join('\n'),
    },
  },
  'booking-cancelled': {
    subject: { en: 'Your consultation was cancelled' },
    body: {
      en: [
        'Hello {{name}},',
        '',
        '{{cancelledLine}}',
        '',
        'It was booked for: {{when}}',
        '',
        'The attached file updates your calendar.',
        '',
        '{{appName}}',
      ].join('\n'),
    },
  },
  'booking-reminder': {
    subject: { en: 'Reminder: your consultation, {{when}}' },
    body: {
      en: [
        'Hello {{name}},',
        '',
        'This is a reminder of your consultation with {{lawyerName}}.',
        '',
        'When: {{when}}',
        'How: {{how}}',
        '',
        'It can no longer be changed online. If you cannot attend, please contact the office.',
        '',
        '{{appName}}',
      ].join('\n'),
    },
  },
  'lawyer-booking': {
    subject: { en: 'New consultation: {{when}}' },
    body: {
      en: [
        'Hello {{name}},',
        '',
        '{{visitorName}} booked a consultation with you.',
        '',
        'When: {{when}}',
        'How: {{how}}',
        '',
        'Sign in to see the details:',
        '',
        '{{appLink}}',
        '',
        '{{appName}}',
      ].join('\n'),
    },
  },
  'lawyer-booking-changed': {
    subject: { en: 'A consultation changed: {{when}}' },
    body: {
      en: [
        'Hello {{name}},',
        '',
        '{{change}}',
        '',
        'When: {{when}}',
        'How: {{how}}',
        '',
        'Sign in to see your consultations:',
        '',
        '{{appLink}}',
        '',
        '{{appName}}',
      ].join('\n'),
    },
  },
  'hearing-scheduled': {
    subject: { en: 'Hearing date for case {{caseNumber}}' },
    body: {
      en: [
        'Hello {{name}},',
        '',
        'A hearing has been entered in your case.',
        '',
        'Case: {{caseNumber}}, {{caseTitle}}',
        'Date: {{when}}',
        'Court: {{court}}',
        'Purpose: {{purpose}}',
        '',
        'The attached file adds it to your calendar.',
        '',
        'If you have a question about this hearing, contact the office.',
        '',
        '{{appName}}',
      ].join('\n'),
    },
  },
  'hearing-changed': {
    subject: { en: 'New hearing date for case {{caseNumber}}' },
    body: {
      en: [
        'Hello {{name}},',
        '',
        'The date or time of a hearing in your case has changed.',
        '',
        'Case: {{caseNumber}}, {{caseTitle}}',
        'Previous date: {{previousWhen}}',
        'New date: {{when}}',
        'Court: {{court}}',
        'Purpose: {{purpose}}',
        '',
        'The attached file updates your calendar.',
        '',
        'If you have a question about this hearing, contact the office.',
        '',
        '{{appName}}',
      ].join('\n'),
    },
  },
  'hearing-cancelled': {
    subject: { en: 'Hearing cancelled for case {{caseNumber}}' },
    body: {
      en: [
        'Hello {{name}},',
        '',
        'The following hearing in your case will not take place.',
        '',
        'Case: {{caseNumber}}, {{caseTitle}}',
        'Date: {{when}}',
        'Court: {{court}}',
        'Purpose: {{purpose}}',
        '',
        'The attached file updates your calendar.',
        '',
        'If you have a question about this hearing, contact the office.',
        '',
        '{{appName}}',
      ].join('\n'),
    },
  },
  'hearing-reminder': {
    subject: { en: 'Reminder: hearing for case {{caseNumber}}' },
    body: {
      en: [
        'Hello {{name}},',
        '',
        'This is a reminder of a hearing in your case.',
        '',
        'Case: {{caseNumber}}, {{caseTitle}}',
        'Date: {{when}}',
        'Court: {{court}}',
        'Purpose: {{purpose}}',
        '',
        'If you have a question about this hearing, contact the office.',
        '',
        '{{appName}}',
      ].join('\n'),
    },
  },
  'lawyer-hearing-reminder': {
    subject: { en: 'Reminder: hearing in case {{caseNumber}}' },
    body: {
      en: [
        'Hello {{name}},',
        '',
        'This is a reminder of a hearing in a case assigned to you.',
        '',
        'Case: {{caseNumber}}, {{caseTitle}}',
        'Client: {{clientNames}}',
        'Date: {{when}}',
        'Court: {{court}}',
        'Purpose: {{purpose}}',
        '',
        'Open the case: {{appLink}}',
        '',
        '{{appName}}',
      ].join('\n'),
    },
  },
  'documents-requested': {
    subject: { en: 'Documents needed for case {{caseNumber}}' },
    body: {
      en: [
        'Hello {{name}},',
        '',
        'The office has asked you for these documents.',
        '',
        'Case: {{caseNumber}}, {{caseTitle}}',
        '{{items}}',
        '',
        '{{dueLine}}',
        'Sign in to send them: {{link}}',
        '',
        '{{appName}}',
      ].join('\n'),
    },
  },
  'document-rejected': {
    subject: { en: 'A document needs to be sent again, case {{caseNumber}}' },
    body: {
      en: [
        'Hello {{name}},',
        '',
        'The office could not accept a document you sent.',
        '',
        'Case: {{caseNumber}}, {{caseTitle}}',
        'Document: {{item}}',
        'Reason: {{reason}}',
        '',
        'Sign in to send it again: {{link}}',
        '',
        '{{appName}}',
      ].join('\n'),
    },
  },
  // The message itself stays in the app: email is not private enough for it.
  'new-message': {
    subject: { en: 'New message about case {{caseNumber}}' },
    body: {
      en: [
        'Hello {{name}},',
        '',
        '{{senderName}} has sent a message about case {{caseNumber}}, {{caseTitle}}.',
        '',
        'Sign in to read it: {{link}}',
        '',
        '{{appName}}',
      ].join('\n'),
    },
  },
  'task-assigned': {
    subject: { en: 'A task for you, case {{caseNumber}}' },
    body: {
      en: [
        'Hello {{name}},',
        '',
        '{{assignedBy}} has given you a task.',
        '',
        'Task: {{task}}',
        'Case: {{caseNumber}}, {{caseTitle}}',
        'Due: {{due}}',
        'Priority: {{priority}}',
        '',
        'Your tasks: {{taskLink}}',
        '',
        '{{appName}}',
      ].join('\n'),
    },
  },
  'invoice-issued': {
    subject: { en: 'Invoice {{invoiceNumber}} for case {{caseNumber}}' },
    body: {
      en: [
        'Hello {{name}},',
        '',
        'Invoice {{invoiceNumber}} for case {{caseNumber}}, {{caseTitle}}, is ready.',
        '',
        'Amount: {{total}}',
        'Due: {{due}}',
        '',
        'Sign in to see it: {{link}}',
        '',
        '{{appName}}',
      ].join('\n'),
    },
  },
  'payment-received': {
    subject: { en: 'Payment received: {{amount}}' },
    body: {
      en: [
        'Hello {{name}},',
        '',
        'We have received your payment of {{amount}} for {{reference}}.',
        '',
        '{{appName}}',
      ].join('\n'),
    },
  },
  'payment-refunded': {
    subject: { en: 'Refund of {{amount}}' },
    body: {
      en: [
        'Hello {{name}},',
        '',
        'A refund of {{amount}} for {{reference}} has been made. It may take a few working days to reach you.',
        '',
        '{{appName}}',
      ].join('\n'),
    },
  },
  'booking-not-confirmed': {
    subject: { en: 'Your consultation could not be booked' },
    body: {
      en: [
        'Hello {{name}},',
        '',
        'Your payment of {{amount}} arrived after the time you chose ({{when}}) was no longer free, so the consultation is not booked.',
        '',
        'The payment is being refunded. You can choose another time: {{link}}',
        '',
        '{{appName}}',
      ].join('\n'),
    },
  },
};

export const DEFAULT_TEMPLATES = Object.fromEntries(
  TEMPLATE_KEYS.map((key) => [
    key,
    {
      subject: { en: ENGLISH[key].subject.en, ur: URDU_TEMPLATES[key].subject },
      body: { en: ENGLISH[key].body.en, ur: URDU_TEMPLATES[key].body },
    },
  ]),
) as Record<TemplateKey, EmailTemplate>;

/** Marks each line right to left, so plain-text mail clients lay Urdu out from the right. */
const RIGHT_TO_LEFT_MARK = '\u200F';
const rightToLeft = (text: string) =>
  text
    .split('\n')
    .map((line) => (line ? `${RIGHT_TO_LEFT_MARK}${line}` : line))
    .join('\n');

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
  const render = (text: EmailTemplate['subject']) => {
    const urdu = language === 'ur' && text.ur;
    const filled = compile(urdu || text.en)(data);
    return urdu ? rightToLeft(filled) : filled;
  };
  return { subject: render(template.subject), text: render(template.body) };
}

/** The Admin's edited version if there is one, otherwise the default. */
export async function loadTemplate(key: TemplateKey): Promise<EmailTemplate> {
  const stored = await EmailTemplateModel.findOne({ key }).lean();
  if (!stored?.subject || !stored.body) return DEFAULT_TEMPLATES[key];
  const original = DEFAULT_TEMPLATES[key];
  // Rows saved before there was Urdu text have none at all. Unless an Admin changed the English,
  // they get the app's Urdu. An Admin who emptied the Urdu stored `null`, which is respected.
  const withUrdu = (part: 'subject' | 'body') => {
    const text = stored[part]!;
    const untouched = text.ur === undefined && text.en === original[part].en;
    return { en: text.en, ur: untouched ? original[part].ur : text.ur };
  };
  return { subject: withUrdu('subject'), body: withUrdu('body') };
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
