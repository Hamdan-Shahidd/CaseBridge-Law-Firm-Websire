import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { useTestDatabase } from '../../../test/db.js';
import { browser, createTestContext, signInAs } from '../../../test/helpers.js';
import {
  createFakeWaha,
  eventId,
  incomingText,
  signedEvent,
  WAHA_API_KEY,
  WAHA_ENV,
  WAHA_HMAC_KEY,
} from '../../../test/waha.js';
import { AuditLogModel } from '../../audit/model.js';
import { WhatsAppConversationModel, WhatsAppEventModel, WhatsAppMessageModel } from '../model.js';

useTestDatabase();

const waha = createFakeWaha();
const context = createTestContext({
  env: { ...WAHA_ENV, LOGIN_RATE_LIMIT_MAX: '1000', RATE_LIMIT_MAX: '10000' },
  waha,
});
const { app } = context;
const off = createTestContext();
const WEBHOOK = '/api/v1/whatsapp/webhook';
const base = '/api/v1/whatsapp';
const CHAT = '923001234567@c.us';

const post = (event: object, key?: string) => {
  const { body, headers } = signedEvent(event, key);
  return request(app).post(WEBHOOK).set(headers).send(body);
};
const body = (response: { body: unknown }) =>
  (response.body as { data: Record<string, unknown> }).data;
const connected = () => {
  waha.session = {
    name: 'default',
    status: 'WORKING',
    me: { id: '923009999999@c.us', pushName: 'Firm' },
  };
};

describe('when WhatsApp is not set up', () => {
  it('says so, and refuses to do anything', async () => {
    const { agent } = await signInAs(off.app, 'admin');
    expect(body(await agent.get(`${base}/status`).expect(200))).toMatchObject({
      configured: false,
      status: 'NOT_CONFIGURED',
    });
    await agent.post(`${base}/connect`).expect(503);
    await browser(off.app).post(WEBHOOK).send('{}').expect(404);
  });
});

describe('session', () => {
  it('shows the status for staff, and keeps QR, connect and disconnect for Admins', async () => {
    waha.session = null;
    const staff = (await signInAs(app, 'staff')).agent;
    expect(body(await staff.get(`${base}/status`).expect(200))).toMatchObject({
      configured: true,
      status: 'NOT_CREATED',
    });
    await staff.get(`${base}/qr`).expect(403);
    await staff.post(`${base}/connect`).expect(403);
    await staff.post(`${base}/disconnect`).expect(403);
  });

  it('creates the session with a signed webhook, then shows the QR code', async () => {
    waha.session = null;
    waha.calls.length = 0;
    const { agent } = await signInAs(app, 'admin');

    await agent.get(`${base}/qr`).expect(409);
    expect(body(await agent.post(`${base}/connect`).expect(200))).toMatchObject({
      status: 'SCAN_QR_CODE',
    });
    const created = waha.calls.find((call) => call.startsWith('createSession'));
    expect(created).toContain('/api/v1/whatsapp/webhook');
    expect(created).toContain(WAHA_HMAC_KEY);
    expect(created).toContain('message.ack');

    expect(body(await agent.get(`${base}/qr`).expect(200))).toEqual({
      mimetype: 'image/png',
      data: 'iVBORw0KGgo=',
    });
    expect(await AuditLogModel.countDocuments({ action: 'whatsapp.connect' })).toBe(1);
  });

  it('restarts a failed session, and starts a stopped one', async () => {
    const { agent } = await signInAs(app, 'admin');
    waha.session = { name: 'default', status: 'FAILED', me: null };
    waha.calls.length = 0;
    await agent.post(`${base}/connect`).expect(200);
    expect(waha.calls).toContain('restart');

    waha.session = { name: 'default', status: 'STOPPED', me: null };
    waha.calls.length = 0;
    await agent.post(`${base}/connect`).expect(200);
    expect(waha.calls).toContain('start');
  });

  it('shows the connected number, and unlinks it on disconnect', async () => {
    const { agent } = await signInAs(app, 'admin');
    connected();
    expect(body(await agent.get(`${base}/status`).expect(200))).toMatchObject({
      status: 'WORKING',
      phone: '923009999999',
      name: 'Firm',
    });
    waha.calls.length = 0;
    await agent.post(`${base}/disconnect`).expect(200);
    expect(waha.calls).toEqual(expect.arrayContaining(['logout', 'stop']));
  });

  it('reports WAHA as unreachable instead of failing', async () => {
    const { agent } = await signInAs(app, 'admin');
    waha.unreachable = true;
    try {
      expect(body(await agent.get(`${base}/status`).expect(200))).toMatchObject({
        status: 'UNREACHABLE',
      });
      await agent.post(`${base}/connect`).expect(502);
    } finally {
      waha.unreachable = false;
    }
  });

  it('never sends the WAHA key to the browser', async () => {
    const { agent } = await signInAs(app, 'admin');
    connected();
    for (const path of ['/status', '/conversations']) {
      const response = await agent.get(`${base}${path}`).expect(200);
      expect(JSON.stringify(response.body)).not.toContain(WAHA_API_KEY);
      expect(JSON.stringify(response.headers)).not.toContain(WAHA_API_KEY);
    }
  });
});

