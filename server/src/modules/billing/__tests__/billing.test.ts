/** Time, fee agreements and invoices, and a client paying or being refunded for one. */
import { beforeEach, describe, expect, it } from 'vitest';
import { data, errorCode } from '../../../test/booking.js';
import { seedCase } from '../../../test/cases.js';
import { useTestDatabase } from '../../../test/db.js';
import { createFakeGateway } from '../../../test/gateway.js';
import { createTestContext, createUser, signIn, signInAs } from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/model.js';
import { PaymentModel, PaymentSettingsModel } from '../../payments/model.js';
import { InvoiceModel, TimeEntryModel } from '../model.js';

useTestDatabase();

const gateway = createFakeGateway();
const { app, mailer, notifier } = createTestContext({
  gateway,
  env: { LOGIN_RATE_LIMIT_MAX: '1000', BOOKING_RATE_LIMIT_MAX: '1000' },
});

beforeEach(() => {
  mailer.sent.length = 0;
});

async function setUp() {
  const lawyer = await createUser({ role: 'lawyer', name: 'Sara Ahmed' });
  const seeded = await seedCase({ lawyer, clientName: 'علی خان' });
  const asLawyer = await signIn(app, lawyer);
  const asClient = await signIn(app, seeded.clientUser);
  const base = `/api/v1/cases/${seeded.id}`;
  return { ...seeded, asLawyer, asClient, base };
}

type Set = Awaited<ReturnType<typeof setUp>>;

interface Invoice {
  id: string;
  number: string | null;
  status: string;
  total: number;
  overdue: boolean;
  lines: { description: string; amount: number; minutes: number | null }[];
}

const entry = (set: Set, minutes = 90, extra: Record<string, unknown> = {}) =>
  set.asLawyer
    .post(`${set.base}/time-entries`)
    .send({ date: '2026-01-05', minutes, description: 'Read the file', ...extra });

const entryId = async (set: Set, minutes?: number) =>
  data<{ entry: { id: string } }>(await entry(set, minutes).expect(201)).entry.id;

const hourly = (set: Set, amount = 1_000_000) =>
  set.asLawyer.put(`${set.base}/fee-agreement`).send({ kind: 'hourly', amount });

const draft = (set: Set, body: Record<string, unknown> = {}) =>
  set.asLawyer.post(`${set.base}/invoices`).send({
    clientId: set.client.id,
    dueDate: '2099-01-01',
    lines: [{ description: 'Filing fee', amount: 250_000 }],
    ...body,
  });

const invoiceOf = (response: { body: unknown }) => data<{ invoice: Invoice }>(response).invoice;

async function issued(set: Set): Promise<Invoice> {
  const made = invoiceOf(await draft(set).expect(201));
  return invoiceOf(await set.asLawyer.post(`/api/v1/invoices/${made.id}/issue`).expect(200));
}

describe('time', () => {
  it('is logged by the case team and listed with who worked', async () => {
    const set = await setUp();
    await entry(set).expect(201);
    const list = data<{ items: object[] }>(await set.asLawyer.get(`${set.base}/time-entries`));
    expect(list.items[0]).toMatchObject({
      userName: 'Sara Ahmed',
      minutes: 90,
      canChange: true,
      invoice: null,
    });
    expect(await AuditLogModel.countDocuments({ action: 'time.create' })).toBe(1);
  });

  it('refuses a future date and an impossible length', async () => {
    const set = await setUp();
    await entry(set, 30, { date: '2099-01-01' }).expect(400);
    await entry(set, 0).expect(400);
    await entry(set, 1441).expect(400);
  });

  it('is changed by its own lawyer or the office, not by a colleague', async () => {
    const set = await setUp();
    const colleague = await createUser({ role: 'lawyer' });
    await set.record.updateOne({ $push: { lawyerIds: colleague._id } });
    const id = await entryId(set);
    const other = await signIn(app, colleague);
    await other.patch(`/api/v1/time-entries/${id}`).send({ minutes: 5 }).expect(403);
    const { agent: staff } = await signInAs(app, 'staff');
    await staff.patch(`/api/v1/time-entries/${id}`).send({ minutes: 5 }).expect(200);
    await set.asLawyer.post(`/api/v1/time-entries/${id}/deactivate`).expect(200);
    expect((await TimeEntryModel.findById(id).lean())?.isActive).toBe(false);
  });
});

