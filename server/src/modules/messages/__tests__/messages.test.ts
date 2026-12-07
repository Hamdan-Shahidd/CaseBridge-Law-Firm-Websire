import {
  downloadLinkSchema,
  messageResponseSchema,
  messageSchema,
  paginatedSchema,
} from '@casebridge/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { data, errorCode } from '../../../test/booking.js';
import { download, EXE, PDF, PNG, seedCase } from '../../../test/cases.js';
import { useTestDatabase } from '../../../test/db.js';
import { createTestContext, createUser, signIn, type TestAgent } from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/model.js';
import { CaseModel } from '../../cases/model.js';
import { NotificationModel } from '../../notify/model.js';
import { UserModel } from '../../users/model.js';
import { MessageModel } from '../model.js';

useTestDatabase();

const { app, mailer, notifier } = createTestContext({
  env: { LOGIN_RATE_LIMIT_MAX: '1000', RATE_LIMIT_MAX: '5000', MESSAGE_RATE_LIMIT_MAX: '1000' },
});

beforeEach(() => {
  mailer.sent.length = 0;
});

const sent = async () => {
  await notifier.idle();
  return mailer.sent;
};

async function setUp() {
  const seeded = await seedCase();
  const team = await signIn(app, seeded.lawyer);
  const client = await signIn(app, seeded.clientUser);
  return { ...seeded, team, client };
}

const post = (agent: TestAgent, caseId: string, body: string) =>
  agent.post(`/api/v1/cases/${caseId}/messages`).field('body', body);

async function thread(agent: TestAgent, caseId: string, query = '') {
  const response = await agent.get(`/api/v1/cases/${caseId}/messages${query}`).expect(200);
  return paginatedSchema(messageSchema).parse(data(response));
}

const messageOf = (response: { body: unknown }) =>
  messageResponseSchema.parse(data(response)).message;

describe('writing to the case team', () => {
  it('shows a client’s message to both sides and emails the lawyer once, without it', async () => {
    const f = await setUp();

    await post(f.client, f.id, 'PRIVATE-WORDS about my shop').expect(201);
    const emails = await sent();
    const seen = await thread(f.team, f.id);

    expect(seen.items[0]).toMatchObject({
      body: 'PRIVATE-WORDS about my shop',
      senderName: f.clientUser.name,
      from: 'client',
      mine: false,
      unread: true,
    });
    expect((await thread(f.client, f.id)).items[0]).toMatchObject({ mine: true, unread: false });
    expect(emails.map((mail) => mail.to)).toEqual([f.lawyer.email]);
    expect(emails[0]?.text).toContain(`/app/cases/${f.id}?tab=messages`);
    expect(JSON.stringify(emails)).not.toContain('PRIVATE-WORDS');
  });

  it('emails the case’s clients when the firm writes, but not deactivated ones', async () => {
    const f = await setUp();
    const staff = await signIn(app, await createUser({ role: 'staff' }));

    await post(staff, f.id, 'Please call the office.').expect(201);
    expect((await sent()).map((mail) => mail.to)).toEqual([f.clientUser.email]);
    expect(mailer.sent[0]?.text).toContain(`/portal/cases/${f.id}/messages`);

    await UserModel.updateOne({ _id: f.clientUser._id }, { isActive: false });
    mailer.sent.length = 0;
    await post(staff, f.id, 'A second note.').expect(201);
    expect(await sent()).toEqual([]);
  });

  it('keeps the newest first and pages through older ones', async () => {
    const f = await setUp();
    for (const text of ['one', 'two', 'three']) await post(f.client, f.id, text).expect(201);

    const first = await thread(f.team, f.id, '?limit=2');
    const second = await thread(f.team, f.id, '?limit=2&page=2');

    expect(first.items.map((m) => m.body)).toEqual(['three', 'two']);
    expect(second.items.map((m) => m.body)).toEqual(['one']);
    expect(first.total).toBe(3);
  });

  it('takes Urdu text of the longest length', async () => {
    const f = await setUp();
    const urdu = 'م'.repeat(4000);

    const response = await post(f.client, f.id, urdu).expect(201);

    expect(messageOf(response).body).toBe(urdu);
    await post(f.client, f.id, `${urdu}م`).expect(400);
  });

  it('refuses an empty message', async () => {
    const f = await setUp();

    await post(f.client, f.id, '   ').expect(400);

    expect(await MessageModel.countDocuments()).toBe(0);
  });

  it('counts unread messages until the thread is marked read', async () => {
    const f = await setUp();
    await post(f.team, f.id, 'First.').expect(201);
    await post(f.team, f.id, 'Second.').expect(201);
    const unread = async () => {
      const response = await f.client.get('/api/v1/portal/cases').expect(200);
      return data<{ items: { unreadMessages: number }[] }>(response).items[0]?.unreadMessages;
    };
    expect(await unread()).toBe(2);

    const response = await f.client.post(`/api/v1/cases/${f.id}/messages/read`).expect(200);

    expect(data(response)).toEqual({ read: 2 });
    expect(await unread()).toBe(0);
    expect((await thread(f.client, f.id)).items.every((m) => !m.unread)).toBe(true);
  });

  it('limits how many one address may send', async () => {
    const limited = createTestContext({ env: { MESSAGE_RATE_LIMIT_MAX: '2' } });
    const seeded = await seedCase();
    const client = await signIn(limited.app, seeded.clientUser);
    await post(client, seeded.id, 'one').expect(201);
    await post(client, seeded.id, 'two').expect(201);

    await post(client, seeded.id, 'three').expect(429);
    await limited.notifier.idle();
  });
});

