import { expect, test, type Page } from '@playwright/test';
import { person } from '../support/data.js';
import { WEB_URL } from '../support/env.js';
import { linkIn, theEmail } from '../support/mail.js';

/** Picks the second open day, turning to the next month if this one has too few left. */
async function pickADay(page: Page) {
  const days = page.locator('[role="grid"] td:not([data-outside]) button:not([disabled])');
  await expect(page.locator('[role="grid"]')).toBeVisible();
  if ((await days.count()) < 2) await page.getByRole('button', { name: /Next Month/ }).click();
  await days.nth(1).click();
}

test('a visitor books a consultation', async ({ page }) => {
  const visitor = person('Sana');

  await page.goto('/book');
  await page.getByRole('button', { name: 'Choose Ayesha Sample' }).click();
  await expect(page.getByText('Times are shown in Pakistan time.')).toBeVisible();
  await pickADay(page);
  // The times are the toggle buttons that read as a clock time.
  const times = page.locator('button[aria-pressed]').filter({ hasText: /^\d{2}:\d{2}$/ });
  const time = (await times.first().innerText()).trim();
  await times.first().click();
  await page.getByRole('button', { name: 'Continue with this time' }).click();

  await expect(page.getByText('This time is held for you for')).toBeVisible();
  await page.getByLabel('Your name').fill(visitor.name);
  await page.getByLabel('Phone').fill('+92 300 1234567');
  await page.getByLabel('Email').fill(visitor.email);
  await page.getByLabel('Briefly, what is it about?').fill('A made-up question about a shop.');
  await page.getByRole('button', { name: 'Review booking' }).click();
  await page.getByRole('button', { name: 'Confirm booking' }).click();

  await expect(page.getByText('Your consultation is booked.')).toBeVisible();
  const email = await theEmail(visitor.email, /^Your consultation:/);
  expect(email.Text).toContain(time);
  expect(email.Text).toContain('Ayesha Sample');
  // The link in the email opens this booking, where it can be moved or cancelled.
  await page.goto(linkIn(email, `${WEB_URL}/bookings/`));
  await expect(page.getByRole('button', { name: 'Choose a new time' })).toBeVisible();
});
