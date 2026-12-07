/**
 * The website assistant, with the AI service running its rule-based demo bot: no model, no key,
 * but the real widget, proxy, tools and booking rules.
 */
import { expect, test } from '@playwright/test';
import { person } from '../support/data.js';
import { ACCOUNTS } from '../support/env.js';
import { theEmail } from '../support/mail.js';
import { signIn, someoneElse } from '../support/ui.js';

const DECLINED = "I can't give legal advice.";

test('a visitor is refused advice, books through the chat and asks for a person', async ({
  page,
  browser,
}) => {
  const visitor = person('Hina');

  await page.goto('/');
  await page.getByRole('button', { name: 'Questions and booking' }).click();
  const panel = page.getByRole('dialog', { name: 'Website assistant' });
  const say = async (text: string) => {
    await panel.getByLabel('Your message').fill(text);
    await panel.getByRole('button', { name: 'Send' }).click();
  };

  await say('Will I win my case?');
  await expect(panel.getByRole('log')).toContainText(DECLINED);
  await say('kya main case jeet jaunga?');
  await expect(panel.getByRole('log')).toContainText('Main qanooni mashwara nahi de sakta.');

  await say('I would like to book a consultation');
  const times = panel.getByRole('list', { name: 'Open times (Pakistan time)' });
  await times.getByRole('button').first().click();
  await expect(panel.getByRole('log')).toContainText('I have held that time');
  await say(`${visitor.name}, ${visitor.email}, +92 300 1234567, a made-up question about a shop`);
  await expect(panel.getByText(/^Booked: /)).toBeVisible();
  await theEmail(visitor.email, /^Your consultation:/);

  await panel.getByRole('button', { name: 'Ask a person' }).click();
  await panel.getByLabel('Your name').fill(visitor.name);
  await panel.getByLabel('Email').fill(visitor.email);
  await panel.getByRole('button', { name: 'Send request' }).click();
  await expect(panel.getByText(/Your request has been sent/)).toBeVisible();

  // The team can read the conversation, and sees that a safeguard stepped in.
  const { context, page: staff } = await someoneElse(browser);
  await signIn(staff, ACCOUNTS.staff.email, 'Staff dashboard');
  await staff.goto('/app/chats');
  const row = staff.getByRole('row').filter({ hasText: 'Will I win my case?' });
  await expect(row).toContainText('Booked');
  await expect(row).toContainText('Asked for a person');
  await row.getByRole('link').click();
  await expect(staff.getByText('Legal advice declined').first()).toBeVisible();
  await context.close();
});
