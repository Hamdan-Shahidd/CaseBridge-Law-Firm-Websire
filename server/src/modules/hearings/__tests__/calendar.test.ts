import {
  caseResponseSchema,
  hearingFiltersSchema,
  hearingSchema,
  paginatedSchema,
} from '@casebridge/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { data } from '../../../test/booking.js';
import { seedCase } from '../../../test/cases.js';
import { useTestDatabase } from '../../../test/db.js';
import { createTestContext, createUser, signIn, signInAs } from '../../../test/helpers.js';
import { NOW, schedule } from '../../../test/hearings.js';
import { CaseModel } from '../../cases/model.js';

useTestDatabase();

const { app } = createTestContext({
  env: { LOGIN_RATE_LIMIT_MAX: '1000', RATE_LIMIT_MAX: '5000' },
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});

afterEach(() => {
  vi.useRealTimers();
});

const page = paginatedSchema(hearingSchema);
const DECEMBER = 'from=2026-12-01&to=2026-12-31';

async function firm() {
  const ayesha = await createUser({ role: 'lawyer', name: 'Ayesha' });
  const bilal = await createUser({ role: 'lawyer', name: 'Bilal' });
  const first = await seedCase({ lawyer: ayesha });
  const second = await seedCase({ lawyer: bilal, court: 'Family Court, Lahore' });
  await schedule(app, first, { date: '2026-12-02', time: '09:00', purpose: 'first' });
  await schedule(app, second, { date: '2026-12-02', time: null, purpose: 'untimed' });
  await schedule(app, second, { date: '2026-12-09', purpose: 'later' });
  await schedule(app, first, { date: '2027-01-05', purpose: 'next year' });
  return { ayesha, bilal, first, second, staff: (await signInAs(app, 'staff')).agent };
}

const purposes = async (agent: Awaited<ReturnType<typeof signIn>>, query: string) => {
  const response = await agent.get(`/api/v1/hearings?${query}`).expect(200);
  return page.parse(data(response)).items.map((hearing) => hearing.purpose);
};

describe('the calendar', () => {
  it('lists a period in order, a hearing without a time first on its day', async () => {
    const { staff } = await firm();

    expect(await purposes(staff, DECEMBER)).toEqual(['untimed', 'first', 'later']);
    expect(await purposes(staff, 'from=2026-12-09&to=2026-12-09')).toEqual(['later']);
  });

  it('filters by lawyer and by court, whatever the capitals', async () => {
    const { staff, ayesha } = await firm();

    expect(await purposes(staff, `${DECEMBER}&lawyerId=${ayesha.id}`)).toEqual(['first']);
    expect(await purposes(staff, `${DECEMBER}&court=family+court,+lahore`)).toEqual([
      'untimed',
      'later',
    ]);
  });

  it('shows a Lawyer only their own cases, whatever the filters', async () => {
    const { ayesha, bilal } = await firm();
    const agent = await signIn(app, ayesha);

    expect(await purposes(agent, DECEMBER)).toEqual(['first']);
    expect(await purposes(agent, `${DECEMBER}&lawyerId=${bilal.id}`)).toEqual([]);
  });

  it('leaves out cancelled hearings and deactivated cases', async () => {
    const { staff, first, second } = await firm();
    const added = await schedule(app, first, { date: '2026-12-20', purpose: 'dropped' });
    await added.agent
      .post(`/api/v1/hearings/${added.hearing.id}/cancel`)
      .send({ reason: 'Withdrawn', sequence: 0 })
      .expect(200);
    await CaseModel.updateOne({ _id: second.record._id }, { isActive: false });

    expect(await purposes(staff, DECEMBER)).toEqual(['first']);
  });

  it('refuses a period longer than two months or backwards', async () => {
    const { staff } = await firm();

    await staff.get('/api/v1/hearings?from=2026-12-01&to=2027-03-01').expect(400);
    await staff.get('/api/v1/hearings?from=2026-12-05&to=2026-12-01').expect(400);
    await staff.get('/api/v1/hearings').expect(400);
  });

  it('offers the courts and lawyers of the cases a person may see', async () => {
    const { staff, ayesha } = await firm();
    const filters = async (agent: Awaited<ReturnType<typeof signIn>>) =>
      hearingFiltersSchema.parse(data(await agent.get('/api/v1/hearings/filters').expect(200)));

    const all = await filters(staff);
    expect(all.courts).toEqual(['Civil Court, Lahore', 'Family Court, Lahore']);
    expect(all.lawyers.map((l) => l.name)).toEqual(['Ayesha', 'Bilal']);
    expect((await filters(await signIn(app, ayesha))).courts).toEqual(['Civil Court, Lahore']);
  });

  it('lists a case’s hearings, and names the next one on the case', async () => {
    const { staff, second } = await firm();

    const listed = await staff.get(`/api/v1/cases/${second.id}/hearings`).expect(200);
    expect(page.parse(data(listed)).items.map((h) => h.purpose)).toEqual(['later', 'untimed']);

    const record = await staff.get(`/api/v1/cases/${second.id}`).expect(200);
    expect(caseResponseSchema.parse(data(record)).case.nextHearing).toEqual({
      date: '2026-12-02',
      time: null,
      court: 'Family Court, Lahore',
    });
  });
});
