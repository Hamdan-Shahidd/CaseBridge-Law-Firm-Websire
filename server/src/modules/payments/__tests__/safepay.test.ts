/** What is sent to Safepay and what is believed from it, against a stand-in for the network. */
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../../../config/env.js';
import { SAFEPAY_ENV, sign, WEBHOOK_SECRET } from '../../../test/gateway.js';
import { createSafepay, GatewayError, verifySignature } from '../safepay.js';

const BASE_ENV = {
  NODE_ENV: 'test',
  MONGODB_URI: 'mongodb://localhost:27017/x',
  CORS_ORIGINS: 'http://localhost:5173',
  JWT_ACCESS_SECRET: 'test-only-secret-that-is-long-enough-for-hs256',
};
const env = loadEnv({ ...BASE_ENV, ...SAFEPAY_ENV });

interface Sent {
  url: string;
  method: string;
  headers: Headers;
  body: Record<string, unknown> | undefined;
}

function stub(answers: Record<string, unknown>, status = 200) {
  const sent: Sent[] = [];
  const fake: typeof fetch = (input, init) => {
    const url = new URL(typeof input === 'string' ? input : '');
    sent.push({
      url: url.href,
      method: init?.method ?? 'GET',
      headers: new Headers(init?.headers),
      body: typeof init?.body === 'string' ? (JSON.parse(init.body) as Sent['body']) : undefined,
    });
    return Promise.resolve(Response.json(answers[url.pathname] ?? {}, { status }));
  };
  return { sent, gateway: createSafepay(env, fake)! };
}

const request = {
  amount: 500_000,
  orderId: 'pay1',
  payer: { name: 'Sana Visitor', email: 'sana@example.test', phone: '+92 300 1234567' },
  returnUrl: 'http://localhost:5173/pay/pay1/return#k',
  cancelUrl: 'http://localhost:5173/pay/pay1/return#k',
};

describe('Safepay', () => {
  it('is off without keys, and refuses half a set', () => {
    expect(createSafepay(loadEnv(BASE_ENV))).toBeNull();
    expect(() => loadEnv({ ...BASE_ENV, SAFEPAY_API_KEY: 'sec_x' })).toThrow('SAFEPAY_SECRET_KEY');
  });

  it.each([
    ['nested', { data: { tracker: { token: 'track_1' } } }, { data: 'tbt_1' }],
    ['flat', { data: { token: 'track_1' } }, { data: { token: 'tbt_1' } }],
  ])('opens a checkout from %s answers', async (_shape, tracker, passport) => {
    const { sent, gateway } = stub({
      '/user/customers/v1/': { data: { token: 'cus_1' } },
      '/order/payments/v3/': tracker,
      '/client/passport/v1/token': passport,
    });
    const result = await gateway.checkout(request);

    expect(result.tracker).toBe('track_1');
    const url = new URL(result.url);
    expect(url.origin + url.pathname).toBe('https://sandbox.api.getsafepay.com/embedded/');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      environment: 'sandbox',
      tracker: 'track_1',
      tbt: 'tbt_1',
      order_id: 'pay1',
      redirect_url: request.returnUrl,
    });
    const order = sent.find((call) => call.url.endsWith('/order/payments/v3/'));
    expect(order?.headers.get('x-sfpy-merchant-secret')).toBe('test-secret-key');
    expect(order?.body).toMatchObject({ amount: 500_000, currency: 'PKR' });
    expect(order?.body).not.toHaveProperty('user');
    expect(JSON.stringify(sent.map((call) => call.url))).not.toContain('test-secret-key');
  });

  it('reads a payment’s state', async () => {
    for (const [state, expected] of [
      ['TRACKER_ENDED', 'paid'],
      ['TRACKER_REFUNDED', 'refunded'],
      ['TRACKER_CANCELLED', 'failed'],
      ['TRACKER_STARTED', 'pending'],
      ['TRACKER_AUTHORIZED', 'pending'],
    ]) {
      const { gateway } = stub({ '/reporter/api/v1/payments/track_1': { data: { state } } });
      expect(await gateway.state('track_1')).toBe(expected);
    }
  });

  it('asks for a refund of the amount', async () => {
    const { sent, gateway } = stub({ '/order/payments/v3/track_1/refund': { ok: true } });
    await gateway.refund('track_1', 500_000);
    expect(sent[0]).toMatchObject({ method: 'POST', body: { currency: 'PKR', amount: 500_000 } });
  });

  it('reports a refusal without repeating what Safepay said', async () => {
    const { gateway } = stub({ '/order/payments/v3/track_1/refund': { error: 'sana@x' } }, 400);
    const error = await gateway.refund('track_1', 1).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(GatewayError);
    expect((error as Error).message).toBe('/order/payments/v3/track_1/refund: status 400');
  });

  it('checks a signature over the bytes sent, with the webhook secret', () => {
    const body = Buffer.from('{"a":1}');
    expect(verifySignature(WEBHOOK_SECRET, body, sign('{"a":1}'))).toBe(true);
    expect(verifySignature(WEBHOOK_SECRET, body, sign('{"a":1}').toUpperCase())).toBe(true);
    expect(verifySignature(WEBHOOK_SECRET, body, sign('{"a":2}'))).toBe(false);
    expect(verifySignature('other', body, sign('{"a":1}'))).toBe(false);
    expect(verifySignature(WEBHOOK_SECRET, body, '')).toBe(false);
    expect(verifySignature(WEBHOOK_SECRET, Buffer.from('not json'), sign('x'))).toBe(false);
  });
});
