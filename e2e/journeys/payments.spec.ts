/**
 * Paying with the demo switch on, so no Safepay account is needed: a visitor pays the fee to
 * book and gets it back on cancelling, and a client pays an invoice the firm raised.
 */
import { expect, test } from '@playwright/test';
import { openCase, signedIn } from '../support/api.js';
import { daysAhead, person } from '../support/data.js';
import { ACCOUNTS, WEB_URL } from '../support/env.js';
import { linkIn, theEmail } from '../support/mail.js';
import { signIn, someoneElse } from '../support/ui.js';

const OFF = { bookingCharge: 'none', consultationFee: 0, deposit: 0, demoMode: false };

async function setPayments(settings: object) {
  const admin = await signedIn(ACCOUNTS.admin.email);
  const response = await admin.put('/api/v1/admin/payment-settings', { data: settings });
  expect(response.ok()).toBe(true);
  await admin.dispose();
}

test.beforeAll(() =>
  setPayments({ bookingCharge: 'full', consultationFee: 500_000, deposit: 0, demoMode: true }),
);
// The other journeys book for free.
test.afterAll(() => setPayments(OFF));

test('a visitor pays the fee to book, and gets it back on cancelling', async ({ page }) => {
  test.setTimeout(120_000);
  const visitor = person('Rabia');

  await page.goto('/book');
  await page.getByRole('button', { name: 'Choose Ayesha Sample' }).click();
  const days = page.locator('[role="grid"] td:not([data-outside]) button:not([disabled])');
  await expect(page.locator('[role="grid"]')).toBeVisible();
  // Far enough ahead that the booking can still be cancelled online.
  if ((await days.count()) < 4) await page.getByRole('button', { name: /Next Month/ }).click();
  await days.nth(3).click();
  await page
    .locator('button[aria-pressed]')
    .filter({ hasText: /^\d{2}:\d{2}$/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Continue with this time' }).click();
  await page.getByLabel('Your name').fill(visitor.name);
  await page.getByLabel('Phone').fill('+92 300 1234567');
  await page.getByLabel('Email').fill(visitor.email);
  await page.getByLabel('Briefly, what is it about?').fill('A made-up question about a shop.');
  await page.getByRole('button', { name: 'Review booking' }).click();
  await expect(page.getByRole('note')).toContainText('Rs 5,000 is payable online now');
  await page.getByRole('button', { name: 'Pay Rs 5,000 and book' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Demo payment' })).toBeVisible();
  await page.getByRole('button', { name: 'Simulate a successful payment' }).click();
  await expect(page.getByText('Your consultation is booked')).toBeVisible();
  await theEmail(visitor.email, /^Payment received: Rs 5,000/);

  const email = await theEmail(visitor.email, /^Your consultation:/);
  await page.goto(linkIn(email, `${WEB_URL}/bookings/`));
  await page.getByRole('button', { name: 'Cancel booking' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel booking' }).click();
  await expect(page.getByText('This consultation is cancelled.')).toBeVisible();
  await theEmail(visitor.email, /^Refund of Rs 5,000/);
});

test('a client pays an invoice the firm raised', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const client = person('Sadia');
  const record = await openCase(client, `Rent matter ${client.id}`);

  await signIn(page, ACCOUNTS.lawyer.email, 'Lawyer dashboard');
  await page.goto(`/app/cases/${record.id}?tab=billing`);
  await page.getByRole('button', { name: 'Set agreement' }).click();
  await page.getByLabel('Rate or fee (Rs)').fill('10,000');
  await page.getByRole('button', { name: 'Save agreement' }).click();
  await expect(page.getByText('Rs 10,000 an hour')).toBeVisible();

  await page.getByRole('button', { name: 'Log time' }).click();
  const timeForm = page.getByRole('dialog');
  await timeForm.getByLabel('Minutes').fill('90');
  await timeForm.getByLabel('Work done').fill('Read the file and wrote to the landlord');
  await timeForm.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Not yet billed')).toBeVisible();

  await page.getByRole('button', { name: 'New invoice' }).click();
  const form = page.getByRole('dialog');
  await form.getByRole('checkbox', { name: /Read the file/ }).click();
  await form.getByLabel('Due date').fill(daysAhead(14));
  await form.getByRole('button', { name: 'Save draft invoice' }).click();
  await page.getByRole('button', { name: 'Issue and email the client' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /^INV-/ })).toBeVisible();
  const number = await page.getByRole('heading', { level: 1 }).innerText();
  await theEmail(client.email, /^Invoice INV-/);

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF' }).click();
  expect((await downloading).suggestedFilename()).toBe(`${number}.pdf`);

  const phone = await someoneElse(browser, { viewport: { width: 390, height: 844 } });
  await signIn(phone.page, client.email, 'Your portal');
  await phone.page.goto(`/portal/cases/${record.id}/invoices`);
  await expect(phone.page.getByText('Rs 15,000')).toBeVisible();
  await phone.page.getByRole('button', { name: 'Pay online' }).click();
  await phone.page.getByRole('button', { name: 'Simulate a successful payment' }).click();
  await expect(phone.page.getByText('The invoice is paid.')).toBeVisible();
  await phone.context.close();

  const office = await someoneElse(browser);
  await signIn(office.page, ACCOUNTS.admin.email, 'Admin dashboard');
  await office.page.goto('/app/payments');
  const row = office.page.getByRole('listitem').filter({ hasText: number });
  await expect(row).toContainText('Paid');
  await office.page.goto('/app/reports');
  // This month holds this invoice, and the fee from the journey above when both run.
  await expect(office.page.getByRole('table', { name: 'Money by month' })).toContainText(
    /Rs (15|20),000/,
  );
  await office.context.close();
});
