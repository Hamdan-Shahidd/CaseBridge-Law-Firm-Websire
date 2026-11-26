import type { Mailer, MailMessage } from '../modules/notify/mailer.js';

export interface FakeMailer extends Mailer {
  readonly sent: MailMessage[];
  /** Makes the next `count` sends throw, as an SMTP outage would. */
  failNext(count: number): void;
}

export function createFakeMailer(): FakeMailer {
  const sent: MailMessage[] = [];
  let failures = 0;

  return {
    sent,
    failNext(count) {
      failures = count;
    },
    send(message) {
      if (failures > 0) {
        failures -= 1;
        return Promise.reject(new Error('SMTP connection refused'));
      }
      sent.push(message);
      return Promise.resolve();
    },
  };
}
