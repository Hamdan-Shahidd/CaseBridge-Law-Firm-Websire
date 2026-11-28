import type {
  ConfirmBooking,
  CreateHold,
  ListConsultationsQuery,
  RescheduleBooking,
} from '@casebridge/shared';
import type { Request, RequestHandler, Response } from 'express';
import { validated } from '../../http/request-info.js';
import { idOf, roleActorOf, send } from '../../http/respond.js';
import { currentUser } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errors.js';
import type { BookingService } from './service.js';
import type { ConsultationActor, ConsultationService } from './team.service.js';

export function createBookingController(deps: {
  bookings: BookingService;
  consultations: ConsultationService;
  requireAuth: RequestHandler;
}) {
  const { bookings, consultations, requireAuth } = deps;

  /**
   * The id of a signed-in client making a booking. Booking needs no account, so a missing or
   * expired session simply means "a visitor".
   */
  async function signedInClient(req: Request, res: Response): Promise<string | undefined> {
    try {
      await requireAuth(req, res, () => {});
    } catch (error) {
      if (error instanceof AppError) return undefined;
      throw error;
    }
    const user = currentUser(res);
    return user.role === 'client' ? user.id : undefined;
  }

  const teamActor = (req: Request, res: Response): ConsultationActor => ({
    ...roleActorOf(req, res),
    email: currentUser(res).email,
  });

  const body = <T>(res: Response) => validated<T>(res.locals, 'body');

  return {
    hold: (async (req, res) => {
      send(res, await bookings.hold(body<CreateHold>(res), { ip: req.ip }), 201);
    }) satisfies RequestHandler,

    release: (async (req, res) => {
      const { holdToken } = body<{ holdToken: string }>(res);
      await bookings.release(idOf(res), holdToken, { ip: req.ip });
      send(res, { released: true });
    }) satisfies RequestHandler,

    confirm: (async (req, res) => {
      const id = idOf(res);
      const input = body<ConfirmBooking>(res);
      const actor = { id: await signedInClient(req, res), ip: req.ip };
      send(res, { booking: await bookings.confirm(id, input, actor) });
    }) satisfies RequestHandler,

    lookup: (async (_req, res) => {
      const { token } = body<{ token: string }>(res);
      send(res, { booking: await bookings.lookup(idOf(res), token) });
    }) satisfies RequestHandler,

    reschedule: (async (req, res) => {
      const input = body<RescheduleBooking>(res);
      send(res, { booking: await bookings.reschedule(idOf(res), input, { ip: req.ip }) });
    }) satisfies RequestHandler,

    cancel: (async (req, res) => {
      const { token } = body<{ token: string }>(res);
      send(res, { booking: await bookings.cancel(idOf(res), token, { ip: req.ip }) });
    }) satisfies RequestHandler,

    list: (async (req, res) => {
      const query = validated<ListConsultationsQuery>(res.locals, 'query');
      send(res, await consultations.list(query, teamActor(req, res)));
    }) satisfies RequestHandler,

    get: (async (req, res) => {
      send(res, { consultation: await consultations.get(idOf(res), teamActor(req, res)) });
    }) satisfies RequestHandler,

    firmCancel: (async (req, res) => {
      send(res, { consultation: await consultations.cancel(idOf(res), teamActor(req, res)) });
    }) satisfies RequestHandler,
  };
}
