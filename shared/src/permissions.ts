import type { Role } from './roles.js';

const SIGNED_IN = ['client', 'lawyer', 'staff', 'admin'] as const satisfies readonly Role[];
const CASE_TEAM = ['lawyer', 'staff', 'admin'] as const satisfies readonly Role[];
const CASE_TEAM_AND_CLIENT = ['client', 'lawyer', 'staff', 'admin'] as const;

/**
 * Which roles may use each permission. Routes check this before validation; services then limit
 * the records each role can reach (Lawyers: assigned cases; Clients: their own, client-visible
 * data). See docs/M1-PLAN.md for the scope column.
 *
 * Visitor routes (login, public pages, booking, enquiries, chat) are declared public on the route
 * itself, because a visitor has no role. Changing this table fails the snapshot test on purpose.
 */
export const PERMISSIONS = {
  'auth.session': SIGNED_IN,
  'notifications.read': SIGNED_IN,

  'consultations.read': SIGNED_IN,
  // Cancelling for the firm. Lawyers: only their own bookings.
  'consultations.manage': CASE_TEAM,
  'availability.manage': CASE_TEAM,

  'enquiries.read': CASE_TEAM,
  'enquiries.update': ['staff', 'admin'],

  'intakes.manage': CASE_TEAM,
  // A professional judgment: Lawyers only. An Admin who practises uses a Lawyer account.
  'intakes.decide': ['lawyer'],

  'cases.read': CASE_TEAM,
  'cases.write': CASE_TEAM,
  'cases.deactivate': ['admin'],
  'caseNotes.read': CASE_TEAM,
  'caseNotes.write': CASE_TEAM,
  'hearings.read': CASE_TEAM,
  'hearings.write': CASE_TEAM,
  'documents.write': CASE_TEAM,
  'documents.download': CASE_TEAM_AND_CLIENT,
  'documentRequests.manage': CASE_TEAM,
  'documentRequests.upload': ['client'],
  'messages.read': CASE_TEAM_AND_CLIENT,
  'messages.send': CASE_TEAM_AND_CLIENT,
  'tasks.read': CASE_TEAM,
  'tasks.write': CASE_TEAM,

  'portal.read': ['client'],
  'payments.checkout': ['client'],

  'articles.write': CASE_TEAM,
  'articles.publish': ['admin'],

  'ai.drafts': ['lawyer'],

  'admin.users': ['admin'],
  'admin.content': ['admin'],
  'admin.settings': ['admin'],
  'auditLogs.read': ['admin'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function rolesFor(permission: Permission): readonly Role[] {
  return PERMISSIONS[permission];
}

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}