describe('the webhook', () => {
  it('refuses a missing or wrong signature', async () => {
    const event = incomingText(CHAT, 'Hello');
    await request(app)
      .post(WEBHOOK)
      .set('content-type', 'application/json')
      .send(JSON.stringify(event))
      .expect(401);
    await post(event, 'wrong-key-wrong-key-wrong-key-wrong-key').expect(401);
    const { body: text, headers } = signedEvent(event);
    await request(app)
      .post(WEBHOOK)
      .set({ ...headers, 'x-webhook-hmac': 'zz' })
      .send(text)
      .expect(401);
    expect(await WhatsAppMessageModel.countDocuments()).toBe(0);
  });

  it('refuses a body changed after it was signed', async () => {
    const { headers } = signedEvent(incomingText(CHAT, 'Hello'));
    await request(app)
      .post(WEBHOOK)
      .set(headers)
      .send(JSON.stringify(incomingText(CHAT, 'Tampered')))
      .expect(401);
  });

  it('stores an incoming message with its sender, time and a conversation', async () => {
    const event = incomingText(CHAT, 'Salam, I need to book a consultation.');
    await post(event).expect(200);

    const conversation = await WhatsAppConversationModel.findOne().lean();
    expect(conversation).toMatchObject({
      chatId: CHAT,
      phone: '923001234567',
      name: 'Sana Visitor',
      unread: 1,
      lastDirection: 'in',
      lastMessage: 'Salam, I need to book a consultation.',
    });
    const message = await WhatsAppMessageModel.findOne().lean();
    expect(message).toMatchObject({
      direction: 'in',
      body: 'Salam, I need to book a consultation.',
      status: 'read',
    });
    expect(message?.timestamp.toISOString()).toBe(new Date(1_790_000_000 * 1000).toISOString());
  });

  it('processes a repeated event once', async () => {
    const event = incomingText(CHAT, 'Only once');
    await post(event).expect(200);
    const again = await post(event).expect(200);
    expect(body(again)).toMatchObject({ duplicate: true });
    // The same message under a new event id (WAHA resent it) is still stored once.
    await post({ ...event, id: eventId() }).expect(200);

    expect(await WhatsAppMessageModel.countDocuments()).toBe(1);
    expect((await WhatsAppConversationModel.findOne().lean())?.unread).toBe(1);
    expect(await WhatsAppEventModel.countDocuments()).toBe(2);
  });

  it('keeps media details, and only the stored file name, never the URL', async () => {
    const event = {
      id: eventId(),
      event: 'message',
      session: 'default',
      payload: {
        id: 'false_923001234567@c.us_MEDIA1',
        timestamp: 1_790_000_100,
        from: CHAT,
        fromMe: false,
        body: '',
        hasMedia: true,
        media: {
          url: 'http://localhost:3000/api/files/false_923001234567@c.us_MEDIA1.jpg',
          mimetype: 'image/jpeg',
          filename: null,
        },
      },
    };
    await post(event).expect(200);
    const message = await WhatsAppMessageModel.findOne().lean();
    expect(message?.media).toMatchObject({
      mimetype: 'image/jpeg',
      wahaFile: 'false_923001234567@c.us_MEDIA1.jpg',
    });

    const outside = {
      ...event,
      id: eventId(),
      payload: {
        ...event.payload,
        id: 'x2',
        media: { url: 'http://evil.test/other/../../etc/passwd', mimetype: 'image/jpeg' },
      },
    };
    await post(outside).expect(200);
    expect(
      (await WhatsAppMessageModel.findOne({ wahaId: 'x2' }).lean())?.media?.wahaFile,
    ).toBeNull();
  });

  it('ignores groups, other sessions and unrequested events', async () => {
    await post(incomingText('1203630000000@g.us', 'group chatter')).expect(200);
    await post({ ...incomingText(CHAT, 'other'), session: 'other' }).expect(200);
    await post({ id: eventId(), event: 'presence.update', session: 'default', payload: {} }).expect(
      200,
    );
    expect(await WhatsAppMessageModel.countDocuments()).toBe(0);
  });

  it('records the session status WAHA reports', async () => {
    await post({
      id: eventId(),
      event: 'session.status',
      session: 'default',
      me: { id: '923009999999@c.us', pushName: 'Firm' },
      payload: { status: 'WORKING' },
    }).expect(200);
    const { agent } = await signInAs(app, 'staff');
    waha.session = null;
    expect(body(await agent.get(`${base}/status`).expect(200)).status).toBe('NOT_CREATED');
  });

  it("forgets an event it could not process, so WAHA's retry is handled", async () => {
    // A message without the fields it needs is accepted (and ignored); a database failure is not.
    const event = incomingText(CHAT, 'Retry me');
    const original = WhatsAppConversationModel.findOneAndUpdate.bind(WhatsAppConversationModel);
    WhatsAppConversationModel.findOneAndUpdate = (() => {
      throw new Error('database down');
    }) as never;
    try {
      await post(event).expect(500);
    } finally {
      WhatsAppConversationModel.findOneAndUpdate = original;
    }
    expect(await WhatsAppEventModel.countDocuments()).toBe(0);
    await post(event).expect(200);
    expect(await WhatsAppMessageModel.countDocuments()).toBe(1);
  });
});

