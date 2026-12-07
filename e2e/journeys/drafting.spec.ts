/**
 * Drafting with the AI service's demo provider: the template is filled from a real case, a Lawyer
 * edits and approves it, and only then does it reach the client.
 */
import { expect, test } from '@playwright/test';
import { openCase } from '../support/api.js';
import { person } from '../support/data.js';
import { ACCOUNTS } from '../support/env.js';
import { signIn, someoneElse } from '../support/ui.js';

test('a Lawyer drafts a legal notice, approves it and shares it', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const client = person('Nida');
  const record = await openCase(client, `Rent matter ${client.id}`);

  await signIn(page, ACCOUNTS.lawyer.email, 'Lawyer dashboard');
  await page.goto(`/app/cases/${record.id}?tab=drafts`);
  await page.getByRole('button', { name: 'New draft' }).click();
  await page.getByRole('button', { name: 'Make draft' }).click();

  const editor = page.getByRole('textbox', { name: 'Draft text' });
  await expect(editor).toContainText(client.name);
  await expect(editor).toContainText('[to be confirmed]');
  await expect(page.getByText('Draft, needs lawyer review')).toBeVisible();
  const share = page.getByRole('button', { name: 'Share with client' });
  await expect(share).toBeDisabled();

  await editor.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Added by the lawyer.');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Draft saved. It needs approval again.')).toBeVisible();

  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText(`Approved by ${ACCOUNTS.lawyer.name}`)).toBeVisible();

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download .docx' }).click();
  expect((await downloading).suggestedFilename()).toMatch(/^Legal notice - .*\.docx$/);

  await share.click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Share with client' }).click();
  await expect(page.getByText('Shared with the client.')).toBeVisible();

  const { context, page: portal } = await someoneElse(browser);
  await signIn(portal, client.email, 'Your portal');
  await portal.goto(`/portal/cases/${record.id}/documents`);
  await expect(portal.getByText(/Legal notice - .*\.docx/).first()).toBeVisible();
  await context.close();
});
