/** Paying for a consultation: demo mode, Safepay's notices, expiry, late money and refunds. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createBookableLawyer,
  data,
  errorCode,
  holdSlot,
  MANAGE_LINK,
  NINE,
  NOW,
  openStarts,
  VISITOR,
  type Held,
} from '../../../test/booking.js';
import { useTestDatabase } from '../../../test/db.js';
import { createFakeGateway, SAFEPAY_ENV, sign } from '../../../test/gateway.js';
import { browser, createTestContext, signIn, signInAs } from '../../../test/helpers.js';
import { runDueJobs } from '../../../jobs/run-due-jobs.js';
import { silentLogger } from '../../../test/helpers.js';
import { ConsultationModel } from '../../bookings/model.js';
import { PaymentModel, PaymentSettingsModel } from '../model.js';
import request from 'supertest';

useTestDatabase();

const gateway = createFakeGateway();
const context = createTestContext({
  gateway,
  env: { ...SAFEPAY_ENV, BOOKING_RATE_LIMIT_MAX: '1000', LOGIN_RATE_LIMIT_MAX: '100' },
});
const { app, mailer, notifier } = context;
const FEE = 500_000;
const MINUTES = 60_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  mailer.sent.length = 0;
  gateway.checkouts.length = 0;
  gateway.refunds.length = 0;
  gateway.states.clear();
  gateway.fail.checkout = false;
  gateway.fail.refund = false;
});
afterEach(() => {
  vi.useRealTimers();
});

const charge = (extra: Record<string, unknown> = {}) =>
  PaymentSettingsModel.create({
    _id: 'payments',
    bookingCharge: 'full',
    consultationFee: FEE,
    ...extra,
  });

interface Started {
  paymentId: string;
  redirectUrl: string;
}

const checkout = (held: Held, extra: Record<string, unknown> = {}) =>
  browser(app)
    .post('/api/v1/public/payments/booking')
    .send({ ...VISITOR, bookingId: held.booking.id, holdToken: held.holdToken, ...extra });

async function hold(slug: string, start = NINE): Promise<Held> {
  return data<Held>(await holdSlot(app, slug, start).expect(201));
}

async function startPayment(slug: string): Promise<Started & { held: Held; key: string }> {
  const held = await hold(slug);
  const started = data<Started>(await checkout(held).expect(201));
  const key =
    started.redirectUrl.split('#')[1] ?? gateway.checkouts.at(-1)!.returnUrl.split('#')[1]!;
  return { ...started, held, key };
}

const demo = (id: string, key: string, outcome = 'success') =>
  browser(app).post(`/api/v1/public/payments/${id}/demo`).send({ key, outcome });

const statusOf = (id: string, key: string) =>
  browser(app).post(`/api/v1/public/payments/${id}/status`).send({ key });

/** A notice as Safepay posts it: no cookies and no Origin, only the signature. */
function notice(body: object, signature?: string) {
  const text = JSON.stringify(body);
  return request(app)
    .post('/api/v1/payments/webhook/safepay')
    .set('Content-Type', 'application/json')
    .set('X-SFPY-SIGNATURE', signature ?? sign(text))
    .send(text);
}

let notices = 0;
const succeeded = (tracker: string, extra: Record<string, unknown> = {}) => ({
  token: `evt_${(notices += 1)}`,
  type: 'payment.succeeded',
  data: { tracker, amount: FEE, currency: 'PKR', ...extra },
});

const mailTo = async (subject: RegExp) => {
  await notifier.idle();
  return mailer.sent.filter((mail) => subject.test(mail.subject));
};

const bookingOf = (held: Held) => ConsultationModel.findById(held.booking.id).lean();
const paymentOf = (id: string) => PaymentModel.findById(id).lean();

describe('what a visitor is told', () => {
  const terms = async () => data(await request(app).get('/api/v1/public/payments/terms'));

  it('asks for nothing until the Admin sets a charge', async () => {
    expect(await terms()).toMatchObject({
      online: true,
      demo: false,
      booking: { required: false },
    });
  });

  it('names the deposit when only a deposit is taken', async () => {
    await charge({ bookingCharge: 'deposit', deposit: 100_000, demoMode: true });
    expect(await terms()).toEqual({
      online: true,
      demo: true,
      booking: { required: true, charge: 'deposit', fee: FEE, amountDue: 100_000 },
    });
  });
});

