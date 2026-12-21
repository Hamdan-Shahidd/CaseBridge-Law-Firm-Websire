import { z } from 'zod';

/**
 * Who the live-chat (Chatwoot) widget may say the signed-in person is. The server fills every
 * field from the session, and signs `identifier` so Chatwoot can tell it was not made up.
 * `hash` is null when the server has no signing key: the widget then keeps the visitor anonymous.
 */
export const chatIdentitySchema = z.object({
  identifier: z.string(),
  name: z.string(),
  email: z.string(),
  hash: z.string().nullable(),
});

export type ChatIdentity = z.infer<typeof chatIdentitySchema>;