describe('invoices', () => {
  it('prices time at the hourly rate, to the paisa', async () => {
    const set = await setUp();
    await hourly(set, 1_000_000).expect(200);
    const ids = [await entryId(set, 90), await entryId(set, 10)];
    const made = invoiceOf(await draft(set, { timeEntryIds: ids }).expect(201));
    expect(made.lines.map((line) => line.amount)).toEqual([1_500_000, 166_667, 250_000]);
    expect(made.total).toBe(1_916_667);
    expect(made).toMatchObject({ status: 'draft', number: null });
  });

  it('bills time only under an hourly agreement, and each entry once', async () => {
    const set = await setUp();
    const id = await entryId(set);
    expect(errorCode(await draft(set, { timeEntryIds: [id] }).expect(409))).toBe('NO_HOURLY_RATE');
    await hourly(set);
    const [first, second] = await Promise.all([
      draft(set, { timeEntryIds: [id] }),
      draft(set, { timeEntryIds: [id] }),
    ]);
    expect([first.status, second.status].sort()).toEqual([201, 409]);
    expect(await InvoiceModel.countDocuments()).toBe(1);

    const changed = await set.asLawyer.patch(`/api/v1/time-entries/${id}`).send({ minutes: 1 });
    expect(errorCode(changed)).toBe('TIME_ALREADY_BILLED');
  });

  it('frees the time again when voided', async () => {
    const set = await setUp();
    await hourly(set);
    const id = await entryId(set);
    const made = invoiceOf(await draft(set, { timeEntryIds: [id] }));
    await set.asLawyer.post(`/api/v1/invoices/${made.id}/void`).expect(200);
    expect((await TimeEntryModel.findById(id).lean())?.invoiceId).toBeNull();
    await set.asLawyer.post(`/api/v1/invoices/${made.id}/issue`).expect(409);
  });

  it('keeps one agreement in force', async () => {
    const set = await setUp();
    await hourly(set, 500_000);
    await set.asLawyer
      .put(`${set.base}/fee-agreement`)
      .send({ kind: 'fixed', amount: 7_000_000, terms: 'In two parts.' })
      .expect(200);
    expect(data(await set.asLawyer.get(`${set.base}/fee-agreement`))).toMatchObject({
      agreement: { kind: 'fixed', amount: 7_000_000 },
    });
  });

  it('numbers invoices in order when issued, and tells the client', async () => {
    const set = await setUp();
    const first = await issued(set);
    const second = await issued(set);
    expect(first.number).toMatch(/^INV-\d{4}-0001$/);
    expect(second.number).toMatch(/0002$/);
    await notifier.idle();
    const mail = mailer.sent.find((message) => message.to === set.clientUser.email);
    expect(mail?.subject).toContain(first.number);
    expect(mail?.text).toContain('Rs 2,500');
  });

  it('refuses an invoice to someone who is not the case’s client', async () => {
    const set = await setUp();
    const other = await seedCase();
    const response = await draft(set, { clientId: other.client.id }).expect(400);
    expect(errorCode(response)).toBe('CLIENT_NOT_ON_CASE');
  });

  it('shows a client their issued invoices only, as a PDF too', async () => {
    const set = await setUp();
    const hidden = invoiceOf(await draft(set));
    const shown = await issued(set);
    const list = data<{ items: Invoice[] }>(
      await set.asClient.get(`/api/v1/portal/cases/${set.id}/invoices`).expect(200),
    );
    expect(list.items.map((item) => item.id)).toEqual([shown.id]);
    await set.asClient.get(`/api/v1/portal/invoices/${hidden.id}/pdf`).expect(404);

    const pdf = await set.asClient
      .get(`/api/v1/portal/invoices/${shown.id}/pdf`)
      .buffer(true)
      .parse((res, done) => {
        const parts: Buffer[] = [];
        res.on('data', (part: Buffer) => parts.push(part));
        res.on('end', () => done(null, Buffer.concat(parts)));
      })
      .expect(200);
    expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');

    const { agent: stranger } = await signInAs(app, 'client');
    await stranger.get(`/api/v1/portal/invoices/${shown.id}/pdf`).expect(403);
  });

  it('lists across the firm for the office, and own cases for a Lawyer', async () => {
    const set = await setUp();
    const elsewhere = await setUp();
    await issued(set);
    await issued(elsewhere);
    const { agent: staff } = await signInAs(app, 'staff');
    expect(data<{ total: number }>(await staff.get('/api/v1/invoices')).total).toBe(2);
    expect(data<{ total: number }>(await set.asLawyer.get('/api/v1/invoices')).total).toBe(1);
  });
});

