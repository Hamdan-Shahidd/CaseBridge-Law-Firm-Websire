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
  // Who is on a case decides who can see it, so Lawyers cannot change it.
  'cases.assign': ['staff', 'admin'],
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
  // Time, fee agreements and invoices of a case. Lawyers: only the cases they are on.
  'billing.read': CASE_TEAM,
  'billing.write': CASE_TEAM,
  // Seeing the money across the firm, and recording what the office received itself.
  'payments.read': ['staff', 'admin'],
  'payments.record': ['staff', 'admin'],
  // Money going out.
  'payments.refund': ['admin'],
  'reports.read': ['staff', 'admin'],

  'articles.write': CASE_TEAM,
  'articles.publish': ['admin'],

  // Drafting is legal work product, so Lawyers only, on the cases they are assigned to.
  'ai.drafts': ['lawyer'],
  'ai.drafts.approve': ['lawyer'],
  // Reading what visitors asked the chatbot and what it answered.
  'chats.read': ['staff', 'admin'],

  // The firm's WhatsApp inbox holds client conversations outside any case, so it is for the office
  // staff and Admins. Only an Admin links or unlinks the firm's WhatsApp number.
  'whatsapp.read': ['staff', 'admin'],
  'whatsapp.send': ['staff', 'admin'],
  'whatsapp.manage': ['admin'],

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
