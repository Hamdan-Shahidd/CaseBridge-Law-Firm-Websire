import mongoose from 'mongoose';
import { Writable } from 'node:stream';
import { pino } from 'pino';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../../../config/env.js';
import { useTestDatabase } from '../../../test/db.js';
import { createFakeMailer } from '../../../test/fake-mailer.js';
import { MINUTE, useFakeClock } from '../../../test/helpers.js';
import { NotificationModel } from '../model.js';
import { createNotifier } from '../notifier.js';
import { renderTemplate } from '../templates.js';

useTestDatabase();

afterEach(() => {
  vi.useRealTimers();
});

const env = loadEnv({
  MONGODB_URI: 'mongodb://localhost:27017/x',
  CORS_ORIGINS: 'http://localhost:5173',
  APP_URL: 'http://localhost:5173',
  JWT_ACCESS_SECRET: 'test-only-secret-that-is-long-enough-for-hs256',
});

function capturingLogger() {
  const lines: Record<string, unknown>[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      lines.push(JSON.parse(chunk.toString()) as Record<string, unknown>);
      done();
    },
  });
  return { logger: pino({ level: 'info' }, stream), lines };
}

const passwordChanged = {
  to: 'zara@example.test',
  templateKey: 'password-changed' as const,
  data: { name: 'Zara' },
};

describe('notify', () => {
  it('renders the template, sends it once and records the delivery', async () => {
    const mailer = createFakeMailer();
    const notifier = createNotifier({ env, logger: pino({ level: 'silent' }), mailer });

    await notifier.notify(passwordChanged);
    await notifier.idle();

    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]).toMatchObject({ to: 'zara@example.test' });
    expect(mailer.sent[0]?.text).toContain('Zara');
    const record = await NotificationModel.findOne().lean();
    expect(record).toMatchObject({ deliveryStatus: 'sent', attempts: 1 });
  });

  it('retries a failed send 3 times, then marks it failed and logs each failure', async () => {
    const clock = useFakeClock();
    const mailer = createFakeMailer();
    const { logger, lines } = capturingLogger();
    const notifier = createNotifier({ env, logger, mailer });
    mailer.failNext(4);

    await notifier.notify(passwordChanged);
    await notifier.idle();
    expect(await NotificationModel.findOne().lean()).toMatchObject({
      deliveryStatus: 'pending',
      attempts: 1,
    });

    expect(await notifier.processOutbox()).toBe(0);
    clock.advance(MINUTE + 1000);
    expect(await notifier.processOutbox()).toBe(1);
    clock.advance(5 * MINUTE + 1000);
    expect(await notifier.processOutbox()).toBe(1);
    clock.advance(30 * MINUTE + 1000);
    expect(await notifier.processOutbox()).toBe(1);
    clock.advance(60 * MINUTE);
    expect(await notifier.processOutbox()).toBe(0);

    expect(mailer.sent).toHaveLength(0);
    expect(await NotificationModel.findOne().lean()).toMatchObject({
      deliveryStatus: 'failed',
      attempts: 4,
    });
    const failures = lines.filter((line) => line.msg === 'Email send failed');
    expect(failures).toHaveLength(4);
    expect(JSON.stringify(lines)).not.toContain('zara@example.test');
  });

  it('succeeds on a retry after a temporary failure', async () => {
    const clock = useFakeClock();
    const mailer = createFakeMailer();
    const notifier = createNotifier({ env, logger: pino({ level: 'silent' }), mailer });
    mailer.failNext(1);

    await notifier.notify(passwordChanged);
    await notifier.idle();
    clock.advance(MINUTE + 1000);
    await notifier.processOutbox();

    expect(mailer.sent).toHaveLength(1);
    expect(await NotificationModel.findOne().lean()).toMatchObject({
      deliveryStatus: 'sent',
      attempts: 2,
    });
  });
});

describe('renderTemplate', () => {
  it('fills in the variables', () => {
    const message = renderTemplate(
      { subject: { en: 'Hello {{name}}' }, body: { en: 'Link: {{link}}' } },
      { name: 'Ali', link: 'http://localhost:5173/x#token=abc' },
      'en',
    );

    expect(message).toEqual({
      subject: 'Hello Ali',
      text: 'Link: http://localhost:5173/x#token=abc',
    });
  });

  it('falls back to English when there is no Urdu version', () => {
    const message = renderTemplate({ subject: { en: 'Hello' }, body: { en: 'Body' } }, {}, 'ur');

    expect(message.subject).toBe('Hello');
  });

  it('fails loudly on a missing variable instead of sending a broken email', () => {
    expect(() =>
      renderTemplate({ subject: { en: 'Hi {{name}}' }, body: { en: 'x' } }, {}, 'en'),
    ).toThrow();
  });
});

describe('attachments', () => {
  it('are stored with the email, so a retry sends the same file', async () => {
    const clock = useFakeClock();
    const mailer = createFakeMailer();
    const notifier = createNotifier({ env, logger: pino({ level: 'silent' }), mailer });
    const attachments = [
      { filename: 'consultation.ics', contentType: 'text/calendar', content: 'BEGIN:VCALENDAR' },
    ];
    mailer.failNext(1);

    await notifier.notify({ ...passwordChanged, attachments });
    await notifier.idle();
    clock.advance(2 * MINUTE);
    await notifier.processOutbox();

    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]?.attachments).toEqual(attachments);
  });
});

describe('queue and flush', () => {
  const setUp = () => {
    const mailer = createFakeMailer();
    return { mailer, notifier: createNotifier({ env, logger: pino({ level: 'silent' }), mailer }) };
  };

  it('leaves no email behind when the transaction is rolled back', async () => {
    const { mailer, notifier } = setUp();

    await expect(
      mongoose.connection.transaction(async (session) => {
        await notifier.queue(passwordChanged, session);
        throw new Error('the change failed');
      }),
    ).rejects.toThrow('the change failed');
    await notifier.processOutbox();

    expect(await NotificationModel.countDocuments()).toBe(0);
    expect(mailer.sent).toHaveLength(0);
  });

  it('sends nothing until flushed, then sends once', async () => {
    const { mailer, notifier } = setUp();

    const id = await mongoose.connection.transaction((session) =>
      notifier.queue(passwordChanged, session),
    );
    expect(mailer.sent).toHaveLength(0);
    notifier.flush([id]);
    notifier.flush([id]);
    await notifier.idle();

    expect(mailer.sent).toHaveLength(1);
  });

  it('is sent by the worker if the process died before flushing', async () => {
    const { mailer, notifier } = setUp();

    await mongoose.connection.transaction((session) => notifier.queue(passwordChanged, session));
    await notifier.processOutbox();

    expect(mailer.sent).toHaveLength(1);
  });
});
