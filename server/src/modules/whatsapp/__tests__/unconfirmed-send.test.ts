import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { useTestDatabase } from '../../../test/db.js';
import { createTestContext, signInAs } from '../../../test/helpers.js';
import { createFakeWaha, eventId, sentByApi, signedEvent, WAHA_ENV } from '../../../test/waha.js';
import { WhatsAppMessageModel } from '../model.js';
import { messageIdOf } from '../waha.js';

// Its own file, so the send limiter (20 a minute) starts fresh.
useTestDatabase();

const waha = createFakeWaha();
const { app } = createTestContext({
  env: { ...WAHA_ENV, LOGIN_RATE_LIMIT_MAX: '1000', RATE_LIMIT_MAX: '10000' },
  waha,
});
const WEBHOOK = '/api/v1/whatsapp/webhook';
const CHAT = '923001234567@c.us';
const base = '/api/v1/whatsapp';
const post = (event: object) => {
  const { body, headers } = signedEvent(event);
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

describe('a send WAHA does not confirm', () => {
  const reset = () => {
    waha.failAfterSend = null;
    waha.omitId = false;
    waha.duringSend = null;
  };
  const send = (agent: Awaited<ReturnType<typeof signInAs>>['agent']) =>
    agent.post(`${base}/messages`).field('phone', '0300 1234567').field('text', 'Hello');

  it('says a WAHA 500 may still have been delivered, and links the message when WAHA reports it', async () => {
    const { agent } = await signInAs(app, 'staff');
    connected();
    waha.failAfterSend = 500;
    try {
      const response = await send(agent).expect(201);
      const message = body(response).message as { status: string; error: string };
      expect(message.status).toBe('failed');
      expect(message.error).toContain('may still have been delivered');
    } finally {
      reset();
    }
    // WAHA's own event for the message that did go out.
    await post(sentByApi(CHAT, 'Hello', waha.lastId)).expect(200);
    expect(await WhatsAppMessageModel.findOne().lean()).toMatchObject({
      status: 'sent',
      wahaId: waha.lastId,
    });
    expect((await WhatsAppMessageModel.findOne().lean())?.error ?? null).toBeNull();
    // From here it follows the ordinary delivery marks.
    await post({
      id: eventId(),
      event: 'message.ack',
      session: 'default',
      payload: { id: waha.lastId, ack: 3 },
    }).expect(200);
    expect((await WhatsAppMessageModel.findOne().lean())?.status).toBe('read');
    expect(await WhatsAppMessageModel.countDocuments()).toBe(1);
  });

  it('does not mark a message failed when WAHA reported it during the send', async () => {
    const { agent } = await signInAs(app, 'staff');
    connected();
    waha.failAfterSend = 500;
    waha.duringSend = async () => {
      await post(sentByApi(CHAT, 'Hello', waha.lastId)).expect(200);
    };
    try {
      const response = await send(agent).expect(201);
      expect((body(response).message as { status: string }).status).toBe('sent');
    } finally {
      reset();
    }
    expect(await WhatsAppMessageModel.findOne().lean()).toMatchObject({
      status: 'sent',
      wahaId: waha.lastId,
    });
  });

  it('keeps a message sent when WAHA answers without an id, and links it from its event', async () => {
    const { agent } = await signInAs(app, 'staff');
    connected();
    waha.omitId = true;
    try {
      const response = await send(agent).expect(201);
      expect((body(response).message as { status: string }).status).toBe('sent');
    } finally {
      reset();
    }
    expect((await WhatsAppMessageModel.findOne().lean())?.wahaId ?? null).toBeNull();
    await post(sentByApi(CHAT, 'Hello', waha.lastId)).expect(200);
    expect(await WhatsAppMessageModel.findOne().lean()).toMatchObject({ wahaId: waha.lastId });
  });

  it('leaves a sent event with no matching message of ours alone', async () => {
    connected();
    await post(sentByApi(CHAT, 'Something else', 'true_x_OTHER')).expect(200);
    expect(await WhatsAppMessageModel.countDocuments()).toBe(0);
  });

  it('reads WAHA message ids, whether a string or an id object', () => {
    expect(messageIdOf('true_1@c.us_AB')).toBe('true_1@c.us_AB');
    expect(messageIdOf({ fromMe: true, id: 'AB', _serialized: 'true_1@c.us_AB' })).toBe(
      'true_1@c.us_AB',
    );
    expect(messageIdOf({ fromMe: true })).toBe('');
    expect(messageIdOf(undefined)).toBe('');
  });
});
