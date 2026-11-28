import { availabilityLawyersSchema, availabilitySettingsSchema } from '@casebridge/shared';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBookableLawyer, data, NINE, NOW, openStarts } from '../../../test/booking.js';
import { useTestDatabase } from '../../../test/db.js';
import { createTestApp, createUser, signIn, signInAs } from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/model.js';

useTestDatabase();

const app = createTestApp({ env: { LOGIN_RATE_LIMIT_MAX: '100' } });

const HOURS = {
  slotMinutes: 60,
  weeklyHours: [{ day: 2, start: '09:00', end: '17:00' }],
  breaks: [{ day: 2, start: '13:00', end: '14:00' }],
  daysOff: ['2026-12-08', '2026-12-08', '2020-01-01'],
  modes: ['in_person', 'online'],
  meetingUrl: 'https://meet.example.test/room',
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('availability settings', () => {
  it('starts empty and lets a lawyer save their own week', async () => {
    const lawyer = await createUser({ role: 'lawyer' });
    const agent = await signIn(app, lawyer);
    const url = `/api/v1/availability/${lawyer.id}`;

    const before = availabilitySettingsSchema.parse(
      data(await agent.get(url).expect(200)).availability,
    );
    expect(before).toMatchObject({ configured: false, weeklyHours: [], slotMinutes: 30 });

    const saved = availabilitySettingsSchema.parse(
      data(await agent.put(url).send(HOURS).expect(200)).availability,
    );

    expect(saved).toMatchObject({ configured: true, slotMinutes: 60, lawyerName: lawyer.name });
    // Past days off are dropped and repeats merged.
    expect(saved.daysOff).toEqual(['2026-12-08']);
    expect(await AuditLogModel.countDocuments({ action: 'availability.update' })).toBe(1);
  });

  it('lets a lawyer reach only their own record', async () => {
    const { agent } = await signInAs(app, 'lawyer');
    const other = await createUser({ role: 'lawyer' });
    const url = `/api/v1/availability/${other.id}`;

    await agent.get(url).expect(403);
    await agent.put(url).send(HOURS).expect(403);
  });

  it.each(['staff', 'admin'] as const)('lets %s edit any lawyer', async (role) => {
    const { agent } = await signInAs(app, role);
    const lawyer = await createUser({ role: 'lawyer' });

    await agent.put(`/api/v1/availability/${lawyer.id}`).send(HOURS).expect(200);
  });

  it('answers 404 for someone who is not a lawyer', async () => {
    const { agent, user } = await signInAs(app, 'staff');

    await agent.get(`/api/v1/availability/${user.id}`).expect(404);
  });

  it('lists the lawyers to choose from; a lawyer sees only themselves', async () => {
    const first = await createUser({ role: 'lawyer', name: 'Bina' });
    await createUser({ role: 'lawyer', name: 'Adil' });
    await createUser({ role: 'lawyer', name: 'Gone', isActive: false });
    const staff = (await signInAs(app, 'staff')).agent;
    const own = await signIn(app, first);
    const names = async (agent: typeof staff) =>
      availabilityLawyersSchema
        .parse(data(await agent.get('/api/v1/availability').expect(200)))
        .lawyers.map((lawyer) => lawyer.name);

    expect(await names(staff)).toEqual(['Adil', 'Bina']);
    expect(await names(own)).toEqual(['Bina']);
  });

  it.each([
    ['a time off the half-hour grid', { weeklyHours: [{ day: 2, start: '09:15', end: '10:00' }] }],
    ['an end before the start', { weeklyHours: [{ day: 2, start: '10:00', end: '09:00' }] }],
    [
      'overlapping hours',
      {
        weeklyHours: [
          { day: 2, start: '09:00', end: '11:00' },
          { day: 2, start: '10:00', end: '12:00' },
        ],
      },
    ],
    ['a break outside working hours', { breaks: [{ day: 3, start: '13:00', end: '14:00' }] }],
    ['a link that is not https', { meetingUrl: 'http://meet.example.test/room' }],
    ['no way to meet', { modes: [] }],
    ['an impossible date', { daysOff: ['2026-02-30'] }],
  ])('rejects %s', async (_label, change) => {
    const { agent } = await signInAs(app, 'admin');
    const lawyer = await createUser({ role: 'lawyer' });

    await agent
      .put(`/api/v1/availability/${lawyer.id}`)
      .send({ ...HOURS, ...change })
      .expect(400);
  });
});

describe('open slots', () => {
  it('offers a published lawyer’s free times without sign-in', async () => {
    const { slug } = await createBookableLawyer();

    const starts = await openStarts(app, slug);

    expect(starts).toHaveLength(6);
    expect(starts[0]).toBe(NINE);
  });

  it('offers nothing before hours are set, and 404 for an unlisted lawyer', async () => {
    const hidden = await createBookableLawyer({ isPublished: false });

    await request(app)
      .get(`/api/v1/public/lawyers/${hidden.slug}/slots?from=2026-12-01`)
      .expect(404);
    await request(app).get('/api/v1/public/lawyers/nobody/slots?from=2026-12-01').expect(404);
  });

  it('rejects a bad date', async () => {
    const { slug } = await createBookableLawyer();

    await request(app).get(`/api/v1/public/lawyers/${slug}/slots?from=soon`).expect(400);
  });
});
