/**
 * Taking money and giving it back. A payment is claimed with one atomic update before anything
 * is done with it, so Safepay's notice, the payer's return and a repeat of either settle it once.
 */
import {
  formatRupees,
  HOLD_MINUTES,
  PAYMENT_ERRORS,
  type BookingCheckout,
  type CheckoutResponse,
  type DemoOutcome,
  type ListPaymentsQuery,
  type OfflinePayment,
  type Paginated,
  type PaymentRecord,
  type PaymentView,
  type Language,
} from '@casebridge/shared';
import mongoose, { type Types } from 'mongoose';
import type { Logger } from 'pino';
import type { Env } from '../../config/env.js';
import { formatSlotLabel, MINUTE_MS } from '../../lib/time.js';
import { emailWords } from '../notify/words.js';
import { AppError } from '../../middleware/errors.js';
import { audit } from '../audit/service.js';
import { hashToken, randomToken } from '../auth/tokens.js';
import type { InvoiceService } from '../billing/invoice.service.js';
import { InvoiceModel } from '../billing/model.js';
import type { BookingCharges } from '../bookings/hooks.js';
import { lawyerOfBooking } from '../bookings/lawyer.js';
import { ConsultationModel } from '../bookings/model.js';
import { createReservations } from '../bookings/reservation.js';
import type { CaseActor } from '../cases/access.js';
import { ClientModel } from '../clients/model.js';
import type { Notifier } from '../notify/notifier.js';
import { UserModel } from '../users/model.js';
import type { Actor } from '../users/service.js';
import { PaymentModel, type Payment } from './model.js';
import { GatewayError, type Gateway } from './safepay.js';
import { amountDue, modeOf, readPaymentSettings } from './settings.js';

type Stored = Payment & { _id: Types.ObjectId; createdAt: Date };

/** How long an invoice payment may be left unfinished. A booking's lasts as long as its hold. */
const INVOICE_PAYMENT_MINUTES = 30;

const notFound = () => new AppError(404, 'NOT_FOUND', 'Payment not found.');
const off = () => new AppError(409, PAYMENT_ERRORS.off, 'Online payment is not available.');
const notPayable = () =>
  new AppError(409, PAYMENT_ERRORS.notPayable, 'This payment can no longer be made.');
const notRefundable = () =>
  new AppError(409, PAYMENT_ERRORS.notRefundable, 'This payment cannot be refunded.');
const unavailable = () =>
  new AppError(
    502,
    PAYMENT_ERRORS.unavailable,
    'The payment company could not be reached. Please try again.',
  );

function record(action: string, id: unknown, actor: Actor = {}, meta?: Record<string, unknown>) {
  return audit({
    action,
    entity: 'payment',
    userId: actor.id,
    entityId: id as string,
    ip: actor.ip,
    meta,
  });
}

