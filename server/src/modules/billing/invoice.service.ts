/**
 * Invoices. A draft gathers unbilled time and fixed lines; issuing numbers it and tells the
 * client; after that it changes only by being paid, refunded or voided. Paying is the payments
 * module's job: it calls `markPaid` and `markRefunded` here.
 */
import {
  BILLING_ERRORS,
  formatRupees,
  type CreateInvoice,
  type Invoice as InvoiceDto,
  type InvoiceStatus,
  type ListInvoicesQuery,
  type Paginated,
} from '@casebridge/shared';
import mongoose, { type Types } from 'mongoose';
import type { Env } from '../../config/env.js';
import { formatCalendarDay, karachiDate } from '../../lib/time.js';
import { AppError } from '../../middleware/errors.js';
import { audit } from '../audit/service.js';
import { caseScope, clientIdsOf, forbidden, loadCase, type CaseActor } from '../cases/access.js';
import { CaseModel, CounterModel } from '../cases/model.js';
import { ClientModel } from '../clients/model.js';
import type { Notifier } from '../notify/notifier.js';
import { readSettings } from '../settings/model.js';
import { UserModel } from '../users/model.js';
import { FeeAgreementModel, InvoiceModel, TimeEntryModel, type Invoice } from './model.js';
import { invoicePdf } from './pdf.js';

export type StoredInvoice = Invoice & { _id: Types.ObjectId };

/** What a client may see: never a draft or a voided invoice. */
const CLIENT_VISIBLE: InvoiceStatus[] = ['issued', 'paid', 'refunded'];

export const invoiceNotFound = () => new AppError(404, 'NOT_FOUND', 'Invoice not found.');
const wrongState = (message: string) => new AppError(409, BILLING_ERRORS.invoiceState, message);

export async function toInvoiceDtos(invoices: StoredInvoice[]): Promise<InvoiceDto[]> {
  const [cases, clients] = await Promise.all([
    CaseModel.find(
      { _id: mongoose.trusted({ $in: invoices.map((invoice) => invoice.caseId) }) },
      { caseNumber: 1, title: 1 },
    ).lean(),
    ClientModel.find(
      { _id: mongoose.trusted({ $in: invoices.map((invoice) => invoice.clientId) }) },
      { name: 1 },
    ).lean(),
  ]);
  const today = karachiDate(new Date());
  return invoices.map((invoice) => {
    const owner = cases.find((item) => item._id.equals(invoice.caseId));
    return {
      id: invoice._id.toString(),
      number: invoice.number ?? null,
      caseId: invoice.caseId.toString(),
      caseNumber: owner?.caseNumber ?? '',
      caseTitle: owner?.title ?? '',
      clientName: clients.find((item) => item._id.equals(invoice.clientId))?.name ?? '',
      status: invoice.status,
      lines: invoice.lines.map(({ description, amount, minutes }) => ({
        description,
        amount,
        minutes: minutes ?? null,
      })),
      total: invoice.total,
      dueDate: invoice.dueDate,
      notes: invoice.notes,
      issuedAt: invoice.issuedAt?.toISOString() ?? null,
      paidAt: invoice.paidAt?.toISOString() ?? null,
      overdue: invoice.status === 'issued' && invoice.dueDate < today,
    };
  });
}

async function dtoOf(invoice: StoredInvoice): Promise<InvoiceDto> {
  const [dto] = await toInvoiceDtos([invoice]);
  if (!dto) throw invoiceNotFound();
  return dto;
}

function record(actor: CaseActor, action: string, id: unknown) {
  return audit({
    action,
    entity: 'invoice',
    userId: actor.id,
    entityId: id as string,
    ip: actor.ip,
  });
}

async function page(filter: object, query: ListInvoicesQuery): Promise<Paginated<InvoiceDto>> {
  const [items, total] = await Promise.all([
    InvoiceModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    InvoiceModel.countDocuments(filter),
  ]);
  return {
    items: await toInvoiceDtos(items),
    page: query.page,
    limit: query.limit,
    total,
  };
}

