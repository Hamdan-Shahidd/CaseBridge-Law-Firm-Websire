import { describe, expect, it } from 'vitest';
import { checkTemplate } from '../template-rules.js';
import { DEFAULT_TEMPLATES, renderTemplate, TEMPLATE_KEYS } from '../templates.js';

const URDU = /[؀-ۿ]/;

describe('Urdu email templates', () => {
  it.each(TEMPLATE_KEYS)('%s has Urdu that passes the same checks as an edited template', (key) => {
    const { subject, body } = DEFAULT_TEMPLATES[key];

    expect(subject.ur).toMatch(URDU);
    expect(body.ur).toMatch(URDU);
    expect(
      checkTemplate(key, {
        subject: { en: subject.en, ur: subject.ur ?? null },
        body: { en: body.en, ur: body.ur ?? null },
      }),
    ).toEqual([]);
  });

  it('writes Urdu right to left for an Urdu reader and English otherwise', () => {
    const template = DEFAULT_TEMPLATES['new-message'];
    const data = {
      name: 'Test',
      senderName: 'Sender',
      caseNumber: 'C-1',
      caseTitle: 'Title',
      link: 'https://example.test',
      appName: 'Firm',
    };

    const urdu = renderTemplate(template, data, 'ur');
    expect(urdu.subject).toMatch(URDU);
    expect(urdu.text.startsWith('‏')).toBe(true);

    const english = renderTemplate(template, data, 'en');
    expect(english.text).not.toMatch(URDU);
    expect(english.text).not.toContain('‏');
  });
});
