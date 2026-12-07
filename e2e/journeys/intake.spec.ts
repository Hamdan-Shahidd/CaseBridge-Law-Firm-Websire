import { expect, test } from '@playwright/test';
import { sendEnquiry } from '../support/api.js';
import { person, tag } from '../support/data.js';
import { ACCOUNTS, WEB_URL } from '../support/env.js';
import { linkIn, theEmail } from '../support/mail.js';
import { signIn, someoneElse } from '../support/ui.js';

test('staff run intake and open a case once a Lawyer clears it', async ({ page, browser }) => {
  const client = person('Imran');
  const title = `Shop tenancy ${client.id}`;
  await sendEnquiry(client);

  await signIn(page, ACCOUNTS.staff.email, 'Staff dashboard');
  await page.goto('/app/enquiries');
  await page.getByRole('button', { name: `Open enquiry from ${client.name}` }).click();
  await page.getByRole('link', { name: 'Start intake' }).click();
  await expect(page.getByLabel('Client name')).toHaveValue(client.name);
  await page.getByLabel('Name of opposing party 1').fill(`Other Party ${tag()}`);
  await page.getByRole('button', { name: 'Create intake' }).click();
  await page.getByRole('button', { name: 'Run conflict check' }).click();
  await expect(page.getByText('Checked on')).toBeVisible();
  const open = page.getByRole('button', { name: 'Open case and invite the client' });
  await expect(open).toBeDisabled();

  // The decision is a Lawyer's, made in their own browser.
  const lawyer = await someoneElse(browser);
  await signIn(lawyer.page, ACCOUNTS.lawyer.email, 'Lawyer dashboard');
  await lawyer.page.goto(new URL(page.url()).pathname);
  await lawyer.page.getByRole('button', { name: 'No conflict', exact: true }).click();
  await expect(lawyer.page.getByText('Marked “No conflict” by')).toBeVisible();
  await lawyer.context.close();

  await page.reload();
  await page.getByLabel('Case title').fill(title);
  await page.getByRole('checkbox', { name: ACCOUNTS.lawyer.name }).check();
  await open.click();

  await expect(page.getByText('A portal invite was sent to')).toBeVisible();
  await page.getByRole('link', { name: 'Go to the case' }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  const invite = await theEmail(client.email, /account/);
  expect(linkIn(invite, `${WEB_URL}/accept-invite`)).toContain('#token=');
});