describe('demo payment', () => {
  beforeEach(() => charge({ demoMode: true }));

  it('does not let the booking be confirmed for free', async () => {
    const { slug } = await createBookableLawyer();
    const held = await hold(slug);
    const response = await browser(app)
      .post(`/api/v1/public/bookings/${held.booking.id}/confirm`)
      .send({ ...VISITOR, holdToken: held.holdToken })
      .expect(409);
    expect(errorCode(response)).toBe('PAYMENT_REQUIRED');
    expect((await bookingOf(held))?.status).toBe('held');
  });

  it('confirms the booking when the payment succeeds, once', async () => {
    const { slug } = await createBookableLawyer();
    const { paymentId, key, held, redirectUrl } = await startPayment(slug);
    expect(redirectUrl).toContain(`/pay/${paymentId}#`);
    expect((await bookingOf(held))?.status).toBe('held');
    expect(gateway.checkouts).toHaveLength(0);

    const paid = data(await demo(paymentId, key).expect(200));
    expect(paid).toMatchObject({
      payment: { status: 'paid', demo: true, booking: { confirmed: true } },
    });
    expect((await bookingOf(held))?.status).toBe('confirmed');
    expect(await mailTo(/^Your consultation:/)).toHaveLength(1);
    expect(await mailTo(/^Payment received: Rs 5,000/)).toHaveLength(1);

    const again = await demo(paymentId, key).expect(409);
    expect(errorCode(again)).toBe('NOT_PAYABLE');
  });

  it('keeps the time held after a failed try, and lets the visitor try again', async () => {
    const { slug } = await createBookableLawyer();
    const first = await startPayment(slug);
    await demo(first.paymentId, first.key, 'failure').expect(200);
    expect((await bookingOf(first.held))?.status).toBe('held');

    const second = data<Started>(await checkout(first.held).expect(201));
    await demo(second.paymentId, second.redirectUrl.split('#')[1]!).expect(200);
    expect((await bookingOf(first.held))?.status).toBe('confirmed');
  });

  it('gives the time back when payment is not made in ten minutes', async () => {
    const { slug } = await createBookableLawyer();
    const first = await startPayment(slug);
    // Starting over does not push the end of the hold further.
    vi.setSystemTime(new Date(NOW.getTime() + 8 * MINUTES));
    const second = data<Started>(await checkout(first.held).expect(201));
    expect(await openStarts(app, slug)).not.toContain(NINE);

    vi.setSystemTime(new Date(NOW.getTime() + 11 * MINUTES));
    const result = await runDueJobs({ env: context.env, notifier, logger: silentLogger });
    expect(result).toMatchObject({ expiredHolds: 1, expiredPayments: 1 });
    expect((await paymentOf(second.paymentId))?.status).toBe('expired');
    expect(await openStarts(app, slug)).toContain(NINE);
    await demo(second.paymentId, second.redirectUrl.split('#')[1]!).expect(409);
  });

  it('stops working when the Admin turns the demo switch off', async () => {
    const { slug } = await createBookableLawyer();
    const { paymentId, key } = await startPayment(slug);
    await PaymentSettingsModel.updateOne({ _id: 'payments' }, { demoMode: false });
    await demo(paymentId, key).expect(409);
  });

  it('shows a payment only to the browser with its key', async () => {
    const { slug } = await createBookableLawyer();
    const { paymentId } = await startPayment(slug);
    await statusOf(paymentId, 'x'.repeat(43)).expect(404);
    await demo(paymentId, 'x'.repeat(43)).expect(404);
  });
});

