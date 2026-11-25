/** Logged-in roles. A visitor is simply a request with no user. */
export const ROLES = ['client', 'lawyer', 'staff', 'admin'] as const;

export type Role = (typeof ROLES)[number];
