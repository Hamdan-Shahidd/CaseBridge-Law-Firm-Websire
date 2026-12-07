import { DEFAULT_SETTINGS } from '@casebridge/shared';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { data } from '../../../test/booking.js';
import { useTestDatabase } from '../../../test/db.js';
import { createTestContext, createUser, signInAs } from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/model.js';

useTestDatabase();

const { app, mailer, notifier } = createTestContext({ env: { LOGIN_RATE_LIMIT_MAX: '100' } });

const mine = {
  name: 'Example Law Chambers',
  city: 'Karachi',
  email: 'hello@example.test',
  phone: '+92 21 1234567',
  address: '1 Example Road',
  officeHours: [
    { day: 5, open: '09:00', close: '12:30' },
    { day: 1, open: '09:00', close: '17:00' },
  ],
};

describe('firm details', () => {
  it('are the demonstration values until an Admin saves, then public to all', async () => {
    const read = async () => data(await request(app).get('/api/v1/public/settings').expect(200));
    expect(await read()).toEqual({ settings: DEFAULT_SETTINGS });
    const { agent } = await signInAs(app, 'admin');

    await agent.put('/api/v1/admin/settings').send(mine).expect(200);

    expect(await read()).toEqual({
      settings: { ...mine, officeHours: [...mine.officeHours].reverse() },
    });
    expect(await AuditLogModel.countDocuments({ action: 'settings.update' })).toBe(1);
  });

  it('name the firm in the emails that follow', async () => {
    const { agent } = await signInAs(app, 'admin');
    await agent.put('/api/v1/admin/settings').send(mine).expect(200);
    await createUser({ role: 'staff' });

    await agent
      .post('/api/v1/admin/users')
      .send({ name: 'New Clerk', email: 'new.clerk@example.test', role: 'staff' })
      .expect(201);
    await notifier.idle();

    expect(mailer.sent.at(-1)?.subject).toBe('Your Example Law Chambers account');
  });

  it.each([
    ['no name', { name: ' ' }],
    ['a bad email', { email: 'nobody' }],
    ['closing before opening', { officeHours: [{ day: 1, open: '17:00', close: '09:00' }] }],
    ['a day twice', { officeHours: [mine.officeHours[1], mine.officeHours[1]] }],
  ])('refuses %s', async (_name, change) => {
    const { agent } = await signInAs(app, 'admin');

    await agent
      .put('/api/v1/admin/settings')
      .send({ ...mine, ...change })
      .expect(400);
  });
});