export function createPaymentService(deps: {
  env: Env;
  notifier: Notifier;
  gateway: Gateway | null;
  invoices: InvoiceService;
  logger: Logger;
}) {
  const { env, notifier, gateway, invoices, logger } = deps;
  const reservations = createReservations(deps);

  /** What a payment is for, in words. */
  async function reference(payment: Stored, language: Language): Promise<string> {
    const words = emailWords(language);
    if (payment.invoiceId) {
      const invoice = await InvoiceModel.findById(payment.invoiceId, { number: 1 }).lean();
      return words.invoiceRef(invoice?.number ?? '');
    }
    const booking = await ConsultationModel.findById(payment.consultationId, { start: 1 }).lean();
    return booking
      ? words.consultationOn(formatSlotLabel(booking.start, language))
      : words.aConsultation;
  }

  async function email(
    payment: Stored,
    templateKey: 'payment-received' | 'payment-refunded' | 'booking-not-confirmed',
  ) {
    const user = payment.payer?.userId
      ? await UserModel.findById(payment.payer.userId, { language: 1 }).lean()
      : null;
    const booking = payment.consultationId
      ? await ConsultationModel.findById(payment.consultationId, { start: 1, language: 1 }).lean()
      : null;
    const language: Language = user?.language ?? booking?.language ?? 'en';
    const what = await reference(payment, language);
    await notifier.notify({
      to: payment.payer?.email ?? '',
      userId: payment.payer?.userId ?? undefined,
      templateKey,
      language,
      data: {
        name: payment.payer?.name ?? '',
        amount: formatRupees(payment.amount),
        reference: templateKey === 'payment-received' ? emailWords(language).yourRef(what) : what,
        when: booking ? formatSlotLabel(booking.start, language) : '',
        link: `${env.APP_URL}/book`,
      },
    });
  }

  /**
   * Gives the money back. Safe to call again: only a paid payment, or one whose refund failed,
   * is claimed. If Safepay refuses, it is marked for the office to refund by hand.
   */
  async function refund(id: Types.ObjectId, actor: Actor = {}, byHand = false): Promise<boolean> {
    const payment = (await PaymentModel.findOneAndUpdate(
      { _id: id, status: mongoose.trusted({ $in: ['paid', 'refund_failed'] }) },
      { status: 'refund_pending', refundedBy: actor.id ?? null },
      { returnDocument: 'after' },
    ).lean()) as Stored | null;
    if (!payment) return false;

    if (payment.provider === 'safepay' && !byHand) {
      try {
        if (!gateway || !payment.tracker) throw new GatewayError('not configured');
        await gateway.refund(payment.tracker, payment.amount);
      } catch (error) {
        if (!(error instanceof GatewayError)) throw error;
        logger.error({ payment: payment._id.toString(), reason: error.message }, 'Refund failed');
        await PaymentModel.updateOne(
          { _id: id },
          {
            status: 'refund_failed',
            note: 'Safepay did not accept the refund. Refund it in the Safepay dashboard, then record it here.',
          },
        );
        await record('payment.refund_failed', id, actor);
        return false;
      }
    }
    await finishRefund(payment, actor, byHand);
    return true;
  }

  async function finishRefund(payment: Stored, actor: Actor, byHand: boolean) {
    await PaymentModel.updateOne(
      { _id: payment._id },
      { status: 'refunded', refundedAt: new Date(), note: byHand ? 'Refunded by the office.' : '' },
    );
    // A second payment for an invoice leaves the invoice paid by the first.
    if (payment.invoiceId) await invoices.markRefunded(payment.invoiceId, payment._id);
    await record('payment.refund', payment._id, actor, { byHand });
    await email(payment, 'payment-refunded');
  }

  /** Does what the money was for. False means it could not be done and must go back. */
  async function apply(payment: Stored): Promise<boolean> {
    if (payment.invoiceId) {
      return invoices.markPaid(payment.invoiceId, payment.paidAt ?? new Date(), payment._id);
    }
    if (!payment.consultationId) return false;
    const result = await reservations.confirmReserved(payment.consultationId, payment._id);
    return result.outcome === 'confirmed';
  }

  /** Marks a payment paid and acts on it, once however often it is told. */
  async function settle(id: Types.ObjectId): Promise<void> {
    const payment = (await PaymentModel.findOneAndUpdate(
      // A payment given up as failed or expired can still turn out to have been made.
      { _id: id, status: mongoose.trusted({ $in: ['pending', 'failed', 'expired'] }) },
      { status: 'paid', paidAt: new Date() },
      { returnDocument: 'after' },
    ).lean()) as Stored | null;
    if (!payment) return;
    let done: boolean;
    try {
      done = await apply(payment);
    } catch (error) {
      // Unclaimed, so that the next notice tries again.
      await PaymentModel.updateOne(
        { _id: id, status: 'paid' },
        { status: 'pending', paidAt: null },
      );
      throw error;
    }
    await record('payment.paid', id);
    if (done) {
      await email(payment, 'payment-received');
      return;
    }
    if (payment.consultationId) await email(payment, 'booking-not-confirmed');
    await refund(id);
  }

  const fail = (id: Types.ObjectId) =>
    PaymentModel.updateOne({ _id: id, status: 'pending' }, { status: 'failed' });

  /** Records a new attempt and sends the payer to where it is made. */
  async function begin(
    fields: Pick<Payment, 'kind' | 'amount' | 'expiresAt'> & {
      consultationId?: Types.ObjectId;
      invoiceId?: Types.ObjectId;
      payer: { name: string; email: string; userId?: string | Types.ObjectId | null };
    },
    phone: string | undefined,
    provider: 'safepay' | 'demo',
    actor: Actor,
  ): Promise<CheckoutResponse> {
    // Only the newest attempt is waited for. An older one that is paid after all is still heard.
    await PaymentModel.updateMany(
      {
        status: 'pending',
        ...(fields.invoiceId
          ? { invoiceId: fields.invoiceId }
          : { consultationId: fields.consultationId }),
      },
      { status: 'expired' },
    );
    const key = randomToken();
    const payment = await PaymentModel.create({ ...fields, provider, keyHash: hashToken(key) });
    await record('payment.start', payment._id, actor, { provider });
    const page = `${env.APP_URL}/pay/${payment.id}`;
    if (provider === 'demo') return { paymentId: payment.id, redirectUrl: `${page}#${key}` };

    try {
      if (!gateway) throw new GatewayError('not configured');
      // The key rides in the fragment, which is never sent to any server.
      const back = `${page}/return#${key}`;
      const checkout = await gateway.checkout({
        amount: fields.amount,
        orderId: payment.id,
        payer: { name: fields.payer.name, email: fields.payer.email, phone },
        returnUrl: back,
        cancelUrl: back,
      });
      await PaymentModel.updateOne({ _id: payment._id }, { tracker: checkout.tracker });
      return { paymentId: payment.id, redirectUrl: checkout.url };
    } catch (error) {
      if (!(error instanceof GatewayError)) throw error;
      logger.error({ payment: payment.id, reason: error.message }, 'Checkout failed');
      await fail(payment._id);
      throw unavailable();
    }
  }

  async function owned(id: string, key: string): Promise<Stored> {
    const payment = await PaymentModel.findOne({ _id: id, keyHash: hashToken(key) }).lean();
    if (!payment) throw notFound();
    return payment;
  }

  /** Asks Safepay itself, so a payer's return is never taken as proof of payment. */
  async function check(payment: Stored): Promise<void> {
    if (payment.provider !== 'safepay' || !gateway || !payment.tracker) return;
    if (!['pending', 'expired', 'failed'].includes(payment.status)) return;
    try {
      const state = await gateway.state(payment.tracker);
      if (state === 'paid') await settle(payment._id);
      else if (state === 'failed') await fail(payment._id);
    } catch (error) {
      if (!(error instanceof GatewayError)) throw error;
      logger.warn(
        { payment: payment._id.toString(), reason: error.message },
        'Status check failed',
      );
    }
  }

  async function view(payment: Stored): Promise<PaymentView> {
    const booking = payment.consultationId
      ? await ConsultationModel.findById(payment.consultationId).lean()
      : null;
    const invoice = payment.invoiceId
      ? await InvoiceModel.findById(payment.invoiceId, { number: 1 }).lean()
      : null;
    return {
      id: payment._id.toString(),
      kind: payment.kind,
      status: payment.status,
      amount: payment.amount,
      demo: payment.provider === 'demo',
      booking: booking
        ? {
            confirmed: booking.status === 'confirmed',
            start: booking.start.toISOString(),
            end: booking.end.toISOString(),
            mode: booking.mode,
            lawyerName: (await lawyerOfBooking(booking.lawyerId)).lawyer.name,
          }
        : null,
      invoiceNumber: invoice?.number ?? null,
    };
  }

  async function toRecords(payments: Stored[], language: Language): Promise<PaymentRecord[]> {
    return Promise.all(
      payments.map(async (payment) => ({
        id: payment._id.toString(),
        kind: payment.kind,
        provider: payment.provider,
        status: payment.status,
        amount: payment.amount,
        createdAt: payment.createdAt.toISOString(),
        paidAt: payment.paidAt?.toISOString() ?? null,
        refundedAt: payment.refundedAt?.toISOString() ?? null,
        payer: payment.payer?.name ?? '',
        reference: await reference(payment, language),
        note: payment.note,
        canRefund: payment.status === 'paid' || payment.status === 'refund_failed',
      })),
    );
  }

  const charges: BookingCharges = {
    async assertFree() {
      const settings = await readPaymentSettings();
      if (modeOf(settings, gateway) && amountDue(settings) > 0) {
        throw new AppError(
          409,
          PAYMENT_ERRORS.required,
          'A fee is payable online for this booking. Please finish on the booking page.',
        );
      }
    },
    async cancelled(consultationId) {
      const paid = await PaymentModel.find({ consultationId, status: 'paid' }, { _id: 1 }).lean();
      for (const payment of paid) await refund(payment._id);
    },
  };

  return {
    charges,

    async payForBooking(input: BookingCheckout, actor: Actor): Promise<CheckoutResponse> {
      const settings = await readPaymentSettings();
      const mode = modeOf(settings, gateway);
      const amount = amountDue(settings);
      if (!mode || amount <= 0) throw off();
      const { bookingId, ...details } = input;
      const until = new Date(Date.now() + HOLD_MINUTES * MINUTE_MS);
      const booking = await reservations.reserve(bookingId, details, actor, until);
      return begin(
        {
          kind: 'consultation',
          amount,
          expiresAt: booking.holdExpiresAt,
          consultationId: booking._id,
          payer: { name: details.name, email: details.email, userId: actor.id ?? null },
        },
        details.phone,
        mode,
        actor,
      );
    },

    async payInvoice(invoiceId: string, actor: CaseActor): Promise<CheckoutResponse> {
      // Whose invoice it is comes first, so a stranger learns nothing about how payment is set up.
      const invoice = await invoices.payableBy(invoiceId, actor);
      const mode = modeOf(await readPaymentSettings(), gateway);
      if (!mode) throw off();
      const user = await UserModel.findById(actor.id, { name: 1, email: 1, phone: 1 }).lean();
      if (!user) throw notFound();
      return begin(
        {
          kind: 'invoice',
          amount: invoice.total,
          expiresAt: new Date(Date.now() + INVOICE_PAYMENT_MINUTES * MINUTE_MS),
          invoiceId: invoice._id,
          payer: { name: user.name, email: user.email, userId: user._id },
        },
        user.phone ?? undefined,
        mode,
        actor,
      );
    },

    /** How a payment stands, for the browser that holds its key. */
    async status(id: string, key: string): Promise<PaymentView> {
      await check(await owned(id, key));
      return view(await owned(id, key));
    },

    /** The demo page's two buttons. Works only while the Admin leaves the demo switch on. */
    async demo({ key, outcome }: DemoOutcome, id: string): Promise<PaymentView> {
      const payment = await owned(id, key);
      const settings = await readPaymentSettings();
      if (payment.provider !== 'demo' || !settings.demoMode) throw notPayable();
      if (payment.status !== 'pending' || (payment.expiresAt && payment.expiresAt <= new Date())) {
        throw notPayable();
      }
      if (outcome === 'success') await settle(payment._id);
      else await fail(payment._id);
      return view(await owned(id, key));
    },

    settle,
    fail,

    /** Safepay says the money went back, perhaps from its own dashboard. */
    async refundedElsewhere(id: Types.ObjectId): Promise<void> {
      const payment = (await PaymentModel.findOneAndUpdate(
        { _id: id, status: mongoose.trusted({ $in: ['paid', 'refund_pending', 'refund_failed'] }) },
        { status: 'refund_pending' },
        { returnDocument: 'after' },
      ).lean()) as Stored | null;
      if (payment) await finishRefund(payment, {}, false);
    },

    // ---- The office -----------------------------------------------------------------------------

    async list(
      query: ListPaymentsQuery,
      actor: Actor,
      language: Language,
    ): Promise<Paginated<PaymentRecord>> {
      const filter = query.status ? { status: query.status } : {};
      const [items, total] = await Promise.all([
        PaymentModel.find(filter)
          .sort({ createdAt: -1, _id: -1 })
          .skip((query.page - 1) * query.limit)
          .limit(query.limit)
          .lean(),
        PaymentModel.countDocuments(filter),
      ]);
      await audit({ action: 'payment.list', entity: 'payment', userId: actor.id, ip: actor.ip });
      return {
        items: await toRecords(items, language),
        page: query.page,
        limit: query.limit,
        total,
      };
    },

    /** `byHand`: the office has already sent the money back and records that it did. */
    async refundByOffice(
      id: string,
      byHand: boolean,
      actor: Actor,
      language: Language,
    ): Promise<PaymentRecord> {
      const found = await PaymentModel.findById(id).lean();
      if (!found) throw notFound();
      if (found.status !== 'paid' && found.status !== 'refund_failed') throw notRefundable();
      const ok = await refund(found._id, actor, byHand || found.provider === 'offline');
      if (!ok) {
        throw new AppError(
          502,
          PAYMENT_ERRORS.unavailable,
          'The refund was not accepted. Refund it in the Safepay dashboard, then record it here.',
        );
      }
      const [after] = await toRecords(
        [(await PaymentModel.findById(id).lean()) as unknown as Stored],
        language,
      );
      if (!after) throw notFound();
      return after;
    },

    /** Money the office took itself, against an issued invoice. */
    async recordOffline(invoiceId: string, input: OfflinePayment, actor: CaseActor) {
      const invoice = await invoices.load(invoiceId, actor, { write: true });
      const id = new mongoose.Types.ObjectId();
      const now = new Date();
      if (!(await invoices.markPaid(invoice._id, now, id))) {
        throw new AppError(
          409,
          PAYMENT_ERRORS.notPayable,
          'This invoice is not waiting to be paid.',
        );
      }
      const client = await ClientModel.findById(invoice.clientId).lean();
      await PaymentModel.create({
        _id: id,
        kind: 'invoice',
        provider: 'offline',
        status: 'paid',
        amount: invoice.total,
        invoiceId: invoice._id,
        payer: { name: client?.name ?? '', email: client?.email ?? '', userId: client?.userId },
        paidAt: now,
        method: input.method,
        note: input.note,
      });
      await record('payment.offline', id, actor);
      return invoices.get(invoiceId, actor);
    },
  };
}

export type PaymentService = ReturnType<typeof createPaymentService>;