describe('sending', () => {
  it('refuses to send while WhatsApp is not connected', async () => {
    const { agent } = await signInAs(app, 'staff');
    waha.session = { name: 'default', status: 'SCAN_QR_CODE', me: null };
    await agent
      .post(`${base}/messages`)
      .field('phone', '0300 1234567')
      .field('text', 'Hello')
      .expect(409);
    expect(await WhatsAppMessageModel.countDocuments()).toBe(0);
  });

  it('sends text to a new number, saves it, and records who sent it', async () => {
    const { agent, user } = await signInAs(app, 'staff');
    connected();
    waha.sent.length = 0;
    const response = await agent
      .post(`${base}/messages`)
      .field('phone', '0300 1234567')
      .field('text', 'Your consultation is confirmed.')
      .expect(201);

    expect(waha.sent).toEqual([
      { kind: 'text', chatId: CHAT, text: 'Your consultation is confirmed.' },
    ]);
    const { conversation, message } = body(response) as {
      conversation: Record<string, unknown>;
      message: Record<string, unknown>;
    };
    expect(conversation).toMatchObject({
      phone: '923001234567',
      lastMessage: 'Your consultation is confirmed.',
      lastDirection: 'out',
    });
    expect(message).toMatchObject({
      direction: 'out',
      status: 'sent',
      error: null,
      sentByName: user.name,
    });
    const stored = await WhatsAppMessageModel.findOne().lean();
    expect(stored?.wahaId).toMatch(/OUT/);
    expect(String(stored?.sentBy)).toBe(user.id);
    const audit = await AuditLogModel.findOne({ action: 'whatsapp.send' }).lean();
    expect(JSON.stringify(audit)).not.toContain('923001234567');
  });

  it('replies in an existing conversation', async () => {
    const { agent } = await signInAs(app, 'admin');
    connected();
    await post(incomingText(CHAT, 'Hello')).expect(200);
    const conversation = await WhatsAppConversationModel.findOne().lean();
    waha.sent.length = 0;
    await agent
      .post(`${base}/messages`)
      .field('conversationId', String(conversation?._id))
      .field('text', 'Hello back')
      .expect(201);
    expect(waha.sent[0]).toMatchObject({ chatId: CHAT, text: 'Hello back' });
    expect(await WhatsAppMessageModel.countDocuments()).toBe(2);
  });

  it('refuses a number that is not on WhatsApp', async () => {
    const { agent } = await signInAs(app, 'staff');
    connected();
    const response = await agent
      .post(`${base}/messages`)
      .field('phone', '0311 0000000')
      .field('text', 'Hi')
      .expect(422);
    expect((response.body as { error: { code: string } }).error.code).toBe('NOT_ON_WHATSAPP');
    expect(await WhatsAppMessageModel.countDocuments()).toBe(0);
  });

  it('validates the request', async () => {
    const { agent } = await signInAs(app, 'staff');
    connected();
    await agent.post(`${base}/messages`).field('text', 'No recipient').expect(400);
    await agent.post(`${base}/messages`).field('phone', 'call me').field('text', 'Hi').expect(400);
    await agent.post(`${base}/messages`).field('phone', '0300 1234567').expect(400);
    await agent
      .post(`${base}/messages`)
      .field('phone', '0300 1234567')
      .field('conversationId', '000000000000000000000001')
      .field('text', 'x')
      .expect(400);
    await agent
      .post(`${base}/messages`)
      .field('conversationId', '000000000000000000000001')
      .field('text', 'Hi')
      .expect(404);
    await agent
      .post(`${base}/messages`)
      .field('phone', '0300 1234567')
      .field('text', 'x'.repeat(4097))
      .expect(400);
  });

  it('keeps a message WAHA refuses, marked failed with the reason', async () => {
    const { agent } = await signInAs(app, 'staff');
    connected();
    waha.failSend = 'Number is blocked';
    try {
      const response = await agent
        .post(`${base}/messages`)
        .field('phone', '0300 1234567')
        .field('text', 'Hello')
        .expect(201);
      expect(body(response).message as Record<string, unknown>).toMatchObject({
        status: 'failed',
        error: 'Number is blocked',
      });
    } finally {
      waha.failSend = null;
    }
    expect((await WhatsAppMessageModel.findOne().lean())?.status).toBe('failed');
  });

  it('sends an image or a document, checked by what the file really is', async () => {
    const { agent } = await signInAs(app, 'staff');
    connected();
    waha.sent.length = 0;
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
      'base64',
    );
    await agent
      .post(`${base}/messages`)
      .field('phone', '0300 1234567')
      .field('text', 'Caption')
      .attach('file', png, 'photo.png')
      .expect(201);
    expect(waha.sent[0]).toMatchObject({
      kind: 'image',
      caption: 'Caption',
      file: { mimetype: 'image/png', filename: 'photo.png' },
    });
    expect(waha.sent[0]?.file?.data).toBe(png.toString('base64'));

    const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
    await agent
      .post(`${base}/messages`)
      .field('phone', '0300 1234567')
      .attach('file', pdf, 'letter.pdf')
      .expect(201);
    expect(waha.sent[1]).toMatchObject({ kind: 'file', file: { mimetype: 'application/pdf' } });

    await agent
      .post(`${base}/messages`)
      .field('phone', '0300 1234567')
      .attach('file', Buffer.from('MZ not a document'), 'virus.pdf')
      .expect(400);
    expect(waha.sent).toHaveLength(2);
  });

  it('keeps a media message WAHA refuses (WAHA Core sends text only)', async () => {
    const { agent } = await signInAs(app, 'staff');
    connected();
    waha.failSend = 'Media is available in WAHA Plus';
    try {
      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
        'base64',
      );
      const response = await agent
        .post(`${base}/messages`)
        .field('phone', '0300 1234567')
        .attach('file', png, 'photo.png')
        .expect(201);
      expect(body(response).message).toMatchObject({
        status: 'failed',
        error: 'Media is available in WAHA Plus',
      });
    } finally {
      waha.failSend = null;
    }
  });
});