describe('paying an invoice', () => {
  const demoOn = () =>
    PaymentSettingsModel.create({ _id: 'payments', bookingCharge: 'none', demoMode: true });

  async function pay(set: Set, id: string) {
    const response = await set.asClient.post(`/api/v1/portal/invoices/${id}/checkout`).expect(201);
    const { paymentId, redirectUrl } = data<{ paymentId: string; redirectUrl: string }>(response);
    return { paymentId, key: redirectUrl.split('#')[1]! };
  }

  const succeed = (set: Set, payment: { paymentId: string; key: string }) =>
    set.asClient
      .post(`/api/v1/public/payments/${payment.paymentId}/demo`)
      .send({ key: payment.key, outcome: 'success' });

  const statusOf = async (id: string) => (await InvoiceModel.findById(id).lean())?.status;

  it('is not offered while online payment is off', async () => {
    const set = await setUp();
    const invoice = await issued(set);
    // A firm with no Safepay keys and the demo switch off.
    const plain = createTestContext();
    const client = await signIn(plain.app, set.clientUser);
    const response = await client.post(`/api/v1/portal/invoices/${invoice.id}/checkout`);
    expect(errorCode(response)).toBe('PAYMENTS_OFF');
  });

  it('marks it paid, and an Admin can refund it', async () => {
    await demoOn();
    const set = await setUp();
    const invoice = await issued(set);
    const payment = await pay(set, invoice.id);
    await succeed(set, payment).expect(200);
    expect(await statusOf(invoice.id)).toBe('paid');
    await set.asClient.post(`/api/v1/portal/invoices/${invoice.id}/checkout`).expect(409);
    await set.asLawyer.post(`/api/v1/invoices/${invoice.id}/void`).expect(409);

    const { agent: admin } = await signInAs(app, 'admin');
    await admin.post(`/api/v1/payments/${payment.paymentId}/refund`).send({}).expect(200);
    expect(await statusOf(invoice.id)).toBe('refunded');
  });

  it('records money the office took, and returns an online payment that follows it', async () => {
    await demoOn();
    const set = await setUp();
    const invoice = await issued(set);
    const online = await pay(set, invoice.id);

    const { agent: staff } = await signInAs(app, 'staff');
    await staff
      .post(`/api/v1/invoices/${invoice.id}/payments`)
      .send({ method: 'cash', note: 'Paid at the desk' })
      .expect(201);
    await staff
      .post(`/api/v1/invoices/${invoice.id}/payments`)
      .send({ method: 'cash' })
      .expect(409);

    await succeed(set, online).expect(200);
    expect(await statusOf(invoice.id)).toBe('paid');
    expect((await PaymentModel.findById(online.paymentId).lean())?.status).toBe('refunded');

    const list = data<{ items: { provider: string; status: string; reference: string }[] }>(
      await staff.get('/api/v1/payments').expect(200),
    );
    expect(list.items.map((item) => [item.provider, item.status]).sort()).toEqual([
      ['demo', 'refunded'],
      ['offline', 'paid'],
    ]);
    expect(list.items[0]?.reference).toContain('INV-');
  });

  it('is refused to a Lawyer recording money', async () => {
    const set = await setUp();
    const invoice = await issued(set);
    await set.asLawyer
      .post(`/api/v1/invoices/${invoice.id}/payments`)
      .send({ method: 'cash' })
      .expect(403);
  });
});

describe('payment settings', () => {
  const url = '/api/v1/admin/payment-settings';
  const valid = {
    bookingCharge: 'deposit',
    consultationFee: 500_000,
    deposit: 100_000,
    demoMode: true,
  };

  it('are the Admin’s, checked and recorded', async () => {
    const { agent: staff } = await signInAs(app, 'staff');
    await staff.get(url).expect(403);
    const { agent } = await signInAs(app, 'admin');
    await agent
      .put(url)
      .send({ ...valid, deposit: 600_000 })
      .expect(400);
    await agent
      .put(url)
      .send({ ...valid, bookingCharge: 'full', consultationFee: 0 })
      .expect(400);
    expect(data(await agent.put(url).send(valid).expect(200))).toEqual({
      settings: valid,
      safepay: 'sandbox',
    });
    expect(await AuditLogModel.countDocuments({ action: 'settings.payments.update' })).toBe(1);
  });
});
