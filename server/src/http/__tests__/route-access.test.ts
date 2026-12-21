import { can, PERMISSIONS, ROLES, type Role } from '@casebridge/shared';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { useTestDatabase } from '../../test/db.js';
import { createTestContext, signInAs, TRUSTED_ORIGIN, type TestAgent } from '../../test/helpers.js';
import type { RouteDefinition } from '../routes.js';

useTestDatabase({ clearBetweenTests: false });

const { app, routes } = createTestContext({
  env: { LOGIN_RATE_LIMIT_MAX: '100', RATE_LIMIT_MAX: '1000' },
});
const agents = {} as Record<Role, TestAgent>;

beforeAll(async () => {
  for (const role of ROLES) {
    agents[role] = (await signInAs(app, role)).agent;
  }
});

const UNKNOWN_ID = '000000000000000000000001';
const urlOf = (route: RouteDefinition) => route.path.replace(/:[A-Za-z]+/g, UNKNOWN_ID);
const label = (route: RouteDefinition) => `${route.method.toUpperCase()} ${route.path}`;

function call(agent: TestAgent, route: RouteDefinition) {
  return agent[route.method](urlOf(route)).send({});
}

const protectedRoutes = routes.filter((route) => 'permission' in route.access);

describe('route table', () => {
  it('only sign-in, one-time-link and public-website routes are public', () => {
    const publicRoutes = routes.filter((route) => 'public' in route.access).map(label);

    expect(publicRoutes.sort()).toEqual(
      [
        'GET /api/v1/public/articles',
        'GET /api/v1/public/articles/:slug',
        'GET /api/v1/public/lawyer-cities',
        'GET /api/v1/public/lawyers',
        'GET /api/v1/public/lawyers/:slug',
        'GET /api/v1/public/lawyers/:slug/slots',
        'GET /api/v1/public/practice-areas',
        'GET /api/v1/public/practice-areas/:slug',
        'GET /api/v1/public/settings',
        'POST /api/v1/public/enquiries',
        'GET /api/v1/public/payments/terms',
        'POST /api/v1/public/payments/:id/demo',
        'POST /api/v1/public/payments/:id/status',
        'POST /api/v1/public/payments/booking',
        'PATCH /api/v1/public/bookings/:id/reschedule',
        'POST /api/v1/public/bookings/:id/cancel',
        'POST /api/v1/public/bookings/:id/confirm',
        'POST /api/v1/public/bookings/:id/lookup',
        'POST /api/v1/public/bookings/:id/release',
        'POST /api/v1/public/bookings/hold',
        'POST /api/v1/public/chat/sessions',
        'POST /api/v1/public/chat/sessions/:id/ask-person',
        'POST /api/v1/public/chat/sessions/:id/messages',
        'POST /api/v1/auth/accept-invite',
        'POST /api/v1/auth/forgot-password',
        'POST /api/v1/auth/login',
        'POST /api/v1/auth/logout',
        'POST /api/v1/auth/refresh',
        'POST /api/v1/auth/reset-password',
      ].sort(),
    );
  });

  it('every protected route names a permission from the matrix', () => {
    for (const route of protectedRoutes) {
      if ('permission' in route.access) {
        expect(PERMISSIONS, label(route)).toHaveProperty([route.access.permission]);
      }
    }
  });
});

describe.each(protectedRoutes.map((route) => [label(route), route] as const))(
  '%s',
  (_label, route) => {
    it('returns 401 without a session', async () => {
      const response = await request(app)
        [route.method](urlOf(route))
        .set('Origin', TRUSTED_ORIGIN)
        .send({});

      expect(response.status).toBe(401);
    });

    it.each(ROLES)('enforces the matrix for %s', async (role) => {
      const permission = 'permission' in route.access ? route.access.permission : undefined;
      const response = await call(agents[role], route);

      if (permission && can(role, permission)) {
        expect([401, 403]).not.toContain(response.status);
      } else {
        expect(response.status).toBe(403);
      }
    });
  },
);

// The spec's M1 check: "A Client cannot open any staff page ... even by calling the API directly."
it('a Client gets 403 on every staff route', async () => {
  const staffRoutes = protectedRoutes.filter(
    (route) => 'permission' in route.access && !can('client', route.access.permission),
  );
  expect(staffRoutes.length).toBeGreaterThan(0);

  for (const route of staffRoutes) {
    const response = await call(agents.client, route);
    expect(response.status, label(route)).toBe(403);
  }
});

// Any change to who may do what must show up in review, so the matrix is spelled out here.
it('the permission matrix matches the agreed table', () => {
  const C = 'client';
  const L = 'lawyer';
  const S = 'staff';
  const A = 'admin';

  expect(PERMISSIONS).toEqual({
    'auth.session': [C, L, S, A],
    'notifications.read': [C, L, S, A],
    'consultations.read': [C, L, S, A],
    'consultations.manage': [L, S, A],
    'availability.manage': [L, S, A],
    'enquiries.read': [L, S, A],
    'enquiries.update': [S, A],
    'intakes.manage': [L, S, A],
    'intakes.decide': [L],
    'cases.read': [L, S, A],
    'cases.write': [L, S, A],
    'cases.assign': [S, A],
    'cases.deactivate': [A],
    'caseNotes.read': [L, S, A],
    'caseNotes.write': [L, S, A],
    'hearings.read': [L, S, A],
    'hearings.write': [L, S, A],
    'documents.write': [L, S, A],
    'documents.download': [C, L, S, A],
    'documentRequests.manage': [L, S, A],
    'documentRequests.upload': [C],
    'messages.read': [C, L, S, A],
    'messages.send': [C, L, S, A],
    'tasks.read': [L, S, A],
    'tasks.write': [L, S, A],
    'portal.read': [C],
    'payments.checkout': [C],
    'billing.read': [L, S, A],
    'billing.write': [L, S, A],
    'payments.read': [S, A],
    'payments.record': [S, A],
    'payments.refund': [A],
    'reports.read': [S, A],
    'articles.write': [L, S, A],
    'articles.publish': [A],
    'ai.drafts': [L],
    'ai.drafts.approve': [L],
    'chats.read': [S, A],
    'whatsapp.read': [S, A],
    'whatsapp.send': [S, A],
    'whatsapp.manage': [A],
    'admin.users': [A],
    'admin.content': [A],
    'admin.settings': [A],
    'auditLogs.read': [A],
  });
});