export function createInvoiceService(deps: { env: Env; notifier: Notifier }) {
  async function load(id: string, actor: CaseActor, options: { write?: boolean } = {}) {
    const invoice = await InvoiceModel.findById(id).lean();
    if (!invoice) throw invoiceNotFound();
    await loadCase(invoice.caseId, actor, options);
    return invoice as StoredInvoice;
  }

  /** A client's own invoice, once it has been issued to them. */
  async function mine(id: string, actor: CaseActor) {
    const invoice = await InvoiceModel.findById(id).lean();
    if (!invoice) throw invoiceNotFound();
    const own = await clientIdsOf(actor.id);
    if (!own.some((clientId) => clientId.equals(invoice.clientId))) throw forbidden();
    // The case must still be reachable too: a deactivated one is gone for the client.
    await loadCase(invoice.caseId, actor);
    if (!CLIENT_VISIBLE.includes(invoice.status)) throw invoiceNotFound();
    return invoice as StoredInvoice;
  }

  async function file(invoice: StoredInvoice) {
    const [dto, settings] = await Promise.all([dtoOf(invoice), readSettings()]);
    return {
      buffer: await invoicePdf(dto, settings),
      fileName: `${dto.number ?? 'Draft invoice'}.pdf`,
    };
  }

  async function tellClient(invoice: StoredInvoice) {
    const client = await ClientModel.findById(invoice.clientId).lean();
    const user = client ? await UserModel.findById(client.userId).lean() : null;
    const owner = await CaseModel.findById(invoice.caseId).lean();
    if (!user?.isActive || !owner) return;
    const link = `/portal/cases/${owner._id.toString()}/invoices`;
    await deps.notifier.notify({
      to: user.email,
      userId: user._id,
      templateKey: 'invoice-issued',
      language: user.language,
      link,
      data: {
        name: user.name,
        invoiceNumber: invoice.number ?? '',
        total: formatRupees(invoice.total),
        due: formatCalendarDay(invoice.dueDate, user.language),
        caseNumber: owner.caseNumber,
        caseTitle: owner.title,
        link: `${deps.env.APP_URL}${link}`,
      },
    });
  }

  return {
    async listForCase(caseId: string, query: ListInvoicesQuery, actor: CaseActor) {
      const owner = await loadCase(caseId, actor);
      await audit({
        action: 'invoice.list',
        entity: 'case',
        userId: actor.id,
        entityId: owner._id,
        ip: actor.ip,
      });
      return page({ caseId: owner._id, ...(query.status && { status: query.status }) }, query);
    },

    /** Across the firm, or for a Lawyer across their own cases. */
    async listAll(query: ListInvoicesQuery, actor: CaseActor) {
      const filter: Record<string, unknown> = query.status ? { status: query.status } : {};
      if (actor.role === 'lawyer') {
        const cases = await CaseModel.find(await caseScope(actor), { _id: 1 }).lean();
        filter.caseId = mongoose.trusted({ $in: cases.map((item) => item._id) });
      }
      return page(filter, query);
    },

    async create(caseId: string, input: CreateInvoice, actor: CaseActor): Promise<InvoiceDto> {
      const owner = await loadCase(caseId, actor, { write: true });
      if (!owner.clientIds.some((id) => id.toString() === input.clientId)) {
        throw new AppError(
          400,
          BILLING_ERRORS.notClientOfCase,
          'That is not a client of this case.',
        );
      }
      const created = await mongoose.connection.transaction(async (session) => {
        const ids = [...new Set(input.timeEntryIds)];
        const entries = ids.length
          ? await TimeEntryModel.find({
              _id: mongoose.trusted({ $in: ids }),
              caseId: owner._id,
              isActive: true,
              billable: true,
              invoiceId: null,
            })
              .sort({ date: 1, _id: 1 })
              .session(session)
              .lean()
          : [];
        if (entries.length !== ids.length) {
          throw new AppError(
            409,
            BILLING_ERRORS.timeBilled,
            'Some of this time can no longer be billed. Reload and choose again.',
          );
        }
        const agreement = entries.length
          ? await FeeAgreementModel.findOne({ caseId: owner._id, isActive: true })
              .session(session)
              .lean()
          : null;
        if (entries.length && agreement?.kind !== 'hourly') {
          throw new AppError(
            409,
            BILLING_ERRORS.noHourlyRate,
            'Time can be billed only under an hourly fee agreement.',
          );
        }
        const lines = [
          ...entries.map((entry) => ({
            description: `${entry.date}: ${entry.description}`,
            minutes: entry.minutes,
            timeEntryId: entry._id,
            amount: Math.round((entry.minutes * (agreement?.amount ?? 0)) / 60),
          })),
          ...input.lines,
        ];
        const total = lines.reduce((sum, line) => sum + line.amount, 0);
        if (total <= 0) {
          throw new AppError(400, BILLING_ERRORS.invoiceEmpty, 'The invoice comes to nothing.');
        }
        const invoice = new InvoiceModel({
          caseId: owner._id,
          clientId: input.clientId,
          lines,
          total,
          dueDate: input.dueDate,
          notes: input.notes,
          createdBy: actor.id,
        });
        await invoice.save({ session });
        if (ids.length) {
          const taken = await TimeEntryModel.updateMany(
            { _id: mongoose.trusted({ $in: ids }), invoiceId: null },
            { invoiceId: invoice._id },
            { session },
          );
          if (taken.modifiedCount !== ids.length) throw wrongState('Reload and choose again.');
        }
        return invoice.toObject();
      });
      await record(actor, 'invoice.create', created._id);
      return dtoOf(created);
    },

    async get(id: string, actor: CaseActor): Promise<InvoiceDto> {
      const invoice = await load(id, actor);
      await record(actor, 'invoice.view', invoice._id);
      return dtoOf(invoice);
    },

    async issue(id: string, actor: CaseActor): Promise<InvoiceDto> {
      await load(id, actor, { write: true });
      const issued = await mongoose.connection.transaction(async (session) => {
        const now = new Date();
        const year = karachiDate(now).slice(0, 4);
        const counter = await CounterModel.findOneAndUpdate(
          { _id: `invoice-${year}` },
          { $inc: { seq: 1 } },
          { upsert: true, returnDocument: 'after', session },
        ).lean();
        const invoice = await InvoiceModel.findOneAndUpdate(
          { _id: id, status: 'draft' },
          {
            status: 'issued',
            issuedAt: now,
            number: `INV-${year}-${String(counter.seq).padStart(4, '0')}`,
          },
          { returnDocument: 'after', session },
        ).lean();
        // Thrown inside the transaction, so the number is not used up.
        if (!invoice) throw wrongState('Only a draft invoice can be issued.');
        return invoice;
      });
      await record(actor, 'invoice.issue', issued._id);
      await tellClient(issued);
      return dtoOf(issued);
    },

    /** Cancels an unpaid invoice and frees its time to be billed again. */
    async voidInvoice(id: string, actor: CaseActor): Promise<InvoiceDto> {
      await load(id, actor, { write: true });
      const voided = await mongoose.connection.transaction(async (session) => {
        const invoice = await InvoiceModel.findOneAndUpdate(
          { _id: id, status: mongoose.trusted({ $in: ['draft', 'issued'] }) },
          { status: 'void' },
          { returnDocument: 'after', session },
        ).lean();
        if (!invoice) throw wrongState('Only an unpaid invoice can be voided.');
        await TimeEntryModel.updateMany(
          { invoiceId: invoice._id },
          { invoiceId: null },
          { session },
        );
        return invoice;
      });
      await record(actor, 'invoice.void', voided._id);
      return dtoOf(voided);
    },

    async download(id: string, actor: CaseActor) {
      const invoice = await load(id, actor);
      await record(actor, 'invoice.download', invoice._id);
      return file(invoice);
    },

    // ---- The client's side ----------------------------------------------------------------------

    async listForClient(caseId: string, query: ListInvoicesQuery, actor: CaseActor) {
      const owner = await loadCase(caseId, actor);
      return page(
        {
          caseId: owner._id,
          clientId: mongoose.trusted({ $in: await clientIdsOf(actor.id) }),
          status: mongoose.trusted({ $in: CLIENT_VISIBLE }),
        },
        query,
      );
    },

    async downloadForClient(id: string, actor: CaseActor) {
      const invoice = await mine(id, actor);
      await record(actor, 'invoice.download', invoice._id);
      return file(invoice);
    },

    /** The client's issued invoice, for the payments module to charge. */
    async payableBy(id: string, actor: CaseActor): Promise<StoredInvoice> {
      const invoice = await mine(id, actor);
      if (invoice.status !== 'issued') throw wrongState('This invoice is not waiting to be paid.');
      return invoice;
    },

    load,

    /**
     * Marks the invoice paid by this payment. False if something else already settled it. Asking
     * again for the same payment is true.
     */
    async markPaid(
      id: Types.ObjectId | string,
      at: Date,
      paymentRef: Types.ObjectId,
    ): Promise<boolean> {
      const result = await InvoiceModel.updateOne(
        { _id: id, status: 'issued' },
        { status: 'paid', paidAt: at, paymentRef },
      );
      if (result.modifiedCount === 1) return true;
      return Boolean(await InvoiceModel.exists({ _id: id, paymentRef }));
    },

    /** Only if this payment is the one that paid it. */
    async markRefunded(id: Types.ObjectId | string, paymentRef: Types.ObjectId): Promise<void> {
      await InvoiceModel.updateOne({ _id: id, status: 'paid', paymentRef }, { status: 'refunded' });
    },
  };
}

export type InvoiceService = ReturnType<typeof createInvoiceService>;
