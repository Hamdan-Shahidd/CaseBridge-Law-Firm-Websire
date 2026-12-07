/**
 * The tool routes the AI service calls. The point of these tests: the chatbot can only hold a time
 * this server offered in the same conversation, and never sees the hold token.
 */
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeAi, INTERNAL_TOKEN } from '../../../test/ai.js';
import { createBookableLawyer, data, errorCode, NOW, VISITOR } from '../../../test/booking.js';
import { useTestDatabase } from '../../../test/db.js';
import { createTestContext, silentLogger } from '../../../test/helpers.js';
import { ConsultationModel } from '../../bookings/model.js';
import { LawyerProfileModel } from '../../lawyers/model.js';
import { PaymentSettingsModel } from '../../payments/model.js';
import { PracticeAreaModel } from '../../practice-areas/model.js';
import { ChatSessionModel } from '../model.js';

useTestDatabase();

const context = createTestContext({ ai: createFakeAi(), logger: silentLogger });
const { app } = context;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
});

const auth = { Authorization: `Bearer ${INTERNAL_TOKEN}` };

async function newSession(): Promise<string> {
  const session = await ChatSessionModel.create({ visitorKeyHash: 'x', lastMessageAt: new Date() });
  return session.id;
}

interface Slot {
  slotId: string;
  label: string;
  lawyerName: string;
  modes: string[];
}

async function slots(sessionId: string, extra = ''): Promise<Slot[]> {
  const response = await request(app)
    .get(`/internal/slots?sessionId=${sessionId}&from=2026-12-01&days=1${extra}`)
    .set(auth)
    .expect(200);
  return data<{ slots: Slot[] }>(response).slots;
}

const hold = (sessionId: string, slotId: string, mode = 'online') =>
  request(app).post('/internal/bookings/hold').set(auth).send({ sessionId, slotId, mode });

const confirm = (sessionId: string, details: object = VISITOR) =>
  request(app)
    .post('/internal/bookings/confirm')
    .set(auth)
    .send({ sessionId, ...details });

describe('the service token', () => {
  it.each([
    ['no token', {}],
    ['a wrong token', { Authorization: 'Bearer wrong' }],
    ['the token without Bearer', { Authorization: INTERNAL_TOKEN }],
  ])('refuses %s', async (_label, headers) => {
    await request(app).get('/internal/slots').set(headers).expect(401);
    await request(app).post('/internal/bookings/hold').set(headers).send({}).expect(401);
    await request(app).post('/internal/bookings/confirm').set(headers).send({}).expect(401);
  });

  it('hides the routes when no token is configured', async () => {
    const off = createTestContext({ env: { INTERNAL_API_TOKEN: '' } });
    await request(off.app).get('/internal/slots').set(auth).expect(404);
  });
});

describe('offering times', () => {
  it('offers real open times in Pakistan time and records them on the conversation', async () => {
    const { user } = await createBookableLawyer({ name: 'Sara Ahmed' });
    const sessionId = await newSession();
    const offered = await slots(sessionId);

    expect(offered[0]).toMatchObject({
      label: 'Tue 1 Dec, 9:00 am',
      lawyerName: 'Sara Ahmed',
      modes: ['in_person', 'online'],
    });
    expect(offered.map((slot) => slot.label)).toHaveLength(6);
    const stored = await ChatSessionModel.findById(sessionId).lean();
    expect(stored?.offeredSlots.map((slot) => slot.slotId)).toEqual(
      offered.map((slot) => slot.slotId),
    );
    expect(user.id).toBeTruthy();
  });

  it('needs a conversation that exists', async () => {
    await request(app)
      .get('/internal/slots?sessionId=000000000000000000000001')
      .set(auth)
      .expect(404);
  });

  it('narrows the offer to a practice area named in any capitals', async () => {
    const area = await PracticeAreaModel.create({
      name: { en: 'Family law' },
      slug: 'family-law',
      description: 'Made up.',
    });
    const { slug } = await createBookableLawyer({ name: 'In Area' });
    await createBookableLawyer({ name: 'Elsewhere' });
    await LawyerProfileModel.updateOne({ slug }, { practiceAreaIds: [area._id] });

    for (const named of ['family-law', 'FAMILY LAW']) {
      const offered = await slots(await newSession(), `&practiceArea=${encodeURIComponent(named)}`);
      expect(new Set(offered.map((slot) => slot.lawyerName))).toEqual(new Set(['In Area']));
    }
  });

  it('offers nothing for a lawyer who is not listed', async () => {
    const { slug } = await createBookableLawyer({ isPublished: false });
    expect(await slots(await newSession(), `&lawyer=${slug}`)).toEqual([]);
  });
});

