/** Time entries, fee agreements and invoices on a case (G6). */
import { z } from 'zod';
import { dateSchema } from './booking.js';
import { objectIdSchema, paginationQuerySchema, VALIDATION } from './common.js';
import { amountSchema, positiveAmountSchema } from './money.js';

export const FEE_KINDS = ['hourly', 'fixed'] as const;
export const INVOICE_STATUSES = ['draft', 'issued', 'paid', 'refunded', 'void'] as const;

export type FeeKind = (typeof FEE_KINDS)[number];
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const BILLING_ERRORS = {
  /** Billed time cannot be changed; void the invoice first. */
  timeBilled: 'TIME_ALREADY_BILLED',
  /** Time can be billed only while the case has an hourly fee agreement. */
  noHourlyRate: 'NO_HOURLY_RATE',
  /** The invoice is not in a state that allows this. */
  invoiceState: 'INVOICE_STATE',
  notClientOfCase: 'CLIENT_NOT_ON_CASE',
  invoiceEmpty: 'INVOICE_EMPTY',
} as const;

const text = (max: number) => z.string().trim().max(max, { message: VALIDATION.tooLong });
const requiredText = (max: number) => text(max).min(1, { message: VALIDATION.required });

// ---- Time ---------------------------------------------------------------------------------------

const minutes = z.coerce
  .number()
  .int({ message: VALIDATION.minutes })
  .min(1, { message: VALIDATION.minutes })
  .max(1440, { message: VALIDATION.minutes });

export const timeEntryInputSchema = z.object({
  date: dateSchema,
  minutes,
  description: requiredText(500),
  billable: z.boolean().default(true),
});

export const updateTimeEntrySchema = z
  .object({
    date: dateSchema.optional(),
    minutes: minutes.optional(),
    description: requiredText(500).optional(),
    billable: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: VALIDATION.nothingToUpdate });

export const timeEntrySchema = z.object({
  id: z.string(),
  caseId: z.string(),
  userName: z.string(),
  date: z.string(),
  minutes: z.number().int(),
  description: z.string(),
  billable: z.boolean(),
  /** The number of the invoice it is on, "draft" while that invoice has none, or null. */
  invoice: z.string().nullable(),
  /** Whether this person may change or remove it. */
  canChange: z.boolean(),
});

/** `unbilled`: only billable time not yet on an invoice, for making one. */
export const listTimeQuerySchema = paginationQuerySchema.extend({
  unbilled: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});

// ---- Fee agreements -------------------------------------------------------------------------------

export const feeAgreementInputSchema = z.object({
  kind: z.enum(FEE_KINDS),
  /** The hourly rate, or the whole fixed fee. */
  amount: positiveAmountSchema,
  terms: text(2000).default(''),
});

export const feeAgreementSchema = z.object({
  id: z.string(),
  kind: z.enum(FEE_KINDS),
  amount: amountSchema,
  terms: z.string(),
  createdAt: z.string(),
  createdByName: z.string().nullable(),
});

export const feeAgreementResponseSchema = z.object({ agreement: feeAgreementSchema.nullable() });

// ---- Invoices ------------------------------------------------------------------------------------

export const invoiceLineInputSchema = z.object({
  description: requiredText(200),
  amount: positiveAmountSchema,
});

export const createInvoiceSchema = z
  .object({
    clientId: objectIdSchema,
    timeEntryIds: z.array(objectIdSchema).max(200, { message: VALIDATION.tooMany }).default([]),
    lines: z.array(invoiceLineInputSchema).max(50, { message: VALIDATION.tooMany }).default([]),
    dueDate: dateSchema,
    notes: text(1000).default(''),
  })
  .refine((value) => value.timeEntryIds.length + value.lines.length > 0, {
    message: VALIDATION.required,
    path: ['lines'],
  });

export const invoiceLineSchema = z.object({
  description: z.string(),
  amount: amountSchema,
  /** Set on lines made from time entries. */
  minutes: z.number().int().nullable(),
});

export const invoiceSchema = z.object({
  id: z.string(),
  /** Given when the invoice is issued; drafts have none. */
  number: z.string().nullable(),
  caseId: z.string(),
  caseNumber: z.string(),
  caseTitle: z.string(),
  clientName: z.string(),
  status: z.enum(INVOICE_STATUSES),
  lines: z.array(invoiceLineSchema),
  total: amountSchema,
  dueDate: z.string(),
  notes: z.string(),
  issuedAt: z.string().nullable(),
  paidAt: z.string().nullable(),
  overdue: z.boolean(),
});

export const listInvoicesQuerySchema = paginationQuerySchema.extend({
  status: z.enum(INVOICE_STATUSES).optional(),
});

export const invoiceResponseSchema = z.object({ invoice: invoiceSchema });

export type TimeEntryInput = z.input<typeof timeEntryInputSchema>;
export type CreateTimeEntry = z.output<typeof timeEntryInputSchema>;
export type UpdateTimeEntry = z.output<typeof updateTimeEntrySchema>;
export type TimeEntry = z.infer<typeof timeEntrySchema>;
export type CreateFeeAgreement = z.output<typeof feeAgreementInputSchema>;
export type FeeAgreement = z.infer<typeof feeAgreementSchema>;
export type CreateInvoice = z.output<typeof createInvoiceSchema>;
export type CreateInvoiceInput = z.input<typeof createInvoiceSchema>;
export type InvoiceLine = z.infer<typeof invoiceLineSchema>;
export type Invoice = z.infer<typeof invoiceSchema>;
export type ListTimeQuery = z.output<typeof listTimeQuerySchema>;
export type ListInvoicesQuery = z.output<typeof listInvoicesQuerySchema>;
