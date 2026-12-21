import mongoose from 'mongoose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runDueJobs } from '../../../jobs/run-due-jobs.js';
import { loadEnv } from '../../../config/env.js';
import { bookSlot, createBookableLawyer, NINE, NOW } from '../../../test/booking.js';
import { useTestDatabase } from '../../../test/db.js';
import { browser, createTestContext, silentLogger } from '../../../test/helpers.js';
import { ConsultationModel } from '../../bookings/model.js';
import { EnquiryModel } from '../../enquiries/model.js';
import { retryAutomationEvents } from '../events.js';
import { AutomationEventModel } from '../model.js';

useTestDatabase();

const WEBHOOK_TOKEN = 'webhook-token-for-tests-0123456789abcdef';
const API_TOKEN = 'api-token-for-tests-0123456789abcdefghij';
const N8N = {
  N8N_WEBHOOK_BASE_URL: 'http://n8n.test:5678',
  N8N_WEBHOOK_TOKEN: WEBHOOK_TOKEN,
  N8N_API_TOKEN: API_TOKEN,
  AUTOMATION_NOTIFY_EMAIL: 'lawyer@example.test',
  AUTOMATION_WHATSAPP_TO: '+923001234567',
  ENQUIRY_RATE_LIMIT_MAX: '100',
  BOOKING_RATE_LIMIT_MAX: '1000',
};

const context = createTestContext({ env: N8N });
const { app, env, mailer, notifier } = context;
const off = createTestContext({ env: { ENQUIRY_RATE_LIMIT_MAX: '100' } });

const FORM = {
  type: 'family',
  name: 'Ahmed Raza',
  email: 'ahmed@example.test',
  phone: '',
  message: 'I would like advice about a family matter.',
};
const HOURS = 60 * 60_000;

const api = (path: string, token: string | null = API_TOKEN) => {
  const call = browser(app).post(`/internal/automation${path}`);
  return token ? call.set('authorization', `Bearer ${token}`) : call;
};
interface Claimed {
  eventId: string;
  data: { reference: string; when: string; skip?: boolean } & Record<string, unknown>;
}
interface Reminders {
  items: { id: string; kind: string; when: string; timezone: string; visitorEmail: string }[];
}
const data = <T = Record<string, unknown>>(response: { body: unknown }) =>
  (response.body as { data: T }).data;

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(() => Promise.resolve(new Response('ok', { status: 200 })));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const submit = (target = app) => browser(target).post('/api/v1/public/enquiries').send(FORM);
const settled = (status: 'pending' | 'delivered' | 'claimed' | 'done' | 'failed') =>
  vi.waitFor(async () => {
    expect(await AutomationEventModel.countDocuments({ status })).toBeGreaterThan(0);
  });

describe('configuration', () => {
  const base = {
    MONGODB_URI: 'mongodb://localhost/x',
    CORS_ORIGINS: 'http://localhost:5173',
    JWT_ACCESS_SECRET: 'test-only-secret-that-is-long-enough-for-hs256',
  };
  it('needs both tokens, and different ones, when n8n is set', () => {
    const url = 'http://n8n.test:5678';
    expect(() => loadEnv({ ...base, N8N_WEBHOOK_BASE_URL: url })).toThrow(/N8N_WEBHOOK_TOKEN/);
    expect(() =>
      loadEnv({
        ...base,
        N8N_WEBHOOK_BASE_URL: url,
        N8N_WEBHOOK_TOKEN: WEBHOOK_TOKEN,
        N8N_API_TOKEN: WEBHOOK_TOKEN,
      }),
    ).toThrow(/must differ/);
  });
});

