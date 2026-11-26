import type { Language, Role } from '@casebridge/shared';

/** The signed-in user, set by requireAuth from the database (not from the token). */
export interface AuthUser {
  id: string;
  role: Role;
  name: string;
  email: string;
  language: Language;
}

declare global {
  namespace Express {
    interface Locals {
      user?: AuthUser;
      validated?: Partial<Record<'params' | 'query' | 'body', unknown>>;
    }
  }
}
