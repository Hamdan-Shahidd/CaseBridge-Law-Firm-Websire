import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runDueJobs } from '../../../jobs/run-due-jobs.js';
import { seedCase } from '../../../test/cases.js';
import { useTestDatabase } from '../../../test/db.js';
import { createTestContext, signIn, silentLogger } from '../../../test/helpers.js';
import { NOW, pakistan, schedule, TODAY, TOMORROW } from '../../../test/hearings.js';
import { CaseModel } from '../../cases/model.js';

useTestDatabase();

const { app, env, mailer, notifier } = createTestContext({
  env: { LOGIN_RATE_LIMIT_MAX: '1000', RATE_LIMIT_MAX: '5000' },
});
const DATE = '2026-12-01';
const DAY_BEFORE = '2026-11-30';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});

afterEach(() => {
  vi.useRealTimers();
});

/** Adds a hearing and forgets the "new hearing" email. */
async function scheduled(input: { date: string; time?: string | null } = { date: DATE }) {
  const seeded = await seedCase();
  const added = await schedule(app, seeded, input);
  await notifier.idle();
  mailer.sent.length = 0;
  return { seeded, ...added };
}

async function runAt(date: string, time: string, times = 1) {
  vi.setSystemTime(pakistan(date, time));
  await Promise.all(
    Array.from({ length: times }, () => runDueJobs({ env, notifier, logger: silentLogger })),
  );
  await notifier.idle();
  return mailer.sent.map((mail) => mail.to).sort();
}

describe('the day-before reminder', () => {
  it('goes once to the client and the lawyer from 09:00, however many runs overlap', async () => {
    const { seeded } = await scheduled();
    const both = [seeded.clientUser.email, seeded.lawyer.email].sort();

    expect(await runAt(DAY_BEFORE, '08:59')).toEqual([]);
    expect(await runAt(DAY_BEFORE, '09:00', 4)).toEqual(both);
    expect(await runAt(DAY_BEFORE, '18:00')).toEqual(both);
    const toClient = mailer.sent.find((mail) => mail.to === seeded.clientUser.email);
    const toLawyer = mailer.sent.find((mail) => mail.to === seeded.lawyer.email);
    expect(toClient?.subject).toMatch(/^Reminder/);
    expect(toClient?.text).toContain('Tuesday 1 December 2026, 09:00 (Pakistan time)');
    expect(toLawyer?.text).toContain(seeded.record.title);
    expect(toLawyer?.text).toContain(seeded.clientUser.name);
  });

  it('is sent again for the new date after a move', async () => {
    const { seeded, hearing } = await scheduled();
    await runAt(DAY_BEFORE, '09:00');
    const agent = await signIn(app, seeded.lawyer);
    await agent
      .post(`/api/v1/hearings/${hearing.id}/reschedule`)
      .send({ date: '2026-12-10', time: '09:00', reason: 'Leave', sequence: 0 })
      .expect(200);
    await notifier.idle();
    mailer.sent.length = 0;

    expect(await runAt('2026-12-01', '09:00')).toEqual([]);
    expect(await runAt('2026-12-09', '09:00')).toHaveLength(2);
  });

  it.each([
    ['cancel', { reason: 'Withdrawn', sequence: 0 }],
    ['outcome', { outcome: 'Done early', sequence: 0 }],
  ])('is not sent after %s', async (action, body) => {
    const { seeded, hearing } = await scheduled({ date: TOMORROW });
    if (action === 'outcome') vi.setSystemTime(pakistan(TOMORROW, '00:01'));
    const agent = await signIn(app, seeded.lawyer);
    await agent.post(`/api/v1/hearings/${hearing.id}/${action}`).send(body).expect(200);
    await notifier.idle();
    mailer.sent.length = 0;

    expect(await runAt(TOMORROW, '00:05')).toEqual([]);
  });

  it('is not sent for a hearing added on its own day', async () => {
    await scheduled({ date: TODAY, time: '15:00' });

    expect(await runAt(TODAY, '09:30')).toEqual([]);
  });

  it('goes at the next run for a hearing added after 09:00 the day before', async () => {
    vi.setSystemTime(pakistan(TODAY, '16:00'));
    await scheduled({ date: TOMORROW });

    expect(await runAt(TODAY, '16:05')).toHaveLength(2);
  });

  it('is dropped when under two hours are left', async () => {
    vi.setSystemTime(pakistan(TODAY, '23:00'));
    await scheduled({ date: TOMORROW, time: null });

    expect(await runAt(TODAY, '23:05')).toEqual([]);
  });

  it('is not sent for a deactivated case', async () => {
    const { seeded } = await scheduled();
    await CaseModel.updateOne({ _id: seeded.record._id }, { isActive: false });

    expect(await runAt(DAY_BEFORE, '09:00')).toEqual([]);
  });
});
