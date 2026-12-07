import { expect, test } from '@playwright/test';
import { openCase } from '../support/api.js';
import { daysAhead, inWords, person } from '../support/data.js';
import { ACCOUNTS } from '../support/env.js';
import { theEmail } from '../support/mail.js';
import { signIn } from '../support/ui.js';

test('staff move a hearing and the client is emailed the new date', async ({ page }) => {
  // Room for the whole minute the email may take, on top of the clicks.
  test.setTimeout(120_000);
  const client = person('Hina');
  const record = await openCase(client, `Rent matter ${client.id}`);
  const first = daysAhead(7);
  const second = daysAhead(14);
  const added = await record.staff.post(`/api/v1/cases/${record.id}/hearings`, {
    data: { date: first, time: '09:00', purpose: 'Arguments' },
  });
  expect(added.ok()).toBe(true);
  const reason = `The presiding officer is on leave ${client.id}`;

  await signIn(page, ACCOUNTS.staff.email, 'Staff dashboard');
  await page.goto(`/app/cases/${record.id}?tab=hearings`);
  await page.getByRole('button', { name: /^Reschedule the hearing of/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('New date').fill(second);
  await dialog.getByLabel('New time').fill('11:30');
  await dialog.getByLabel('Reason').fill(reason);
  await dialog.getByRole('button', { name: 'Move and email the client' }).click();
  await expect(page.getByText('The hearing was moved')).toBeVisible();

  // Within the minute the spec allows, naming both dates and never the reason.
  const email = await theEmail(client.email, /^New hearing date/, 60_000);
  expect(email.Text).toContain(inWords(second));
  expect(email.Text).toContain(inWords(first));
  expect(email.Text).toContain('11:30');
  expect(email.Text).not.toContain(reason);
});
