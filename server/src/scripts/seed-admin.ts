import type { Env } from '../config/env.js';
import type { Notifier } from '../modules/notify/notifier.js';
import { UserModel } from '../modules/users/model.js';
import { createUserService } from '../modules/users/service.js';

/**
 * Creates the firm's first Admin as an invited user and emails them a link to set a password.
 * No password ever passes through arguments or environment variables.
 */
export async function seedAdmin(
  input: { name: string; email: string },
  deps: { env: Env; notifier: Notifier },
): Promise<{ link: string }> {
  if (await UserModel.exists({ role: 'admin', isActive: true })) {
    throw new Error('An active Admin already exists. Use the admin panel to invite more users.');
  }
  const { inviteLink } = await createUserService(deps).createUser(
    { name: input.name, email: input.email.trim().toLowerCase(), role: 'admin', language: 'en' },
    {},
  );
  return { link: inviteLink };
}
