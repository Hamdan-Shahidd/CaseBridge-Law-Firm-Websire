/**
 * Money for the demo: fee agreements, time and invoices on three cases (one paid at the office,
 * one paid online, one waiting), then the consultation fee with demo payments switched on.
 */
import { InvoiceModel } from '../../modules/billing/model.js';
import type { OpenedCase } from './cases-steps.js';
import { onDay, type Context } from './context.js';

const RATE = 1_000_000;

export async function billing(ctx: Context, opened: OpenedCase[]) {
  // Switched on first, so a client can pay one invoice "online".
  await ctx.admin.put('/api/v1/admin/payment-settings', {
    bookingCharge: 'full',
    consultationFee: 500_000,
    deposit: 0,
    demoMode: true,
  });

  for (const [index, item] of opened.slice(0, 3).entries()) {
    const base = `/api/v1/cases/${item.id}`;
    await ctx.admin.put(`${base}/fee-agreement`, {
      kind: 'hourly',
      amount: RATE,
      terms: 'Sample terms: payable within 14 days.',
    });
    const { entry } = await ctx.admin.post<{ entry: { id: string } }>(`${base}/time-entries`, {
      date: onDay(ctx.today, -3),
      minutes: 90 + index * 30,
      description: 'Read the file and prepared papers (sample entry)',
    });
    const { case: detail } = await ctx.admin.get<{ case: { clients: { id: string }[] } }>(base);
    const { invoice } = await ctx.admin.post<{ invoice: { id: string } }>(`${base}/invoices`, {
      clientId: detail.clients[0]?.id,
      timeEntryIds: [entry.id],
      lines: [{ description: 'Court fee (sample)', amount: 250_000 }],
      dueDate: onDay(ctx.today, 14),
    });
    await ctx.admin.post(`/api/v1/invoices/${invoice.id}/issue`);

    if (index === 0) {
      await ctx.clerk.post(`/api/v1/invoices/${invoice.id}/payments`, {
        method: 'cash',
        note: 'Sample payment',
      });
    } else if (index === 1) {
      const client = await ctx.app.signIn(item.email, ctx.password);
      const started = await client.post<{ paymentId: string; redirectUrl: string }>(
        `/api/v1/portal/invoices/${invoice.id}/checkout`,
      );
      await ctx.app.visitor.post(`/api/v1/public/payments/${started.paymentId}/demo`, {
        key: started.redirectUrl.split('#')[1],
        outcome: 'success',
      });
    }
  }
  ctx.say(`billing done: ${await InvoiceModel.countDocuments()} invoices`);
}