describe('delivery status', () => {
  it('moves a sent message forward and never back', async () => {
    const { agent } = await signInAs(app, 'staff');
    connected();
    const sent = await agent
      .post(`${base}/messages`)
      .field('phone', '0300 1234567')
      .field('text', 'Hi')
      .expect(201);
    const wahaId = (await WhatsAppMessageModel.findOne().lean())?.wahaId;
    const ack = (value: number) =>
      post({
        id: eventId(),
        event: 'message.ack',
        session: 'default',
        payload: { id: wahaId, ack: value },
      }).expect(200);

    await ack(2);
    expect((body(sent).message as { id: string }).id).toBeTruthy();
    expect((await WhatsAppMessageModel.findOne().lean())?.status).toBe('delivered');
    await ack(3);
    expect((await WhatsAppMessageModel.findOne().lean())?.status).toBe('read');
    await ack(1);
    expect((await WhatsAppMessageModel.findOne().lean())?.status).toBe('read');
  });

  it('marks a message failed when WhatsApp reports an error', async () => {
    const { agent } = await signInAs(app, 'staff');
    connected();
    await agent
      .post(`${base}/messages`)
      .field('phone', '0300 1234567')
      .field('text', 'Hi')
      .expect(201);
    const wahaId = (await WhatsAppMessageModel.findOne().lean())?.wahaId;
    await post({
      id: eventId(),
      event: 'message.ack',
      session: 'default',
      payload: { id: wahaId, ack: -1 },
    }).expect(200);
    expect(await WhatsAppMessageModel.findOne().lean()).toMatchObject({ status: 'failed' });
  });

  it('keeps a message the phone itself sent, once', async () => {
    const event = {
      id: eventId(),
      event: 'message.any',
      session: 'default',
      payload: {
        id: 'true_phone_1',
        timestamp: 1_790_000_200,
        from: '923009999999@c.us',
        to: CHAT,
        fromMe: true,
        source: 'app',
        body: 'Sent from the phone',
        hasMedia: false,
      },
    };
    await post(event).expect(200);
    await post({ ...event, id: eventId() }).expect(200);
    expect(await WhatsAppMessageModel.find().lean()).toMatchObject([
      { direction: 'out', body: 'Sent from the phone', sentBy: null },
    ]);
    // Our own sends arrive again as message.any with source "api" and are not duplicated.
    await post({
      ...event,
      id: eventId(),
      payload: { ...event.payload, id: 'true_api_1', source: 'api' },
    }).expect(200);
    expect(await WhatsAppMessageModel.countDocuments()).toBe(1);
  });
});

