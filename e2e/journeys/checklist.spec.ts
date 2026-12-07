import { expect, test, type Page } from '@playwright/test';
import { openCase } from '../support/api.js';
import { PDF, person } from '../support/data.js';
import { ACCOUNTS } from '../support/env.js';
import { theEmail } from '../support/mail.js';
import { signIn, someoneElse } from '../support/ui.js';

const ITEMS = ['CNIC copy', 'Property papers', 'Rent agreement'];
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

/** One item of the checklist, found by its heading. */
const item = (page: Page, label: string) =>
  page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: label }) });

test('a client completes a document checklist from a phone', async ({ page, browser }) => {
  const client = person('Noor');
  const title = `Boundary matter ${client.id}`;
  const record = await openCase(client, title);

  // The office asks for three documents.
  await signIn(page, ACCOUNTS.staff.email, 'Staff dashboard');
  await page.goto(`/app/cases/${record.id}?tab=checklist`);
  await page.getByRole('button', { name: 'Request documents' }).click();
  const dialog = page.getByRole('dialog');
  for (const [index, label] of ITEMS.entries()) {
    if (index > 0) await dialog.getByRole('button', { name: 'Add another document' }).click();
    await dialog.getByLabel(`Document ${index + 1}`, { exact: true }).fill(label);
  }
  await dialog.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByText('The client was asked.')).toBeVisible();
  await theEmail(client.email, /^Documents needed/);

  // The client sends each one from a phone-sized screen.
  const phone = await someoneElse(browser, PHONE);
  await signIn(phone.page, client.email, 'Your portal');
  // The card in "My cases": the summary above it names the case too.
  await phone.page.getByRole('region', { name: 'My cases' }).getByRole('link').first().click();
  await phone.page.getByRole('main').locator('a[href$="/documents"]').click();
  await expect(phone.page.getByRole('heading', { name: '0 of 3 sent' })).toBeVisible();
  for (const label of ITEMS) {
    const chooser = phone.page.waitForEvent('filechooser');
    await phone.page.getByRole('button', { name: `Choose a file for ${label}` }).click();
    await (
      await chooser
    ).setFiles({
      name: `${label}.pdf`,
      mimeType: 'application/pdf',
      buffer: PDF,
    });
    await expect(item(phone.page, label)).toContainText('Being checked');
  }
  await expect(phone.page.getByRole('heading', { name: '3 of 3 sent' })).toBeVisible();

  // The office sees each one arrive, and accepts it.
  await page.reload();
  await expect(page.getByText('To review', { exact: true })).toHaveCount(3);
  for (const label of ITEMS) {
    await page.getByRole('button', { name: `Accept ${label}` }).click();
    await expect(item(page, label)).toContainText('Accepted');
  }

  await phone.page.reload();
  await expect(phone.page.getByRole('heading', { name: 'All accepted' })).toBeVisible();
  for (const label of ITEMS) await expect(item(phone.page, label)).toContainText('Accepted');
  await phone.context.close();
});
