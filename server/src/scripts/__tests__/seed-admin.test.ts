import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../../config/env.js';
import { UserModel } from '../../modules/users/model.js';
import { createNotifier } from '../../modules/notify/notifier.js';
import { useTestDatabase } from '../../test/db.js';
import { createFakeMailer } from '../../test/fake-mailer.js';
import { seedAdmin } from '../seed-admin.js';

useTestDatabase();

const env = loadEnv({
  MONGODB_URI: 'mongodb://localhost:27017/x',
  CORS_ORIGINS: 'http://localhost:5173',
  APP_URL: 'http://localhost:5173',
  JWT_ACCESS_SECRET: 'test-only-secret-that-is-long-enough-for-hs256',
});

function setup() {
  const mailer = createFakeMailer();
  const notifier = createNotifier({ env, logger: pino({ level: 'silent' }), mailer });
  return { mailer, notifier };
}

describe('seedAdmin', () => {
  it('creates an invited Admin, emails the link and returns it', async () => {
    const { mailer, notifier } = setup();

    const { link } = await seedAdmin(
      { name: 'Firm Owner', email: 'Owner@Example.test' },
      { env, notifier },
    );
    await notifier.idle();

    expect(link).toMatch(/^http:\/\/localhost:5173\/accept-invite#token=[A-Za-z0-9_-]{43}$/);
    expect(mailer.sent[0]?.text).toContain(link);
    const admin = await UserModel.findOne({ email: 'owner@example.test' }).lean();
    expect(admin).toMatchObject({ role: 'admin', isActive: true, passwordHash: null });
  });

  it('refuses to run when an active Admin already exists', async () => {
    const { notifier } = setup();
    await seedAdmin({ name: 'Firm Owner', email: 'owner@example.test' }, { env, notifier });

    await expect(
      seedAdmin({ name: 'Second', email: 'second@example.test' }, { env, notifier }),
    ).rejects.toThrow(/already exists/);
    expect(await UserModel.countDocuments({ role: 'admin' })).toBe(1);
  });
});
