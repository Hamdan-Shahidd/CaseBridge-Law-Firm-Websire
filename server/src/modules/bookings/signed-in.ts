import type { Request, RequestHandler, Response } from 'express';
import { currentUser } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errors.js';

/**
 * The id of a signed-in client on a public route. Booking needs no account, so a missing or
 * expired session simply means "a visitor".
 */
export function createSignedInClient(requireAuth: RequestHandler) {
  return async (req: Request, res: Response): Promise<string | undefined> => {
    try {
      await requireAuth(req, res, () => {});
    } catch (error) {
      if (error instanceof AppError) return undefined;
      throw error;
    }
    const user = currentUser(res);
    return user.role === 'client' ? user.id : undefined;
  };
}
