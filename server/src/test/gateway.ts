/** A stand-in for Safepay, and the signed notices it would send. */
import { createHmac } from 'node:crypto';
import {
  GatewayError,
  type CheckoutRequest,
  type Gateway,
  type GatewayState,
} from '../modules/payments/safepay.js';

export const WEBHOOK_SECRET = 'test-webhook-secret';

export const SAFEPAY_ENV = {
  SAFEPAY_API_KEY: 'sec_test',
  SAFEPAY_SECRET_KEY: 'test-secret-key',
  SAFEPAY_WEBHOOK_SECRET: WEBHOOK_SECRET,
};

export interface FakeGateway extends Gateway {
  checkouts: CheckoutRequest[];
  refunds: { tracker: string; amount: number }[];
  /** What a status check answers, by tracker. Anything else is pending. */
  states: Map<string, GatewayState>;
  fail: { checkout: boolean; refund: boolean };
}

export function createFakeGateway(): FakeGateway {
  let count = 0;
  const fake: FakeGateway = {
    environment: 'sandbox',
    checkouts: [],
    refunds: [],
    states: new Map(),
    fail: { checkout: false, refund: false },
    checkout(request) {
      if (fake.fail.checkout) return Promise.reject(new GatewayError('down'));
      fake.checkouts.push(request);
      count += 1;
      const tracker = `track_${count}`;
      return Promise.resolve({ tracker, url: `https://pay.example.test/${tracker}` });
    },
    state: (tracker) => Promise.resolve(fake.states.get(tracker) ?? 'pending'),
    refund(tracker, amount) {
      if (fake.fail.refund) return Promise.reject(new GatewayError('refused'));
      fake.refunds.push({ tracker, amount });
      return Promise.resolve();
    },
  };
  return fake;
}

export const sign = (body: string, secret = WEBHOOK_SECRET) =>
  createHmac('sha512', secret).update(body).digest('hex');
