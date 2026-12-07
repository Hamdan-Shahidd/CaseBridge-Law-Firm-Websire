/** The client account a visitor asked for while booking. */
import type { Language } from '@casebridge/shared';
import type { Env } from '../../config/env.js';
import { AppError } from '../../middleware/errors.js';
import type { Notifier } from '../notify/notifier.js';
import { createUserService, type Actor } from '../users/service.js';

export function createClientAccounts(deps: { env: Env; notifier: Notifier }) {
  const users = createUserService(deps);
  return {
    /** The new account's id, or nothing if the email already has one. */
    async create(
      visitor: { name: string; email: string; phone: string; language?: Language },
      actor: Actor,
    ): Promise<string | undefined> {
      try {
        const { user } = await users.createUser(
          {
            name: visitor.name,
            email: visitor.email,
            role: 'client',
            phone: visitor.phone,
            language: visitor.language ?? 'en',
          },
          { ip: actor.ip },
        );
        return user.id;
      } catch (error) {
        // An existing account is left alone and the visitor is told nothing about it.
        if (error instanceof AppError && error.code === 'EMAIL_TAKEN') return undefined;
        throw error;
      }
    },
  };
}
