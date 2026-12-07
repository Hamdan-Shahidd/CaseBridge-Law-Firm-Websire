/**
 * The spec's M5 check: internal notes never appear in the client portal. A marker is planted in
 * everything internal, then every /portal route in the route table is called as the case's
 * client. A portal route added later is covered without changing this test.
 */
import { describe, expect, it } from 'vitest';
import { data } from '../../../test/booking.js';
import { seedCase, upload } from '../../../test/cases.js';
import { useTestDatabase } from '../../../test/db.js';
import { createTestContext, signIn } from '../../../test/helpers.js';

useTestDatabase({ clearBetweenTests: false });

const MARKER = 'INTERNAL-ONLY-7Q';
const VISIBLE = 'Shared with the client';

const { app, routes } = createTestContext({ env: { LOGIN_RATE_LIMIT_MAX: '100' } });
const portalRoutes = routes.filter((route) => route.path.startsWith('/api/v1/portal'));

describe('the client portal', () => {
  it('has portal routes to check', () => {
    expect(portalRoutes.length).toBeGreaterThanOrEqual(2);
  });

  it('never returns internal notes, events, documents or reasons', async () => {
    const { id, lawyer, clientUser } = await seedCase();
    const team = await signIn(app, lawyer);
    const base = `/api/v1/cases/${id}`;
    await team
      .post(`${base}/notes`)
      .send({ body: `Note ${MARKER}` })
      .expect(201);
    await team
      .post(`${base}/events`)
      .send({ type: 'other', title: `Event ${MARKER}`, date: '2026-11-20' })
      .expect(201);
    await upload(team, `${base}/documents`, { name: `${MARKER}.pdf` }).expect(201);
    // Something the client may see, so an empty answer cannot pass for a safe one.
    await team
      .post(`${base}/events`)
      .send({ type: 'filed', title: VISIBLE, date: '2026-11-21', visibleToClient: true })
      .expect(201);

    // Reasons for moving or cancelling a hearing are internal too.
    for (const action of ['reschedule', 'cancel'] as const) {
      const added = await team
        .post(`${base}/hearings`)
        .send({ date: '2099-01-02', purpose: `Visible ${action}` })
        .expect(201);
      const { hearing } = data<{ hearing: { id: string } }>(added);
      await team
        .post(`/api/v1/hearings/${hearing.id}/${action}`)
        .send({ date: '2099-02-01', reason: `Reason ${MARKER}`, sequence: 0 })
        .expect(200);
    }

    const client = await signIn(app, clientUser);
    const seen: string[] = [];
    for (const route of portalRoutes) {
      const path = route.path.replace(/:[A-Za-z]+/g, id);
      const response = await client[route.method](path).send({});
      expect(response.status, `${route.method} ${route.path}`).toBeLessThan(500);
      const body = JSON.stringify(response.body);
      expect(body, `${route.method} ${route.path}`).not.toContain(MARKER);
      expect(body).not.toMatch(/"body"|"note|authorName|storageKey|"reason|"history|cancelReason/);
      seen.push(body);
    }

    expect(seen.join()).toContain(VISIBLE);
    // The firm does see what the client does not.
    const notes = data(await team.get(`${base}/notes`).expect(200));
    expect(JSON.stringify(notes)).toContain(MARKER);
  });
});
