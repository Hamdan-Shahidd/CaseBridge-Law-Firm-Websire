/**
 * What an edited email template may contain: text and the words listed for it between {{ }}.
 * Nothing else, so an edit can never make an email fail to send or lose its link.
 */
import { VALIDATION, type UpdateTemplate } from '@casebridge/shared';
import Handlebars from 'handlebars';
import { DEFAULT_TEMPLATES, type TemplateKey } from './templates.js';

/** Without these the email would be useless. */
const REQUIRED: Partial<Record<TemplateKey, readonly string[]>> = {
  invite: ['link'],
  'password-reset': ['link'],
  'booking-confirmed': ['when', 'manageLink'],
  'booking-rescheduled': ['when', 'manageLink'],
  'booking-reminder': ['when'],
  'hearing-scheduled': ['when'],
  'hearing-changed': ['when'],
  'hearing-cancelled': ['when'],
  'hearing-reminder': ['when'],
  'lawyer-hearing-reminder': ['when'],
  'documents-requested': ['items', 'link'],
  'document-rejected': ['item', 'reason'],
  'new-message': ['link'],
  'task-assigned': ['task'],
  'invoice-issued': ['total', 'link'],
  'payment-received': ['amount'],
  'payment-refunded': ['amount'],
  'booking-not-confirmed': ['amount', 'when'],
};

interface Node {
  type: string;
  path?: { type: string; original: string };
  params?: unknown[];
  hash?: unknown;
}

/** The words used in a template, or null if it holds anything but text and plain words. */
export function wordsIn(source: string): string[] | null {
  let body: Node[];
  try {
    body = Handlebars.parse(source).body;
  } catch {
    return null;
  }
  const words: string[] = [];
  for (const node of body) {
    if (node.type === 'ContentStatement' || node.type === 'CommentStatement') continue;
    const plain =
      node.type === 'MustacheStatement' &&
      node.path?.type === 'PathExpression' &&
      node.params?.length === 0 &&
      !node.hash;
    if (!plain || !node.path) return null;
    words.push(node.path.original);
  }
  return words;
}

/** The words that may be used: those of the original text, and the firm's name for the app. */
export function variablesOf(key: TemplateKey) {
  const { subject, body } = DEFAULT_TEMPLATES[key];
  const used = new Set([...(wordsIn(subject.en) ?? []), ...(wordsIn(body.en) ?? []), 'appName']);
  const required = REQUIRED[key] ?? [];
  for (const name of required) used.add(name);
  return [...used].sort().map((name) => ({ name, required: required.includes(name) }));
}

export interface TemplateProblem {
  path: string;
  message: string;
}

export function checkTemplate(key: TemplateKey, input: UpdateTemplate): TemplateProblem[] {
  const variables = variablesOf(key);
  const allowed = new Set(variables.map((v) => v.name));
  const problems: TemplateProblem[] = [];

  for (const part of ['subject', 'body'] as const) {
    for (const language of ['en', 'ur'] as const) {
      const source = input[part][language];
      if (!source) continue;
      const path = `body.${part}.${language}`;
      const words = wordsIn(source);
      if (!words) problems.push({ path, message: VALIDATION.templateSyntax });
      else if (words.some((word) => !allowed.has(word))) {
        problems.push({ path, message: VALIDATION.templateWord });
      } else if (part === 'body' && variables.some((v) => v.required && !words.includes(v.name))) {
        problems.push({ path, message: VALIDATION.templateRequired });
      }
    }
  }
  return problems;
}
