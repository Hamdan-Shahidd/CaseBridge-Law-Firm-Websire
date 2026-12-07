/** The Admin's view of the email templates. */
import { TEMPLATE_ERRORS, type EmailTemplateView, type UpdateTemplate } from '@casebridge/shared';
import { AppError } from '../../middleware/errors.js';
import { audit } from '../audit/service.js';
import type { Actor } from '../users/service.js';
import { checkTemplate, variablesOf } from './template-rules.js';
import { DEFAULT_TEMPLATES, loadTemplate, TEMPLATE_KEYS, type TemplateKey } from './templates.js';
import { EmailTemplateModel } from './model.js';

function keyOf(key: string): TemplateKey {
  const known = TEMPLATE_KEYS.find((candidate) => candidate === key);
  if (!known) throw new AppError(404, 'NOT_FOUND', 'Template not found.');
  return known;
}

async function view(key: TemplateKey): Promise<EmailTemplateView> {
  const stored = await loadTemplate(key);
  const original = DEFAULT_TEMPLATES[key];
  const both = (text: { en: string; ur?: string | null }) => ({
    en: text.en,
    ur: text.ur ?? null,
  });
  const subject = both(stored.subject);
  const body = both(stored.body);
  const changed =
    subject.en !== original.subject.en ||
    body.en !== original.body.en ||
    subject.ur !== (original.subject.ur ?? null) ||
    body.ur !== (original.body.ur ?? null);
  return { key, subject, body, variables: variablesOf(key), changed };
}

async function save(key: TemplateKey, content: UpdateTemplate, actor: Actor, action: string) {
  await EmailTemplateModel.updateOne({ key }, { $set: content }, { upsert: true });
  await audit({
    action,
    entity: 'emailTemplate',
    userId: actor.id,
    ip: actor.ip,
    meta: { key },
  });
  return view(key);
}

export const templateService = {
  list: () => Promise.all(TEMPLATE_KEYS.map(view)),

  update(key: string, input: UpdateTemplate, actor: Actor) {
    const known = keyOf(key);
    const problems = checkTemplate(known, input);
    if (problems.length > 0) {
      throw new AppError(400, TEMPLATE_ERRORS.invalid, 'Check the template.', problems);
    }
    return save(known, input, actor, 'emailTemplate.update');
  },

  /** Back to the text the app came with. */
  reset(key: string, actor: Actor) {
    const known = keyOf(key);
    const { subject, body } = DEFAULT_TEMPLATES[known];
    const content = {
      subject: { en: subject.en, ur: subject.ur ?? null },
      body: { en: body.en, ur: body.ur ?? null },
    };
    return save(known, content, actor, 'emailTemplate.reset');
  },
};
