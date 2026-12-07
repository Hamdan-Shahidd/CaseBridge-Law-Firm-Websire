/**
 * Online payments (G1): a consultation fee at booking, and invoices. Safepay takes the money in
 * production; a "demo payment" switch simulates success so the demo needs no keys. Amounts are in
 * paisa.
 */
import { z } from 'zod';
import { linkTokenSchema } from './auth.js';
import { confirmBookingSchema, CONSULTATION_MODES } from './booking.js';
import { objectIdSchema, paginationQuerySchema, VALIDATION } from './common.js';
import { amountSchema } from './money.js';

export const PAYMENT_KINDS = ['consultation', 'invoice'] as const;
/** `offline` is money the office received itself: cash, bank transfer or cheque. */
export const PAYMENT_PROVIDERS = ['safepay', 'demo', 'offline'] as const;
export const PAYMENT_STATUSES = [
  'pending',
  'paid',
  'failed',
  'expired',
  'refund_pending',
  'refunded',
  'refund_failed',
] as const;
export const BOOKING_CHARGES = ['none', 'full', 'deposit'] as const;
export const OFFLINE_METHODS = ['cash', 'bank', 'cheque'] as const;

export type PaymentKind = (typeof PAYMENT_KINDS)[number];
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export type BookingCharge = (typeof BOOKING_CHARGES)[number];

export const PAYMENT_ERRORS = {
  /** This booking needs a fee paid online before it is confirmed. */
  required: 'PAYMENT_REQUIRED',
  /** Online payment is not set up. */
  off: 'PAYMENTS_OFF',
  /** The payment company could not be reached or refused the request. */
  unavailable: 'PAYMENT_UNAVAILABLE',
  notPayable: 'NOT_PAYABLE',
  notRefundable: 'NOT_REFUNDABLE',
} as const;

// ---- The Admin's settings ----------------------------------------------------------------------

export const paymentSettingsSchema = z
  .object({
    bookingCharge: z.enum(BOOKING_CHARGES),
    consultationFee: amountSchema,
    deposit: amountSchema,
    demoMode: z.boolean(),
  })
  .superRefine((value, context) => {
    const wrong = (path: string) =>
      context.addIssue({ code: 'custom', path: [path], message: VALIDATION.amount });
    if (value.bookingCharge !== 'none' && value.consultationFee < 100) wrong('consultationFee');
    if (
      value.bookingCharge === 'deposit' &&
      (value.deposit < 100 || value.deposit > value.consultationFee)
    ) {
      wrong('deposit');
    }
  });

export const paymentSettingsResponseSchema = z.object({
  settings: z.object({
    bookingCharge: z.enum(BOOKING_CHARGES),
    consultationFee: amountSchema,
    deposit: amountSchema,
    demoMode: z.boolean(),
  }),
  /** Set from the server's environment: null when no Safepay keys are there. */
  safepay: z.enum(['sandbox', 'production']).nullable(),
});

/** What a visitor is told before booking. */
export const paymentTermsSchema = z.object({
  /** Whether anything can be paid online at all. */
  online: z.boolean(),
  demo: z.boolean(),
  booking: z.object({
    required: z.boolean(),
    charge: z.enum(BOOKING_CHARGES),
    fee: amountSchema,
    amountDue: amountSchema,
  }),
});

// ---- Paying -------------------------------------------------------------------------------------

export const bookingCheckoutSchema = confirmBookingSchema.extend({ bookingId: objectIdSchema });

export const checkoutResponseSchema = z.object({
  paymentId: z.string(),
  /** Where the payer goes next: Safepay's page, or the demo page. */
  redirectUrl: z.string(),
});

/** Proves the browser is the one that started the payment, or holds its emailed link. */
export const paymentKeySchema = z.object({ key: linkTokenSchema });

export const demoOutcomeSchema = paymentKeySchema.extend({
  outcome: z.enum(['success', 'failure']),
});

export const paymentViewSchema = z.object({
  id: z.string(),
  kind: z.enum(PAYMENT_KINDS),
  status: z.enum(PAYMENT_STATUSES),
  amount: amountSchema,
  demo: z.boolean(),
  booking: z
    .object({
      confirmed: z.boolean(),
      start: z.string(),
      end: z.string(),
      mode: z.enum(CONSULTATION_MODES),
      lawyerName: z.string(),
    })
    .nullable(),
  invoiceNumber: z.string().nullable(),
});

export const paymentViewResponseSchema = z.object({ payment: paymentViewSchema });

// ---- The office ---------------------------------------------------------------------------------

export const offlinePaymentSchema = z.object({
  method: z.enum(OFFLINE_METHODS),
  note: z.string().trim().max(200, { message: VALIDATION.tooLong }).default(''),
});

export const listPaymentsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(PAYMENT_STATUSES).optional(),
});

export const paymentRecordSchema = z.object({
  id: z.string(),
  kind: z.enum(PAYMENT_KINDS),
  provider: z.enum(PAYMENT_PROVIDERS),
  status: z.enum(PAYMENT_STATUSES),
  amount: amountSchema,
  createdAt: z.string(),
  paidAt: z.string().nullable(),
  refundedAt: z.string().nullable(),
  payer: z.string(),
  /** The invoice number, or when the consultation was booked for. */
  reference: z.string(),
  /** Why a refund could not be made automatically, for the office to act on. */
  note: z.string(),
  canRefund: z.boolean(),
});

export type PaymentSettings = z.output<typeof paymentSettingsSchema>;
export type PaymentSettingsResponse = z.infer<typeof paymentSettingsResponseSchema>;
export type PaymentTerms = z.infer<typeof paymentTermsSchema>;
export type BookingCheckout = z.output<typeof bookingCheckoutSchema>;
export type CheckoutResponse = z.infer<typeof checkoutResponseSchema>;
export type DemoOutcome = z.output<typeof demoOutcomeSchema>;
export type PaymentView = z.infer<typeof paymentViewSchema>;
export type OfflinePayment = z.output<typeof offlinePaymentSchema>;
export type ListPaymentsQuery = z.output<typeof listPaymentsQuerySchema>;
export type PaymentRecord = z.infer<typeof paymentRecordSchema>;
