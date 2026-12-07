import { bookingResponseSchema } from '@casebridge/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createBookableLawyer,
  data,
  errorCode,
  holdSlot,
  MANAGE_LINK,
  NOW,
  VISITOR,
  type Held,
} from '../../../test/booking.js';
import { useTestDatabase } from '../../../test/db.js';
import { browser, createTestContext, createUser, signIn } from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/model.js';
import { AvailabilityModel } from '../../availability/model.js';
import { UserModel } from '../../users/model.js';
import { ConsultationModel } from '../model.js';

useTestDatabase();

const context = createTestContext({
  env: { BOOKING_RATE_LIMIT_MAX: '1000', LOGIN_RATE_LIMIT_MAX: '100' },
});
const { app, mailer, notifier } = context;
const MINUTES = 60_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  mailer.sent.length = 0;
});

afterEach(() => {
  vi.useRealTimers();
});

async function heldSlot(
  options: Parameters<typeof createBookableLawyer>[0] = {},
  mode: 'in_person' | 'online' = 'in_person',
) {
  const lawyer = await createBookableLawyer(options);
  const held = data<Held>(await holdSlot(app, lawyer.slug, undefined, { mode }).expect(201));
  const confirm = (body: Record<string, unknown> = {}, agent = browser(app)) =>
    agent
      .post(`/api/v1/public/bookings/${held.booking.id}/confirm`)
      .send({ ...VISITOR, holdToken: held.holdToken, ...body });
  return { lawyer, held, confirm };
}

const mailTo = (address: string) => mailer.sent.filter((message) => message.to === address);
/** Calendar files wrap long lines; this joins them again. */
const unfold = (text: string) => text.replace(/\r\n[ \t]/g, '');

describe('confirming a held slot', () => {
  it('books it and keeps the visitor’s details', async () => {
    const { held, confirm } = await heldSlot({ name: 'Ayesha Sample' });

    const response = await confirm().expect(200);

    const { booking } = bookingResponseSchema.parse(data(response));
    expect(booking).toMatchObject({
      status: 'confirmed',
      mode: 'in_person',
      lawyerName: 'Ayesha Sample',
      canChange: true,
    });
    expect(JSON.stringify(response.body)).not.toMatch(/Hash|token/i);
    const stored = await ConsultationModel.findById(held.booking.id).lean();
    expect(stored).toMatchObject({
      status: 'confirmed',
      holdExpiresAt: null,
      visitor: { name: VISITOR.name, email: VISITOR.email, phone: VISITOR.phone },
      summary: VISITOR.summary,
      reminderDueAt: new Date('2026-11-30T04:00:00.000Z'),
    });
    expect(await AuditLogModel.countDocuments({ action: 'consultation.confirm' })).toBe(1);
  });

  it('emails the visitor a calendar file and a link to change the booking', async () => {
    const { held, confirm } = await heldSlot({ name: 'Ayesha Sample' });

    await confirm().expect(200);
    await notifier.idle();

    const [mail] = mailTo(VISITOR.email);
    expect(mail?.text).toContain('Tuesday 1 December 2026, 09:00 to 09:30 (Pakistan time)');
    expect(mail?.text).toContain('Ayesha Sample');
    expect(mail?.text).toMatch(MANAGE_LINK);
    expect(mail?.text).toContain('does not make you a client');
    const [file] = mail?.attachments ?? [];
    expect(file?.filename).toBe('consultation.ics');
    expect(file?.contentType).toContain('text/calendar');
    const calendar = unfold(file?.content ?? '');
    expect(calendar).toContain('METHOD:PUBLISH');
    expect(calendar).toContain(`UID:${held.booking.id}@casebridge`);
    expect(calendar).toContain('SEQUENCE:0');
    expect(calendar).toContain('DTSTART:20261201T040000Z');
    expect(calendar).toContain('DTEND:20261201T043000Z');
  });

  it('tells the lawyer, without the issue summary', async () => {
    const { lawyer, confirm } = await heldSlot();

    await confirm().expect(200);
    await notifier.idle();

    const [mail] = mailTo(lawyer.user.email);
    expect(mail?.text).toContain(VISITOR.name);
    expect(mail?.text).not.toContain(VISITOR.summary);
    expect(mail?.attachments).toHaveLength(1);
  });

  it('sends the lawyer’s video link for an online meeting', async () => {
    const { confirm } = await heldSlot({}, 'online');

    await confirm().expect(200);
    await notifier.idle();

    const [mail] = mailTo(VISITOR.email);
    expect(mail?.text).toContain('https://meet.example.test/room');
    expect(unfold(mail?.attachments?.[0]?.content ?? '')).toContain(
      'LOCATION:https://meet.example.test/room',
    );
  });

  it('says the office will send a link when the lawyer has none', async () => {
    const { confirm } = await heldSlot({ meetingUrl: null }, 'online');

    await confirm().expect(200);
    await notifier.idle();

    expect(mailTo(VISITOR.email)[0]?.text).toContain('The office will send you a video link');
  });

  it('needs the hold’s secret', async () => {
    const { confirm } = await heldSlot();

    await confirm({ holdToken: 'x'.repeat(43) }).expect(404);
  });

  it('refuses after the 10 minutes', async () => {
    const { confirm } = await heldSlot();

    vi.setSystemTime(Date.now() + 10 * MINUTES + 1000);
    const response = await confirm().expect(409);

    expect(errorCode(response)).toBe('HOLD_EXPIRED');
    await notifier.idle();
    expect(mailer.sent).toHaveLength(0);
  });

  it('refuses a second confirmation', async () => {
    const { confirm } = await heldSlot();
    await confirm().expect(200);

    await confirm().expect(404);
  });

  it('rejects missing or bad details and keeps the hold', async () => {
    const { confirm } = await heldSlot();

    await confirm({ phone: '' }).expect(400);
    await confirm({ email: 'nope' }).expect(400);
    await confirm({ summary: 'short' }).expect(400);
    await confirm().expect(200);
  });

  it('sends no reminder date for a booking made within 24 hours', async () => {
    const { slug, user } = await createBookableLawyer();
    // Today is Friday; 14:00 in Karachi is four hours from now.
    await AvailabilityModel.updateOne(
      { lawyerId: user._id },
      { weeklyHours: [{ day: 5, start: '14:00', end: '15:00' }] },
    );
    const held = data<Held>(await holdSlot(app, slug, '2026-11-27T09:00:00.000Z').expect(201));

    await browser(app)
      .post(`/api/v1/public/bookings/${held.booking.id}/confirm`)
      .send({ ...VISITOR, holdToken: held.holdToken })
      .expect(200);

    const stored = await ConsultationModel.findById(held.booking.id).lean();
    expect(stored?.reminderDueAt).toBeNull();
  });

  it('ignores fields a visitor must not set', async () => {
    const { held, confirm } = await heldSlot();

    await confirm({ status: 'cancelled', start: '2027-01-01T00:00:00.000Z', userId: 'x' }).expect(
      200,
    );

    const stored = await ConsultationModel.findById(held.booking.id).lean();
    expect(stored).toMatchObject({ status: 'confirmed', userId: null });
    expect(stored?.start.toISOString()).toBe(held.booking.start);
  });
});