describe('Safepay', () => {
  beforeEach(() => charge());

  it('sends the payer to Safepay with the amount in paisa', async () => {
    const { slug } = await createBookableLawyer();
    const { paymentId, redirectUrl } = await startPayment(slug);
    expect(redirectUrl).toBe('https://pay.example.test/track_1');
    expect(gateway.checkouts[0]).toMatchObject({ amount: FEE, orderId: paymentId });
    expect(gateway.checkouts[0]?.returnUrl).toContain(`/pay/${paymentId}/return#`);
    expect((await paymentOf(paymentId))?.tracker).toBeTruthy();
  });

  it('never takes the payer’s return as proof: it asks Safepay', async () => {
    const { slug } = await createBookableLawyer();
    const { paymentId, key, held } = await startPayment(slug);
    expect(data(await statusOf(paymentId, key))).toMatchObject({ payment: { status: 'pending' } });
    expect((await bookingOf(held))?.status).toBe('held');

    gateway.states.set((await paymentOf(paymentId))!.tracker!, 'paid');
    expect(data(await statusOf(paymentId, key))).toMatchObject({ payment: { status: 'paid' } });
    expect((await bookingOf(held))?.status).toBe('confirmed');
  });

  it('has no demo buttons', async () => {
    const { slug } = await createBookableLawyer();
    const { paymentId, key } = await startPayment(slug);
    await demo(paymentId, key).expect(409);
  });

  it('says so when Safepay cannot be reached', async () => {
    gateway.fail.checkout = true;
    const { slug } = await createBookableLawyer();
    const response = await checkout(await hold(slug)).expect(502);
    expect(errorCode(response)).toBe('PAYMENT_UNAVAILABLE');
    expect((await PaymentModel.findOne().lean())?.status).toBe('failed');
  });

  describe('notices', () => {
    async function started() {
      const { slug } = await createBookableLawyer();
      const payment = await startPayment(slug);
      return { ...payment, slug, tracker: (await paymentOf(payment.paymentId))!.tracker! };
    }

    it.each([
      ['no signature', () => ''],
      ['a signature made with another secret', (text: string) => sign(text, 'other')],
      ['a signature of different content', () => sign('{}')],
    ])('refuses %s', async (_label, signature) => {
      const { tracker, paymentId } = await started();
      const body = succeeded(tracker);
      await notice(body, signature(JSON.stringify(body))).expect(401);
      expect((await paymentOf(paymentId))?.status).toBe('pending');
    });

    it('confirms the booking on a signed success, however often it comes', async () => {
      const { tracker, held } = await started();
      const body = succeeded(tracker);
      await notice(body).expect(200);
      await notice(body).expect(200);
      await notice(succeeded(tracker)).expect(200);
      expect((await bookingOf(held))?.status).toBe('confirmed');
      expect(await mailTo(/^Payment received/)).toHaveLength(1);
      expect(gateway.refunds).toHaveLength(0);
    });

    it('also accepts a signature over the notice written out again', async () => {
      const { tracker, paymentId } = await started();
      const body = succeeded(tracker);
      const spaced = JSON.stringify(body, null, 2);
      await request(app)
        .post('/api/v1/payments/webhook/safepay')
        .set('Content-Type', 'application/json')
        .set('X-SFPY-SIGNATURE', sign(JSON.stringify(body)))
        .send(spaced)
        .expect(200);
      expect((await paymentOf(paymentId))?.status).toBe('paid');
    });

    it('does not count a payment of the wrong amount', async () => {
      const { tracker, paymentId } = await started();
      await notice(succeeded(tracker, { amount: 100 })).expect(200);
      const payment = await paymentOf(paymentId);
      expect(payment?.status).toBe('pending');
      expect(payment?.note).toContain('different amount');
    });

    it('records a failure and accepts a notice about someone else’s payment', async () => {
      const { tracker, paymentId } = await started();
      await notice({ token: 'evt_f', type: 'payment.failed', data: { tracker } }).expect(200);
      expect((await paymentOf(paymentId))?.status).toBe('failed');
      await notice(succeeded('track_unknown')).expect(200);
    });

    it('records a refund made in the Safepay dashboard', async () => {
      const { tracker, paymentId } = await started();
      await notice(succeeded(tracker)).expect(200);
      await notice({
        token: 'evt_r',
        type: 'payment.refunded',
        data: { tracker, refund_amount: FEE, balance: 0 },
      }).expect(200);
      expect((await paymentOf(paymentId))?.status).toBe('refunded');
      expect(gateway.refunds).toHaveLength(0);
    });

    it('books a late payment if the time is still free', async () => {
      const { tracker, held } = await started();
      vi.setSystemTime(new Date(NOW.getTime() + 20 * MINUTES));
      await runDueJobs({ env: context.env, notifier, logger: silentLogger });
      await notice(succeeded(tracker)).expect(200);
      expect((await bookingOf(held))?.status).toBe('confirmed');
    });

    it('returns a late payment if someone else now has the time', async () => {
      const { tracker, held, paymentId, slug } = await started();
      vi.setSystemTime(new Date(NOW.getTime() + 20 * MINUTES));
      const other = await hold(slug);
      await notice(succeeded(tracker)).expect(200);

      expect((await bookingOf(held))?.status).toBe('expired');
      expect((await bookingOf(other))?.status).toBe('held');
      expect((await paymentOf(paymentId))?.status).toBe('refunded');
      expect(gateway.refunds).toEqual([{ tracker, amount: FEE }]);
      expect(await mailTo(/could not be booked/)).toHaveLength(1);
      expect(await mailTo(/^Payment received/)).toHaveLength(0);
    });
  });
});