describe('holding and booking', () => {
  it('holds an offered time and books it, without showing the hold token', async () => {
    await createBookableLawyer();
    const sessionId = await newSession();
    const [first] = await slots(sessionId);

    const held = await hold(sessionId, first!.slotId).expect(200);
    expect(data(held)).toEqual({ minutes: 10 });
    const token = (await ChatSessionModel.findById(sessionId).lean())?.hold?.holdToken;
    expect(token).toBeTruthy();
    expect(JSON.stringify(held.body)).not.toContain(token);

    const booked = await confirm(sessionId).expect(200);
    expect(data(booked)).toMatchObject({ label: 'Tue 1 Dec, 9:00 am' });
    expect(JSON.stringify(booked.body)).not.toContain(token);

    const consultation = await ConsultationModel.findOne({ status: 'confirmed' }).lean();
    expect(consultation?.visitor?.email).toBe(VISITOR.email);
    const session = await ChatSessionModel.findById(sessionId).lean();
    expect(session?.bookingId?.toString()).toBe(consultation?._id.toString());
    expect(session?.hold).toBeNull();
    await context.notifier.idle();
    expect(context.mailer.sent.some((mail) => mail.to === VISITOR.email)).toBe(true);
  });

  it('refuses a time it did not offer in this conversation', async () => {
    await createBookableLawyer();
    const mine = await newSession();
    const other = await newSession();
    const [offered] = await slots(other);

    for (const slotId of ['made0001', offered!.slotId]) {
      const response = await hold(mine, slotId).expect(409);
      expect(errorCode(response)).toBe('SLOT_NOT_OFFERED');
    }
    expect(await ConsultationModel.countDocuments()).toBe(0);
  });

  it('forgets the earlier offer when it makes a new one', async () => {
    await createBookableLawyer();
    const sessionId = await newSession();
    const [old] = await slots(sessionId);
    await slots(sessionId);
    await hold(sessionId, old!.slotId).expect(409);
  });

  it('keeps only one live hold per conversation', async () => {
    await createBookableLawyer();
    const sessionId = await newSession();
    const offered = await slots(sessionId);
    await hold(sessionId, offered[0]!.slotId).expect(200);
    await hold(sessionId, offered[1]!.slotId).expect(200);
    expect(await ConsultationModel.countDocuments({ status: 'held' })).toBe(1);
  });

  it('refuses a mode the lawyer does not offer', async () => {
    await createBookableLawyer({ modes: ['in_person'] });
    const sessionId = await newSession();
    const [first] = await slots(sessionId);
    await hold(sessionId, first!.slotId, 'online').expect(400);
  });

  it('cannot book around a fee: the visitor is sent to the booking page', async () => {
    await PaymentSettingsModel.create({
      _id: 'payments',
      bookingCharge: 'full',
      consultationFee: 500_000,
      demoMode: true,
    });
    await createBookableLawyer();
    const sessionId = await newSession();
    const [first] = await slots(sessionId);
    await hold(sessionId, first!.slotId).expect(200);
    const response = await confirm(sessionId).expect(409);
    expect(errorCode(response)).toBe('PAYMENT_REQUIRED');
    expect(await ConsultationModel.countDocuments({ status: 'confirmed' })).toBe(0);
  });

  it('books nothing without a hold', async () => {
    const response = await confirm(await newSession()).expect(409);
    expect(errorCode(response)).toBe('NO_HOLD');
  });

  it('names the fields that are wrong, without repeating what was typed', async () => {
    const response = await confirm(await newSession(), { ...VISITOR, email: 'nonsense' });
    expect(response.status).toBe(400);
    const message = (response.body as { error: { message: string } }).error.message;
    expect(message).toContain('email');
    expect(message).not.toContain('nonsense');
  });
});
