/**
 * Safepay, through its documented HTTP API. Everything Safepay-specific is here.
 *
 * Built from Safepay's public docs and SDK source (December 2026) and tested only against a
 * stand-in: no sandbox account has been used. Where the docs leave a shape open, both forms are
 * accepted. Check these on the first sandbox run: the create-tracker and passport responses, the
 * refund body, and the bytes a webhook signature covers.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { CURRENCY } from '@casebridge/shared';
import { z } from 'zod';
import type { Env } from '../../config/env.js';

export type SafepayEnvironment = 'sandbox' | 'production';

const HOSTS: Record<SafepayEnvironment, { api: string; checkout: string }> = {
  sandbox: {
    api: 'https://sandbox.api.getsafepay.com',
    checkout: 'https://sandbox.api.getsafepay.com/embedded/',
  },
  production: {
    api: 'https://api.getsafepay.com',
    checkout: 'https://getsafepay.com/embedded/',
  },
};

/** Whether to create a Safepay customer first, to prefill the checkout page. Off: see checkout(). */
const PREFILL_CUSTOMER = false as boolean;

const TIMEOUT_MS = 15_000;

/** Safepay refused or could not be reached. The message never holds payer details. */
export class GatewayError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = 'GatewayError';
  }
}

export interface CheckoutRequest {
  /** Paisa, which is the unit Safepay takes. */
  amount: number;
  /** Our payment id, returned with the payer and in Safepay's records. */
  orderId: string;
  payer: { name: string; email: string; phone?: string | undefined };
  returnUrl: string;
  cancelUrl: string;
}

export type GatewayState = 'paid' | 'pending' | 'failed' | 'refunded';

export interface Gateway {
  readonly environment: SafepayEnvironment;
  checkout(request: CheckoutRequest): Promise<{ tracker: string; url: string }>;
  state(tracker: string): Promise<GatewayState>;
  refund(tracker: string, amount: number): Promise<void>;
}

const tokenIn = z.union([
  z.string().min(1),
  z.object({ token: z.string().min(1) }).transform((value) => value.token),
]);

const createdTracker = z
  .object({
    data: z.union([z.object({ tracker: tokenIn }).transform((value) => value.tracker), tokenIn]),
  })
  .transform((value) => value.data);

const tokenResponse = z.object({ data: tokenIn }).transform((value) => value.data);

const stateResponse = z.object({ data: z.object({ state: z.string() }) });

const STATES: Record<string, GatewayState> = {
  TRACKER_ENDED: 'paid',
  TRACKER_REFUNDED: 'refunded',
  TRACKER_CANCELLED: 'failed',
  TRACKER_EXPIRED: 'failed',
  TRACKER_REVERSED: 'failed',
  TRACKER_VOIDED: 'failed',
};

export function createSafepay(env: Env, doFetch: typeof fetch = fetch): Gateway | null {
  const apiKey = env.SAFEPAY_API_KEY;
  const secret = env.SAFEPAY_SECRET_KEY;
  if (!apiKey || !secret || !env.SAFEPAY_WEBHOOK_SECRET) return null;
  const environment = env.SAFEPAY_ENVIRONMENT;
  const host = HOSTS[environment];

  async function call<T extends z.ZodType>(
    method: 'GET' | 'POST',
    path: string,
    schema: T,
    body?: unknown,
  ): Promise<z.output<T>> {
    let response: Response;
    try {
      response = await doFetch(`${host.api}${path}`, {
        method,
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'x-sfpy-merchant-secret': secret ?? '',
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new GatewayError(`${path}: unreachable`);
    }
    // Only the path and status: a body can repeat what we sent about the payer.
    if (!response.ok) throw new GatewayError(`${path}: status ${response.status}`);
    const parsed = schema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw new GatewayError(`${path}: unexpected answer`);
    return parsed.data;
  }

  /** Safepay ties a payment to a customer record. Without one the checkout still opens. */
  async function customer(payer: CheckoutRequest['payer']): Promise<string | undefined> {
    const [first = payer.name, ...rest] = payer.name.trim().split(/\s+/);
    try {
      return await call('POST', '/user/customers/v1/', tokenResponse, {
        first_name: first,
        last_name: rest.join(' ') || first,
        email: payer.email,
        ...(payer.phone && { phone_number: payer.phone }),
        country: 'PK',
        is_guest: true,
      });
    } catch (error) {
      if (error instanceof GatewayError) return undefined;
      throw error;
    }
  }

  return {
    environment,

    async checkout(request) {
      // Safepay's checkout page signs the shopper in as a guest by email itself. Creating a customer
      // first (the optional prefill) gave a second record for the same person, and the card step
      // was then refused with "requires merchant authentication". So the shopper types their own
      // details on Safepay's page. Turn PREFILL_CUSTOMER back on to try it again.
      const user = PREFILL_CUSTOMER ? await customer(request.payer) : undefined;
      const tracker = await call('POST', '/order/payments/v3/', createdTracker, {
        merchant_api_key: apiKey,
        ...(user && { user }),
        intent: 'CYBERSOURCE',
        mode: 'payment',
        // Both are required by Safepay's payment session (Express Checkout guide): the entry mode, and
        // metadata that names the source. Our own id comes back with the payment in webhooks.
        entry_mode: 'raw',
        currency: CURRENCY,
        amount: request.amount,
        metadata: { source: 'hosted', order_id: request.orderId },
      });
      const tbt = await call('POST', '/client/passport/v1/token', tokenResponse, {});
      const query = new URLSearchParams({
        environment,
        tracker,
        tbt,
        source: 'hosted',
        order_id: request.orderId,
        redirect_url: request.returnUrl,
        cancel_url: request.cancelUrl,
        ...(user && { user_id: user }),
      });
      return { tracker, url: `${host.checkout}?${query.toString()}` };
    },

    async state(tracker) {
      const path = `/reporter/api/v1/payments/${encodeURIComponent(tracker)}`;
      const { data } = await call('GET', path, stateResponse);
      return STATES[data.state] ?? 'pending';
    },

    async refund(tracker, amount) {
      const path = `/order/payments/v3/${encodeURIComponent(tracker)}/refund`;
      await call('POST', path, z.unknown(), { currency: CURRENCY, amount });
    },
  };
}

const hmac = (secret: string, bytes: Buffer | string) =>
  createHmac('sha512', secret).update(bytes).digest('hex');

const same = (given: string, expected: string) => {
  const a = Buffer.from(given.toLowerCase());
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};

/**
 * Whether `signature` (the X-SFPY-SIGNATURE header) is the HMAC-SHA512 of this notice under our
 * webhook secret. Safepay's PHP library signs the body as sent; one page of its docs signs the
 * JSON written out again. Either needs the secret, so both are accepted.
 */
export function verifySignature(secret: string, body: Buffer, signature: string): boolean {
  if (same(signature, hmac(secret, body))) return true;
  try {
    return same(signature, hmac(secret, JSON.stringify(JSON.parse(body.toString('utf8')))));
  } catch {
    return false;
  }
}