describe('enquiry events', () => {
  it('sends nothing, and still saves, when n8n is not set up', async () => {
    await submit(off.app).expect(201);
    expect(await EnquiryModel.countDocuments()).toBe(1);
    expect(await AutomationEventModel.countDocuments()).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('tells n8n with a pointer only: no name, email or message in the request', async () => {
    await submit().expect(201);
    await settled('delivered');

    const sent = fetchMock.mock.calls.map(([url, init]) => ({
      url: String(url),
      init: init as RequestInit,
    }));
    expect(sent.map((call) => call.url).sort()).toEqual([
      'http://n8n.test:5678/webhook/casebridge-enquiry-created',
      'http://n8n.test:5678/webhook/casebridge-enquiry-whatsapp',
    ]);
    for (const { init } of sent) {
      expect((init.headers as Record<string, string>)['x-casebridge-token']).toBe(WEBHOOK_TOKEN);
      expect(JSON.stringify(init.body)).not.toMatch(/Ahmed|example\.test|family matter/);
    }
  });

  it('saves the enquiry and answers 201 when n8n is down, then retries later', async () => {
    fetchMock.mockRejectedValue(new Error('connect ECONNREFUSED'));
    await submit().expect(201);
    await vi.waitFor(async () => {
      expect(await AutomationEventModel.countDocuments({ attempts: 1 })).toBe(2);
    });
    expect(await EnquiryModel.countDocuments()).toBe(1);
    const stuck = await AutomationEventModel.findOne().lean();
    expect(stuck).toMatchObject({ status: 'pending' });
    expect(stuck?.lastError).toContain('ECONNREFUSED');

    fetchMock.mockResolvedValue(new Response('ok'));
    await retryAutomationEvents(env, new Date(Date.now() + 2 * 60_000));
    expect(await AutomationEventModel.countDocuments({ status: 'delivered' })).toBe(2);
  });

  it('gives up after n8n keeps refusing, and marks the event failed', async () => {
    fetchMock.mockResolvedValue(new Response('no', { status: 500 }));
    await submit().expect(201);
    for (let round = 1; round <= 6; round += 1) {
      await vi.waitFor(async () =>
        expect(
          await AutomationEventModel.countDocuments({
            attempts: mongoose.trusted({ $gte: round }),
          }),
        ).toBe(2),
      );
      await retryAutomationEvents(env, new Date(Date.now() + round * 24 * HOURS));
    }
    expect(await AutomationEventModel.countDocuments({ status: 'failed' })).toBe(2);
  });
});

describe('n8n API', () => {
  it('refuses a missing or wrong token, and the AI service token', async () => {
    await api('/reminders/claim', null).expect(401);
    await api('/reminders/claim', 'x'.repeat(40)).expect(401);
    await api('/reminders/claim', 'internal-token-for-tests-0123456789abcdef').expect(401);
  });

  it('does not exist when n8n is not set up', async () => {
    await browser(off.app)
      .post('/internal/automation/reminders/claim')
      .set('authorization', `Bearer ${API_TOKEN}`)
      .expect(404);
  });

  it('hands an enquiry to one execution only', async () => {
    await submit().expect(201);
    await settled('delivered');
    const event = await AutomationEventModel.findOne({ type: 'enquiry.created' }).lean();
    const id = String(event?._id);

    const first = data<Claimed>(await api(`/events/${id}/claim`).expect(200));
    expect(first.data).toMatchObject({
      name: 'Ahmed Raza',
      email: 'ahmed@example.test',
      category: 'Family law',
      notifyEmail: 'lawyer@example.test',
      whatsappTo: '+923001234567',
    });
    expect(first.data.reference).toMatch(/^ENQ-[0-9A-F]{6}$/);

    await api(`/events/${id}/claim`).expect(409);
    await api(`/events/${id}/complete`).expect(200);
    await api(`/events/${id}/claim`).expect(409);
    expect(await AutomationEventModel.findById(id).lean()).toMatchObject({ status: 'done' });
  });

  it('lets a claim abandoned for ten minutes be taken again', async () => {
    await submit().expect(201);
    await settled('delivered');
    const event = await AutomationEventModel.findOne({ type: 'enquiry.created' }).lean();
    const id = String(event?._id);
    await api(`/events/${id}/claim`).expect(200);
    await AutomationEventModel.updateOne(
      { _id: id },
      { claimedAt: new Date(Date.now() - 11 * 60_000) },
    );
    await api(`/events/${id}/claim`).expect(200);
  });

  it('sends an event again when n8n claimed it but never finished, until the limit', async () => {
    await submit().expect(201);
    await settled('delivered');
    const event = await AutomationEventModel.findOne({ type: 'enquiry.created' }).lean();
    const id = String(event?._id);
    await api(`/events/${id}/claim`).expect(200);

    await retryAutomationEvents(env, new Date(Date.now() + 5 * 60_000));
    expect(await AutomationEventModel.findById(id).lean()).toMatchObject({ status: 'claimed' });

    const later = new Date(Date.now() + 20 * 60_000);
    await retryAutomationEvents(env, later);
    expect(await AutomationEventModel.findById(id).lean()).toMatchObject({
      status: 'delivered',
      attempts: 1,
    });
    await AutomationEventModel.updateOne(
      { _id: id },
      { status: 'claimed', claimedAt: new Date(0), attempts: 5 },
    );
    await retryAutomationEvents(env, later);
    expect(await AutomationEventModel.findById(id).lean()).toMatchObject({ status: 'failed' });
  });

  it('answers 404 for an unknown event and 400 for a bad id', async () => {
    await api('/events/aaaaaaaaaaaaaaaaaaaaaaaa/claim').expect(404);
    await api('/events/not-an-id/claim').expect(400);
  });
});

describe('consultation events and reminders', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  });

  it('queues an event for a booked consultation and skips one cancelled before n8n looks', async () => {
    const { slug } = await createBookableLawyer({ name: 'Ayesha Sample' });
    const { id } = await bookSlot(context, slug);
    await settled('delivered');
    const event = await AutomationEventModel.findOne({ type: 'consultation.requested' }).lean();
    expect(String(event?.refId)).toBe(id);
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toContain(
      'http://n8n.test:5678/webhook/casebridge-consultation-requested',
    );

    const claimed = data<Claimed>(await api(`/events/${String(event?._id)}/claim`).expect(200));
    expect(claimed.data).toMatchObject({
      skip: false,
      visitorName: 'Sana Visitor',
      visitorEmail: 'sana@example.test',
      lawyerName: 'Ayesha Sample',
      timezone: 'Asia/Karachi',
      mode: 'In person',
    });
    expect(claimed.data.when).toContain('09:00');
    expect(claimed.data.reference).toMatch(/^CON-/);

    const other = await createBookableLawyer();
    const second = await bookSlot(context, other.slug);
    await settled('delivered');
    await ConsultationModel.updateOne({ _id: second.id }, { status: 'cancelled' });
    const later = await AutomationEventModel.findOne({ refId: second.id }).lean();
    expect(
      data<Claimed>(await api(`/events/${String(later?._id)}/claim`).expect(200)).data,
    ).toEqual({ skip: true });
  });

  const setNow = (hoursBeforeStart: number) =>
    vi.setSystemTime(Date.parse(NINE) - hoursBeforeStart * HOURS);

  it('claims each reminder once, at the right time, never for a cancelled booking', async () => {
    const { slug } = await createBookableLawyer();
    const { id } = await bookSlot(context, slug);

    setNow(30);
    expect(data<Reminders>(await api('/reminders/claim').expect(200)).items).toEqual([]);

    setNow(23);
    const [early, again] = await Promise.all([api('/reminders/claim'), api('/reminders/claim')]);
    const items = [...data<Reminders>(early).items, ...data<Reminders>(again).items];
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id, kind: '24h', visitorEmail: 'sana@example.test' });
    expect(items[0]?.when).toContain('09:00');
    expect(items[0]?.timezone).toBe('Asia/Karachi');
    expect(data<Reminders>(await api('/reminders/claim')).items).toEqual([]);

    setNow(1.5);
    const late = data<Reminders>(await api('/reminders/claim').expect(200)).items;
    expect(late.map((item) => item.kind)).toEqual(['2h']);
    expect(data<Reminders>(await api('/reminders/claim')).items).toEqual([]);

    // A failed email gives the reminder back.
    await api('/reminders/release').send({ id, kind: '2h' }).expect(200);
    expect(data<Reminders>(await api('/reminders/claim')).items).toHaveLength(1);
  });

  it('sends no reminder for a cancelled booking or one made inside the window', async () => {
    const { slug } = await createBookableLawyer();
    const { id } = await bookSlot(context, slug);
    await ConsultationModel.updateOne({ _id: id }, { status: 'cancelled' });
    setNow(23);
    expect(data<Reminders>(await api('/reminders/claim')).items).toEqual([]);
    setNow(1.5);
    expect(data<Reminders>(await api('/reminders/claim')).items).toEqual([]);
  });

  it('switches the built-in 24-hour email off while n8n sends reminders', async () => {
    const { slug } = await createBookableLawyer();
    await bookSlot(context, slug);
    mailer.sent.length = 0;
    setNow(23);
    await runDueJobs({ env, notifier, logger: silentLogger });
    await notifier.idle();
    expect(mailer.sent.filter((mail) => mail.subject.startsWith('Reminder'))).toHaveLength(0);
  });

  it('summarises the last day and the week ahead', async () => {
    const { slug } = await createBookableLawyer();
    await bookSlot(context, slug);
    await EnquiryModel.create({
      type: 'other',
      name: 'Old',
      email: 'o@example.test',
      message: 'An older enquiry about something.',
      createdAt: new Date(NOW.getTime() - 5 * 24 * HOURS),
    });
    await EnquiryModel.create({
      type: 'other',
      name: 'New',
      email: 'n@example.test',
      message: 'A newer enquiry about something.',
    });
    const response = await browser(app)
      .get('/internal/automation/summary')
      .set('authorization', `Bearer ${API_TOKEN}`)
      .expect(200);
    expect(data(response)).toMatchObject({
      newEnquiries: 1,
      pendingEnquiries: 2,
      newConsultations: 1,
      timezone: 'Asia/Karachi',
    });
    expect(data<{ upcoming: unknown[] }>(response).upcoming).toHaveLength(1);
  });
});
