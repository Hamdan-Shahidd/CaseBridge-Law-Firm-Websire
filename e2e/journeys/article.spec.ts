import { expect, test } from '@playwright/test';
import { tag } from '../support/data.js';
import { ACCOUNTS } from '../support/env.js';
import { signIn, someoneElse } from '../support/ui.js';

test('an Admin publishes an article', async ({ page, browser }) => {
  const title = `Notice periods ${tag()}`;
  const visitor = await someoneElse(browser);
  const listed = visitor.page.getByRole('link', { name: title });

  await signIn(page, ACCOUNTS.admin.email, 'Admin dashboard');
  await page.goto('/app/articles/new');
  await page.getByLabel('Title').fill(title);
  await page
    .getByLabel('Text')
    .fill('A general outline of notice periods.\n\n## Written notice\n\nNotice may be written.');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page).toHaveURL(/\/app\/articles\/[a-f\d]{24}$/);

  // A draft is for the firm only.
  await visitor.page.goto('/legal-updates');
  // Wait for the published ones to be listed, so an empty page cannot pass for hiding it.
  await expect(visitor.page.getByRole('main').getByRole('link').first()).toBeVisible();
  await expect(listed).toHaveCount(0);

  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('is now on the public website')).toBeVisible();

  await visitor.page.reload();
  await listed.click();
  await expect(visitor.page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(visitor.page.getByRole('heading', { name: 'Written notice' })).toBeVisible();
  await visitor.context.close();
});
