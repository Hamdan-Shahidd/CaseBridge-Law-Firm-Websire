/** Reading the emails the app sent, from Mailpit. */
import { expect } from '@playwright/test';
import { MAIL_URL } from './env.js';

export interface Email {
  ID: string;
  Subject: string;
  Text: string;
}

async function matching(to: string, subject: RegExp): Promise<Email[]> {
  const query = encodeURIComponent(`to:${to}`);
  const found = await fetch(`${MAIL_URL}/api/v1/search?query=${query}&limit=50`);
  const { messages } = (await found.json()) as { messages: Email[] };
  return Promise.all(
    messages
      .filter((message) => subject.test(message.Subject))
      .map(async ({ ID }) => {
        const response = await fetch(`${MAIL_URL}/api/v1/message/${ID}`);
        return (await response.json()) as Email;
      }),
  );
}

/** Waits for the one email to this address with such a subject. */
export async function theEmail(to: string, subject: RegExp, timeout = 30_000): Promise<Email> {
  let found: Email[] = [];
  await expect
    .poll(async () => (found = await matching(to, subject)).length, {
      message: `one email to ${to} about ${subject.source}`,
      timeout,
    })
    .toBe(1);
  return found[0] as Email;
}

/** The first link in an email that starts with this. */
export function linkIn(email: Email, start: string): string {
  const link = email.Text.split(/\s+/).find((word) => word.startsWith(start));
  expect(link, `a link starting ${start}`).toBeDefined();
  return link as string;
}