describe('refunds', () => {
  beforeEach(() => charge());

  /** A paid, confirmed booking, with the secret from its confirmation email. */
  async function booked() {
    const { slug, user } = await createBookableLawyer();
    const payment = await startPayment(slug);
    const tracker = (await paymentOf(payment.paymentId))!.tracker!;
    await notice(succeeded(tracker)).expect(200);
    const [mail] = await mailTo(/^Your consultation:/);
    const token = MANAGE_LINK.exec(mail?.text ?? '')![1]!;
    return { ...payment, tracker, token, lawyer: user };
  }

  const cancel = (id: string, token: string) =>
    browser(app).post(`/api/v1/public/bookings/${id}/cancel`).send({ token }).expect(200);

  it('returns the fee when the visitor cancels more than a day ahead', async () => {
    const { held, token, tracker, paymentId } = await booked();
    await cancel(held.booking.id, token);
    expect(gateway.refunds).toEqual([{ tracker, amount: FEE }]);
    expect((await paymentOf(paymentId))?.status).toBe('refunded');
    expect(await mailTo(/^Refund of Rs 5,000/)).toHaveLength(1);
  });

  it('returns nothing within a day, because the booking cannot be cancelled online', async () => {
    const { held, token } = await booked();
    vi.setSystemTime(new Date('2026-11-30T06:00:00Z'));
    await browser(app)
      .post(`/api/v1/public/bookings/${held.booking.id}/cancel`)
      .send({ token })
      .expect(409);
    expect(gateway.refunds).toHaveLength(0);
  });

  it('returns the fee when the firm cancels', async () => {
    const { held, lawyer, paymentId } = await booked();
    const agent = await signIn(app, lawyer);
    await agent.post(`/api/v1/consultations/${held.booking.id}/cancel`).send({}).expect(200);
    expect((await paymentOf(paymentId))?.status).toBe('refunded');
  });

  it('keeps a refused refund for the Admin, who can record it as done by hand', async () => {
    const { held, token, paymentId } = await booked();
    gateway.fail.refund = true;
    await cancel(held.booking.id, token);
    expect((await paymentOf(paymentId))?.status).toBe('refund_failed');

    const { agent: staff } = await signInAs(app, 'staff');
    await staff.post(`/api/v1/payments/${paymentId}/refund`).send({}).expect(403);
    const { agent: admin } = await signInAs(app, 'admin');
    await admin.post(`/api/v1/payments/${paymentId}/refund`).send({}).expect(502);
    await admin.post(`/api/v1/payments/${paymentId}/refund`).send({ byHand: true }).expect(200);
    expect((await paymentOf(paymentId))?.status).toBe('refunded');
    await admin.post(`/api/v1/payments/${paymentId}/refund`).send({}).expect(409);
  });
});

describe('without Safepay keys', () => {
  it('has no webhook address', async () => {
    const plain = createTestContext();
    await request(plain.app).post('/api/v1/payments/webhook/safepay').send({}).expect(404);
  });
});
