import { emailTemplatesSchema } from '@casebridge/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { data, errorCode } from '../../../test/booking.js';
import { seedCase } from '../../../test/cases.js';
import { useTestDatabase } from '../../../test/db.js';
import { createTestContext, signIn, signInAs } from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/model.js';
import { NotificationModel } from '../model.js';
import { DEFAULT_TEMPLATES, TEMPLATE_KEYS } from '../templates.js';
import { checkTemplate, variablesOf } from '../template-rules.js';

useTestDatabase();

const { app, mailer, notifier } = createTestContext({
  env: { LOGIN_RATE_LIMIT_MAX: '1000', RATE_LIMIT_MAX: '5000' },
});

beforeEach(() => {
  mailer.sent.length = 0;
});

interface Bell {
  items: { id: string; subject: string; link: string | null; read: boolean }[];
}

describe('the bell', () => {
  async function setUp() {
    const seeded = await seedCase();
    const lawyer = await signIn(app, seeded.lawyer);
    const client = await signIn(app, seeded.clientUser);
    await lawyer.post(`/api/v1/cases/${seeded.id}/messages`).field('body', 'SECRET').expect(201);
    await notifier.idle();
    return { ...seeded, lawyerAgent: lawyer, clientAgent: client };
  }
  const bell = async (agent: Awaited<ReturnType<typeof signIn>>) =>
    data<Bell>(await agent.get('/api/v1/notifications').expect(200)).items;
  const unread = async (agent: Awaited<ReturnType<typeof signIn>>) =>
    data<{ unread: number }>(await agent.get('/api/v1/notifications/unread-count').expect(200))
      .unread;

  it('shows a person their own, with the page to open and never the text', async () => {
    const f = await setUp();

    const items = await bell(f.clientAgent);

    expect(items).toEqual([
      expect.objectContaining({ link: `/portal/cases/${f.id}/messages`, read: false }),
    ]);
    expect(JSON.stringify(items)).not.toMatch(/SECRET|"text"|Sign in to read/);
    expect(await bell(f.lawyerAgent)).toEqual([]);
  });

  it('is marked read by its owner only', async () => {
    const f = await setUp();
    const id = (await bell(f.clientAgent))[0]?.id as string;

    await f.lawyerAgent.patch(`/api/v1/notifications/${id}/read`).expect(404);
    expect(await unread(f.clientAgent)).toBe(1);
    await f.clientAgent.patch(`/api/v1/notifications/${id}/read`).expect(200);

    expect(await unread(f.clientAgent)).toBe(0);
    await f.clientAgent.post(`/api/v1/cases/${f.id}/messages/read`).expect(200);
    await f.clientAgent.post('/api/v1/notifications/read-all').expect(200);
  });

  it('leaves out sign-in links', async () => {
    const { agent: admin } = await signInAs(app, 'admin');
    await admin
      .post('/api/v1/admin/users')
      .send({ name: 'New Clerk', email: 'clerk@example.test', role: 'staff' })
      .expect(201);

    expect(await NotificationModel.findOne({ type: 'invite' }).lean()).toMatchObject({
      inApp: false,
    });
  });
});

describe('email templates', () => {
  const admin = async () => (await signInAs(app, 'admin')).agent;
  const path = '/api/v1/admin/email-templates';
  const english = (body: string, subject = 'Message on {{caseNumber}}') => ({
    subject: { en: subject, ur: null },
    body: { en: body, ur: null },
  });

  it('accepts every template the app comes with', () => {
    for (const key of TEMPLATE_KEYS) {
      const { subject, body } = DEFAULT_TEMPLATES[key];
      const content = {
        subject: { en: subject.en, ur: null },
        body: { en: body.en, ur: null },
      };
      expect(checkTemplate(key, content), key).toEqual([]);
      expect(variablesOf(key).length).toBeGreaterThan(0);
    }
  });

  it('uses an edit for the next email, and can put the original back', async () => {
    const agent = await admin();
    await agent
      .put(`${path}/new-message`)
      .send(english('Salaam {{name}}, please read: {{link}}'))
      .expect(200);
    const seeded = await seedCase();
    const client = await signIn(app, seeded.clientUser);
    await client.post(`/api/v1/cases/${seeded.id}/messages`).field('body', 'Hi').expect(201);
    await notifier.idle();

    expect(mailer.sent[0]?.text).toContain(`Salaam ${seeded.lawyer.name}, please read: http`);
    const list = async () =>
      emailTemplatesSchema
        .parse(data(await agent.get(path).expect(200)))
        .templates.find((t) => t.key === 'new-message');
    expect(await list()).toMatchObject({ changed: true });

    await agent.post(`${path}/new-message/reset`).expect(200);

    expect(await list()).toMatchObject({ changed: false });
    expect(await AuditLogModel.countDocuments({ entity: 'emailTemplate' })).toBe(2);
  });

  it.each([
    ['an unknown word', 'Read {{link}} {{password}}', 'validation.templateWord'],
    ['a missing link', 'Hello {{name}}', 'validation.templateRequired'],
    ['a block', '{{#if name}}{{link}}{{/if}}', 'validation.templateSyntax'],
    ['a helper', '{{lookup name "x"}} {{link}}', 'validation.templateSyntax'],
    ['broken braces', '{{link', 'validation.templateSyntax'],
    ['a partial', '{{> other}} {{link}}', 'validation.templateSyntax'],
  ])('refuses %s', async (_name, body, message) => {
    const agent = await admin();

    const response = await agent.put(`${path}/new-message`).send(english(body)).expect(400);

    expect(errorCode(response)).toBe('TEMPLATE_INVALID');
    expect(JSON.stringify(response.body)).toContain(message);
  });

  it('refuses a second line in a subject and an unknown template', async () => {
    const agent = await admin();

    await agent.put(`${path}/new-message`).send(english('{{link}}', 'a\nBcc: x')).expect(400);
    await agent.put(`${path}/nothing`).send(english('x')).expect(404);
  });
});
