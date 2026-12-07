/**
 * Safepay's notices. Not part of the API for browsers: no session and no Origin, only a signature
 * over the bytes sent. A notice that fails is answered with an error so Safepay sends it again;
 * handling one twice changes nothing.
 */
import { CURRENCY } from '@casebridge/shared';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import type { Env } from '../../config/env.js';
import { send } from '../../http/respond.js';
import { AppError } from '../../middleware/errors.js';
import { PaymentModel } from './model.js';
import { verifySignature } from './safepay.js';
import type { PaymentService } from './service.js';

const noticeSchema = z.object({
  /** The notice's own id. */
  token: z.string().min(1).max(200),
  type: z.string().max(100),
  data: z.object({
    tracker: z.string().min(1).max(200),
    amount: z.coerce.number().optional(),
    currency: z.string().optional(),
    refund_amount: z.coerce.number().optional(),
    balance: z.coerce.number().optional(),
  }),
});

type Notice = z.infer<typeof noticeSchema>;

export function createWebhook(deps: { env: Env; payments: PaymentService }): RequestHandler {
  const { env, payments } = deps;

  async function act(notice: Notice) {
    const payment = await PaymentModel.findOne({ tracker: notice.data.tracker }).lean();
    // Not one of ours (another system on the same account): nothing to do.
    if (!payment || payment.provider !== 'safepay') return;
    if (payment.events.includes(notice.token)) return;
    const { type, data } = notice;

    if (type === 'payment.succeeded') {
      const short =
        (data.amount !== undefined && data.amount !== payment.amount) ||
        (data.currency !== undefined && data.currency !== CURRENCY);
      if (short) {
        // Never counted as paid; the office is told to look.
        await PaymentModel.updateOne(
          { _id: payment._id },
          { note: 'Safepay reported a different amount. Check it in the Safepay dashboard.' },
        );
      } else {
        await payments.settle(payment._id);
      }
    } else if (type === 'payment.failed') {
      await payments.fail(payment._id);
    } else if (type === 'payment.refunded') {
      const whole =
        data.balance === 0 ||
        (data.refund_amount !== undefined && data.refund_amount >= payment.amount);
      if (whole) await payments.refundedElsewhere(payment._id);
      else {
        await PaymentModel.updateOne(
          { _id: payment._id },
          { note: 'Part of this payment was refunded in Safepay.' },
        );
      }
    }
    await PaymentModel.updateOne({ _id: payment._id }, { $addToSet: { events: notice.token } });
  }

  return async (req, res) => {
    const secret = env.SAFEPAY_WEBHOOK_SECRET;
    if (!secret) throw new AppError(404, 'NOT_FOUND', 'Not found.');
    const body: unknown = req.body;
    if (
      !Buffer.isBuffer(body) ||
      !verifySignature(secret, body, req.get('x-sfpy-signature') ?? '')
    ) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Not allowed.');
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(body.toString('utf8'));
    } catch {
      parsed = null;
    }
    const notice = noticeSchema.safeParse(parsed);
    // Signed but of a shape we do not handle: accepted, so it is not sent for ever.
    if (notice.success) await act(notice.data);
    send(res, { received: true });
  };
}
