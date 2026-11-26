import type { Role } from '@casebridge/shared';

export const CLIENT_ROLES = ['client'] as const satisfies readonly Role[];
export const TEAM_ROLES = ['lawyer', 'staff', 'admin'] as const satisfies readonly Role[];
export const ADMIN_ROLES = ['admin'] as const satisfies readonly Role[];

/** Where each role lands after signing in. */
export function homePathFor(role: Role): string {
  return role === 'client' ? '/portal' : '/app';
}

/**
 * A `?next=` value is followed only if it is a path on this site. "//evil.example" and
 * "/\evil.example" would leave the site, so they are refused.
 */
export function safeNextPath(next: string | null): string | null {
  if (!next?.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return null;
  return next;
}
