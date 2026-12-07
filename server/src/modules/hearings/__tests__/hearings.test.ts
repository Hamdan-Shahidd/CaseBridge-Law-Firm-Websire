import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { errorCode } from '../../../test/booking.js';
import { seedCase } from '../../../test/cases.js';
import { useTestDatabase } from '../../../test/db.js';
import { createTestContext, createUser, signIn } from '../../../test/helpers.js';
import { hearingOf, NOW, pakistan, schedule, TODAY, TOMORROW } from '../../../test/hearings.js';
import { AuditLogModel } from '../../audit/model.js';
import { CaseEventModel } from '../../cases/events.model.js';
import { CaseModel } from '../../cases/model.js';
import { ClientModel } from '../../clients/model.js';
import { NotificationModel } from '../../notify/model.js';
import { HearingModel } from '../model.js';

useTestDatabase();

const { app, mailer, notifier } = createTestContext({
  env: { LOGIN_RATE_LIMIT_MAX: '1000', RATE_LIMIT_MAX: '5000' },
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  mailer.sent.length = 0;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const sent = async () => {
  await notifier.idle();
  return mailer.sent;
};
const events = (caseId: string) =>
  CaseEventModel.find({ caseId, type: /^hearing_/ })
    .sort({ _id: 1 })
    .lean();
const audits = async (action: string) =>
  (await AuditLogModel.find({ action }).lean()).map((entry): unknown => entry.meta);

describe('adding a hearing', () => {
  it('saves it, emails the client with a calendar file and writes the timeline', async () => {
    const seeded = await seedCase();

    const { hearing } = await schedule(app, seeded, { date: '2026-12-01' });
    const emails = await sent();

    expect(hearing).toMatchObject({
      caseId: seeded.id,
      date: '2026-12-01',
      time: '09:00',
      court: 'Civil Court, Lahore',
      purpose: 'Arguments',
      status: 'scheduled',
      sequence: 0,
      history: [],
    });
    expect(emails.map((mail) => mail.to)).toEqual([seeded.clientUser.email]);
    expect(emails[0]?.text).toContain('Tuesday 1 December 2026, 09:00 (Pakistan time)');
    expect(emails[0]?.text).toContain('Civil Court, Lahore');
    expect(emails[0]?.attachments?.[0]?.content).toContain('DTSTART:20261201T040000Z');
    const [event] = await events(seeded.id);
    expect(event).toMatchObject({ type: 'hearing_scheduled', visibleToClient: true });
    expect(event?.hearing).toMatchObject({ date: '2026-12-01', time: '09:00' });
    expect(await audits('hearing.create')).toEqual([{ caseId: seeded.id }]);
  });

  it('says so when no time is fixed, with an all-day calendar entry', async () => {
    const seeded = await seedCase();

    await schedule(app, seeded, { date: '2026-12-01', time: null });
    const [mail] = await sent();

    expect(mail?.text).toContain('Tuesday 1 December 2026, time not fixed');
    expect(mail?.attachments?.[0]?.content).toContain('DTSTART;VALUE=DATE:20261201');
  });

  it('emails every active client of the case and no one else', async () => {
    const seeded = await seedCase();
    const second = await createUser({ role: 'client' });
    const gone = await createUser({ role: 'client', isActive: false });
    for (const user of [second, gone]) {
      const client = await ClientModel.create({
        userId: user._id,
        name: user.name,
        email: user.email,
      });
      await CaseModel.updateOne({ _id: seeded.record._id }, { $push: { clientIds: client._id } });
    }

    await schedule(app, seeded, { date: '2026-12-01' });

    expect((await sent()).map((mail) => mail.to).sort()).toEqual(
      [seeded.clientUser.email, second.email].sort(),
    );
  });

  it.each<[object, string]>([
    [{ date: '2026-12-01' }, 'no purpose'],
    [{ date: '2026-13-01', purpose: 'Arguments' }, 'no such date'],
    [{ date: '2026-12-01', time: '25:00', purpose: 'Arguments' }, 'no such time'],
  ])('refuses %j (%s)', async (body) => {
    const seeded = await seedCase();
    const agent = await signIn(app, seeded.lawyer);

    await agent.post(`/api/v1/cases/${seeded.id}/hearings`).send(body).expect(400);
    expect(await sent()).toHaveLength(0);
  });

  it('refuses a past date and a closed case', async () => {
    const open = await seedCase();
    const closed = await seedCase({ status: 'closed' });
    const add = async (seeded: typeof open, date: string) =>
      (await signIn(app, seeded.lawyer))
        .post(`/api/v1/cases/${seeded.id}/hearings`)
        .send({ date, purpose: 'Arguments' })
        .expect(409);

    expect(errorCode(await add(open, '2026-11-27'))).toBe('HEARING_DATE_PAST');
    expect(errorCode(await add(closed, '2026-12-01'))).toBe('CASE_CLOSED');
    expect(await HearingModel.countDocuments()).toBe(0);
  });
});

describe('moving a hearing', () => {
  const REASON = 'The presiding officer is on leave';
  const move = { date: '2026-12-08', time: '11:30', reason: REASON, sequence: 0 };

  async function scheduled() {
    const seeded = await seedCase();
    const added = await schedule(app, seeded, { date: '2026-12-01' });
    await sent();
    mailer.sent.length = 0;
    return { seeded, ...added, url: `/api/v1/hearings/${added.hearing.id}/reschedule` };
  }

  it('requires a reason', async () => {
    const { agent, url, hearing } = await scheduled();

    await agent.post(url).send({ date: '2026-12-08', sequence: 0 }).expect(400);
    await agent
      .post(url)
      .send({ ...move, reason: '   ' })
      .expect(400);

    expect((await HearingModel.findById(hearing.id))?.date).toBe('2026-12-01');
    expect(await sent()).toHaveLength(0);
  });

  it('keeps history, emails both dates without the reason and writes the timeline', async () => {
    const { seeded, agent, url } = await scheduled();

    const changed = hearingOf(await agent.post(url).send(move).expect(200));
    const emails = await sent();

    expect(changed).toMatchObject({ date: '2026-12-08', time: '11:30', sequence: 1 });
    expect(changed.history).toEqual([
      expect.objectContaining({
        oldDate: '2026-12-01',
        oldTime: '09:00',
        newDate: '2026-12-08',
        newTime: '11:30',
        reason: REASON,
        changedByName: seeded.lawyer.name,
      }),
    ]);
    expect(emails.map((mail) => mail.to)).toEqual([seeded.clientUser.email]);
    expect(emails[0]?.text).toContain('Tuesday 1 December 2026, 09:00');
    expect(emails[0]?.text).toContain('Tuesday 8 December 2026, 11:30');
    expect(JSON.stringify(emails)).not.toContain(REASON);
    expect(emails[0]?.attachments?.[0]?.content).toContain('SEQUENCE:1');
    const [, event] = await events(seeded.id);
    expect(event).toMatchObject({ type: 'hearing_rescheduled', visibleToClient: true });
    expect(event?.hearing).toMatchObject({
      previousDate: '2026-12-01',
      previousTime: '09:00',
      date: '2026-12-08',
      time: '11:30',
    });
    expect(JSON.stringify(event)).not.toContain(REASON);
    expect(await audits('hearing.reschedule')).toEqual([{ caseId: seeded.id }]);
  });

  it('counts a change of time alone as a change', async () => {
    const { agent, url } = await scheduled();

    await agent
      .post(url)
      .send({ ...move, date: '2026-12-01', time: '14:00' })
      .expect(200);

    expect(await sent()).toHaveLength(1);
  });

  it('refuses the same date and time, a past date and an out-of-date screen', async () => {
    const { agent, url } = await scheduled();
    const refuse = async (body: object) =>
      errorCode(
        await agent
          .post(url)
          .send({ ...move, ...body })
          .expect(409),
      );

    expect(await refuse({ date: '2026-12-01', time: '09:00' })).toBe('HEARING_SAME_TIME');
    expect(await refuse({ date: '2026-11-27' })).toBe('HEARING_DATE_PAST');
    expect(await refuse({ sequence: 3 })).toBe('HEARING_CHANGED');
    expect(await sent()).toHaveLength(0);
  });

  it('lets only one of two simultaneous moves through', async () => {
    const { agent, url, hearing } = await scheduled();

    const results = await Promise.all([
      agent.post(url).send(move),
      agent.post(url).send({ ...move, date: '2026-12-15' }),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await HearingModel.findById(hearing.id))?.history).toHaveLength(1);
    expect(await sent()).toHaveLength(1);
  });

  it('sends nothing if the change cannot be saved', async () => {
    const { agent, url, hearing } = await scheduled();
    const queued = await NotificationModel.countDocuments();
    vi.spyOn(CaseEventModel, 'create').mockRejectedValue(new Error('the disk is full'));

    await agent.post(url).send(move).expect(500);

    expect((await HearingModel.findById(hearing.id))?.date).toBe('2026-12-01');
    expect(await NotificationModel.countDocuments()).toBe(queued);
    expect(await sent()).toHaveLength(0);
  });
});

describe('other changes', () => {
  async function scheduled(date = '2026-12-01') {
    const seeded = await seedCase();
    const added = await schedule(app, seeded, { date });
    await sent();
    mailer.sent.length = 0;
    return { seeded, ...added, url: `/api/v1/hearings/${added.hearing.id}` };
  }

  it('records a new court on the timeline without an email, as the date is unchanged', async () => {
    const { seeded, agent, url } = await scheduled();

    const changed = hearingOf(
      await agent.patch(url).send({ court: 'Sessions Court, Lahore' }).expect(200),
    );

    expect(changed).toMatchObject({ court: 'Sessions Court, Lahore', sequence: 0 });
    const [, event] = await events(seeded.id);
    expect(event).toMatchObject({ type: 'hearing_updated', visibleToClient: true });
    expect(event?.hearing?.court).toBe('Sessions Court, Lahore');
    expect(await sent()).toHaveLength(0);
    expect(await audits('hearing.update')).toEqual([{ caseId: seeded.id, fields: ['court'] }]);
  });

  it('cancels with a reason, emails the client without it and writes the timeline', async () => {
    const { seeded, agent, url } = await scheduled();
    await agent.post(`${url}/cancel`).send({ sequence: 0 }).expect(400);

    const cancelled = hearingOf(
      await agent
        .post(`${url}/cancel`)
        .send({ reason: 'Settled out of court', sequence: 0 })
        .expect(200),
    );
    const [mail] = await sent();

    expect(cancelled).toMatchObject({
      status: 'cancelled',
      cancelReason: 'Settled out of court',
      sequence: 1,
    });
    expect(mail?.to).toBe(seeded.clientUser.email);
    expect(mail?.text).toContain('will not take place');
    expect(mail?.text).not.toContain('Settled');
    expect(mail?.attachments?.[0]?.content).toContain('STATUS:CANCELLED');
    expect((await events(seeded.id)).map((e) => e.type)).toEqual([
      'hearing_scheduled',
      'hearing_cancelled',
    ]);
    expect(await audits('hearing.cancel')).toHaveLength(1);
  });

  it('records an outcome from the day of the hearing, shown on the timeline', async () => {
    const { seeded, url } = await scheduled(TOMORROW);
    const record = async () =>
      (await signIn(app, seeded.lawyer))
        .post(`${url}/outcome`)
        .send({ outcome: 'Adjourned for evidence', sequence: 0 });

    expect(errorCode(await record())).toBe('HEARING_NOT_YET');
    vi.setSystemTime(pakistan(TOMORROW, '13:00'));
    const held = hearingOf(await record());

    expect(held).toMatchObject({ status: 'held', outcome: 'Adjourned for evidence' });
    const [, event] = await events(seeded.id);
    expect(event).toMatchObject({
      type: 'hearing_held',
      title: 'Adjourned for evidence',
      visibleToClient: true,
    });
    expect(await audits('hearing.outcome')).toHaveLength(1);
    expect(await sent()).toHaveLength(0);
  });

  it('changes nothing once a hearing is held or cancelled', async () => {
    const { agent, url } = await scheduled(TODAY);
    await agent.post(`${url}/cancel`).send({ reason: 'Withdrawn', sequence: 0 }).expect(200);

    const attempts = await Promise.all([
      agent.post(`${url}/reschedule`).send({ date: '2026-12-08', reason: 'x', sequence: 1 }),
      agent.post(`${url}/cancel`).send({ reason: 'x', sequence: 1 }),
      agent.post(`${url}/outcome`).send({ outcome: 'x', sequence: 1 }),
      agent.patch(url).send({ purpose: 'x' }),
    ]);

    expect(attempts.map(errorCode)).toEqual(Array(4).fill('HEARING_NOT_SCHEDULED'));
  });
});