describe('attachments', () => {
  const linkPath = (message: { id: string; attachments: { id: string }[] }) =>
    `/api/v1/messages/${message.id}/attachments/${message.attachments[0]?.id}/download-link`;

  it('sends files with or without text and lets the other side download them', async () => {
    const f = await setUp();
    const response = await post(f.client, f.id, '')
      .attach('files', PDF, 'statement.pdf')
      .attach('files', PNG, 'receipt.png')
      .expect(201);
    const message = messageOf(response);
    expect(message.attachments.map((a) => a.fileName)).toEqual(['statement.pdf', 'receipt.png']);

    const link = await f.team.post(linkPath(message)).expect(200);
    const file = await download(app, downloadLinkSchema.parse(data(link)).url).expect(200);

    expect(file.body).toEqual(PDF);
    expect(JSON.stringify(response.body)).not.toContain('storageKey');
    const entry = await AuditLogModel.findOne({ action: 'message.download' }).lean();
    expect(entry?.meta).toMatchObject({ caseId: f.id, via: 'team' });
  });

  it('refuses a link to anyone off the case and to an unknown file', async () => {
    const f = await setUp();
    const message = messageOf(
      await post(f.team, f.id, 'See attached.').attach('files', PDF, 'a.pdf').expect(201),
    );
    const stranger = await signIn(app, await createUser({ role: 'client' }));

    await stranger.post(linkPath(message)).expect(403);
    await f.client
      .post(linkPath({ ...message, attachments: [{ id: '000000000000000000000001' }] }))
      .expect(404);
    await f.client.post(linkPath(message)).expect(200);
  });

  it('stores nothing if any file is not allowed', async () => {
    const f = await setUp();
    const response = await post(f.client, f.id, 'Two files')
      .attach('files', PDF, 'good.pdf')
      .attach('files', EXE, 'bad.pdf')
      .expect(400);

    expect(errorCode(response)).toBe('FILE_TYPE_NOT_ALLOWED');
    expect(await MessageModel.countDocuments()).toBe(0);
    expect(await NotificationModel.countDocuments()).toBe(0);
  });

  it('refuses a fourth file and a file over 10 MB', async () => {
    const f = await setUp();
    let four = post(f.client, f.id, 'Many');
    for (const name of ['a', 'b', 'c', 'd']) four = four.attach('files', PDF, `${name}.pdf`);

    expect(errorCode(await four.expect(400))).toBe('TOO_MANY_FILES');
    const large = Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)]);
    await post(f.client, f.id, 'Large').attach('files', large, 'large.pdf').expect(413);
  });

  it('keeps an Urdu file name', async () => {
    const f = await setUp();

    const response = await post(f.client, f.id, '').attach('files', PDF, 'بیان.pdf').expect(201);

    expect(messageOf(response).attachments[0]?.fileName).toBe('بیان.pdf');
  });

  it('refuses a deactivated case and records who viewed, without the words', async () => {
    const f = await setUp();
    await post(f.client, f.id, 'PRIVATE-WORDS').attach('files', PDF, 'secret.pdf').expect(201);
    await thread(f.client, f.id);

    const entries = await AuditLogModel.find().lean();
    expect(entries.map((e) => e.action)).toEqual(
      expect.arrayContaining(['message.create', 'case.messages.view']),
    );
    expect(JSON.stringify(entries)).not.toMatch(/PRIVATE-WORDS|secret\.pdf/);

    await CaseModel.updateOne({ _id: f.id }, { isActive: false });
    await post(f.client, f.id, 'Hello').expect(404);
    await f.client.get(`/api/v1/cases/${f.id}/messages`).expect(404);
  });
});