describe('reading', () => {
  it('lists conversations, searches them, and opens one (marking it read, recording the view)', async () => {
    const { agent } = await signInAs(app, 'staff');
    await post(incomingText(CHAT, 'First')).expect(200);
    await post(incomingText('923451112222@c.us', 'Second', 'false_other_1')).expect(200);

    const list = body(await agent.get(`${base}/conversations`).expect(200)) as {
      items: { id: string; phone: string; unread: number }[];
      total: number;
    };
    expect(list.total).toBe(2);
    expect(list.items.every((item) => item.unread === 1)).toBe(true);
    const found = body(await agent.get(`${base}/conversations?q=3451112`).expect(200)) as {
      items: { phone: string }[];
    };
    expect(found.items.map((item) => item.phone)).toEqual(['923451112222']);
    expect(
      (body(await agent.get(`${base}/conversations?q=.*`).expect(200)) as { total: number }).total,
    ).toBe(0);

    const id = list.items[0]?.id as string;
    const messages = body(await agent.get(`${base}/conversations/${id}/messages`).expect(200)) as {
      items: { direction: string }[];
    };
    expect(messages.items).toHaveLength(1);
    expect((await WhatsAppConversationModel.findById(id).lean())?.unread).toBe(0);
    expect(await AuditLogModel.countDocuments({ action: 'whatsapp.view' })).toBe(1);
    // Asked again at once (the page refreshes): not recorded again.
    await agent.get(`${base}/conversations/${id}/messages`).expect(200);
    expect(await AuditLogModel.countDocuments({ action: 'whatsapp.view' })).toBe(1);
  });

  it('serves an incoming file through the API, as a download, without the key', async () => {
    const { agent } = await signInAs(app, 'staff');
    waha.files.set('false_923001234567@c.us_M9.jpg', Buffer.from('jpegbytes'));
    await post({
      id: eventId(),
      event: 'message',
      session: 'default',
      payload: {
        id: 'false_923001234567@c.us_M9',
        timestamp: 1_790_000_300,
        from: CHAT,
        fromMe: false,
        body: 'photo',
        hasMedia: true,
        media: {
          url: 'http://localhost:3000/api/files/false_923001234567@c.us_M9.jpg',
          mimetype: 'image/jpeg',
          filename: 'My "photo".jpg',
        },
      },
    }).expect(200);
    const message = await WhatsAppMessageModel.findOne().lean();

    const response = await agent.get(`${base}/messages/${String(message?._id)}/media`).expect(200);
    expect(response.headers['content-disposition']).toBe('attachment; filename="My _photo_.jpg"');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['content-type']).toContain('application/octet-stream');
    expect((response.body as Buffer).toString()).toBe('jpegbytes');
    await agent.get(`${base}/messages/000000000000000000000001/media`).expect(404);
  });

  it('is closed to Lawyers and Clients', async () => {
    for (const role of ['lawyer', 'client'] as const) {
      const { agent } = await signInAs(app, role);
      await agent.get(`${base}/conversations`).expect(403);
      await agent.get(`${base}/status`).expect(403);
      await agent
        .post(`${base}/messages`)
        .field('phone', '0300 1234567')
        .field('text', 'x')
        .expect(403);
    }
  });
});
