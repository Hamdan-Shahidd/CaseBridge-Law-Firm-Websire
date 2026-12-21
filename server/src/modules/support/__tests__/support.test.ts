import { createHmac } from 'node:crypto';
import type { ChatIdentity } from '@casebridge/shared';
import { describe, expect, it } from 'vitest';
import { useTestDatabase } from '../../../test/db.js';
import { browser, createTestContext, signInAs } from '../../../test/helpers.js';

useTestDatabase();

const KEY = 'chatwoot-identity-key-for-tests';
const withKey = createTestContext({ env: { CHATWOOT_IDENTITY_KEY: KEY } }).app;
const withoutKey = createTestContext().app;
const body = (response: { body: unknown }) => (response.body as { data: ChatIdentity }).data;
const URL = '/api/v1/support/chat-identity';

describe('GET /support/chat-identity', () => {
  it('needs a session', async () => {
    await browser(withKey).get(URL).expect(401);
  });

  it('gives the signed-in person their own details, signed with the server key', async () => {
    const { agent, user } = await signInAs(withKey, 'client');
    const response = await agent.get(URL).expect(200);

    const id = user.id;
    expect(body(response)).toEqual({
      identifier: id,
      name: user.name,
      email: user.email,
      hash: createHmac('sha256', KEY).update(id).digest('hex'),
    });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(JSON.stringify(response.body)).not.toContain(KEY);
  });

  it('ignores identity sent in the request', async () => {
    const { agent, user } = await signInAs(withKey, 'staff');
    const response = await agent
      .get(`${URL}?identifier=someone-else&email=other@example.test`)
      .expect(200);
    expect(body(response).identifier).toBe(user.id);
    expect(body(response).email).toBe(user.email);
  });

  it('gives no hash when the server has no key, so the widget stays anonymous', async () => {
    const { agent } = await signInAs(withoutKey, 'lawyer');
    const response = await agent.get(URL).expect(200);
    expect(body(response).hash).toBeNull();
  });
});