describe('creating an account while booking', () => {
  it('invites a new client and links the booking', async () => {
    const { held, confirm } = await heldSlot();

    await confirm({ createAccount: true }).expect(200);
    await notifier.idle();

    const account = await UserModel.findOne({ email: VISITOR.email }).lean();
    expect(account).toMatchObject({ role: 'client', name: VISITOR.name, passwordHash: null });
    expect(mailTo(VISITOR.email).some((mail) => mail.text.includes('/accept-invite#'))).toBe(true);
    const stored = await ConsultationModel.findById(held.booking.id).lean();
    expect(String(stored?.userId)).toBe(String(account?._id));
  });

  it('answers the same way when the email already has an account', async () => {
    await createUser({ role: 'staff', email: VISITOR.email });
    const { held, confirm } = await heldSlot();

    const response = await confirm({ createAccount: true }).expect(200);
    await notifier.idle();

    expect(bookingResponseSchema.parse(data(response)).booking.status).toBe('confirmed');
    expect(await UserModel.countDocuments({ email: VISITOR.email })).toBe(1);
    expect(mailTo(VISITOR.email).some((mail) => mail.text.includes('/accept-invite#'))).toBe(false);
    const stored = await ConsultationModel.findById(held.booking.id).lean();
    expect(stored?.userId).toBeNull();
  });

  it('links the booking to a signed-in client', async () => {
    const client = await createUser({ role: 'client' });
    const agent = await signIn(app, client);
    const { held, confirm } = await heldSlot();

    await confirm({}, agent).expect(200);

    const stored = await ConsultationModel.findById(held.booking.id).lean();
    expect(String(stored?.userId)).toBe(String(client._id));
  });
});

describe('booking in Urdu', () => {
  it('emails a visitor in the language they booked in', async () => {
    const { held, confirm } = await heldSlot({ name: 'Ayesha Sample' });

    await confirm({ language: 'ur' }).expect(200);
    await notifier.idle();

    const [mail] = mailTo(VISITOR.email);
    expect(mail?.subject).toContain('آپ کی مشاورت');
    expect(mail?.text).toContain('پاکستانی وقت');
    expect((await ConsultationModel.findById(held.booking.id).lean())?.language).toBe('ur');
  });
});
