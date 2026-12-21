/**
 * Identity for the live-chat widget (Chatwoot). Chatwoot's "identity validation" needs an HMAC of
 * the user's identifier made with a key only the server has; without it anyone could open the
 * widget claiming to be someone else's email and read that person's conversation.
 */
import { createHmac } from 'node:crypto';
import type { ChatIdentity } from '@casebridge/shared';
import type { Env } from '../../config/env.js';
import { send } from '../../http/respond.js';
import { route, type RouteDefinition } from '../../http/routes.js';
import { currentUser } from '../../middleware/auth.js';

export function supportRoutes(env: Env): RouteDefinition[] {
  const key = env.CHATWOOT_IDENTITY_KEY;

  return [
    route('get', '/api/v1/support/chat-identity', { permission: 'auth.session' }, (_req, res) => {
      // Name, email and id come from the session, never from the request.
      const user = currentUser(res);
      const identity: ChatIdentity = {
        identifier: user.id,
        name: user.name,
        email: user.email,
        hash: key ? createHmac('sha256', key).update(user.id).digest('hex') : null,
      };
      res.set('Cache-Control', 'no-store');
      send(res, identity);
    }),
  ];
}
