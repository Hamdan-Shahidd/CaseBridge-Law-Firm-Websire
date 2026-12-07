import { expect, type Browser, type Page } from '@playwright/test';
import { PASSWORD } from './env.js';

/** Signs in through the page and waits for the home of that role. */
export async function signIn(page: Page, email: string, home: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('main').getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: home })).toBeVisible();
}

/** Another person's browser, signed in to nothing. Close it when done. */
export async function someoneElse(
  browser: Browser,
  options: Parameters<Browser['newContext']>[0] = {},
) {
  // As in the config: no intro screen or scroll motion to wait for.
  const context = await browser.newContext({ reducedMotion: 'reduce', ...options });
  return { context, page: await context.newPage() };
}
