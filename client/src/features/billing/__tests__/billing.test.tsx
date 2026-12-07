/** The case's Billing tab, an invoice, the client's invoices and the reports. */
import type { Invoice, Reports, TimeEntry } from '@casebridge/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it, vi } from 'vitest';
import { caseId, record } from '@/features/cases/__tests__/data';
import { detail } from '@/features/portal/__tests__/data';
import { browser } from '@/lib/browser';
import { page } from '@/test/content';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';

const invoiceId = '9'.repeat(24);

const invoice: Invoice = {
  id: invoiceId,
  number: 'INV-2026-0001',
  caseId,
  caseNumber: record.caseNumber,
  caseTitle: record.title,
  clientName: record.clients[0]?.name ?? '',
  status: 'issued',
  lines: [{ description: 'Filing fee', amount: 250_000, minutes: null }],
  total: 250_000,
  dueDate: '2026-12-20',
  notes: '',
  issuedAt: '2026-12-01T05:00:00.000Z',
  paidAt: null,
  overdue: false,
};

const entry: TimeEntry = {
  id: '8'.repeat(24),
  caseId,
  userName: 'Sara Ahmed',
  date: '2026-12-01',
  minutes: 90,
  description: 'Read the file',
  billable: true,
  invoice: null,
  canChange: true,
};

const theCase = http.get(`*/api/v1/cases/${caseId}`, () =>
  HttpResponse.json({ data: { case: record } }),
);

function billing(agreement: object | null) {
  server.use(
    theCase,
    http.get(`*/api/v1/cases/${caseId}/fee-agreement`, () =>
      HttpResponse.json({ data: { agreement } }),
    ),
    http.get(`*/api/v1/cases/${caseId}/time-entries`, () => page([entry])),
    http.get(`*/api/v1/cases/${caseId}/invoices`, () => page([])),
  );
}

const hourly = {
  id: 'a1',
  kind: 'hourly',
  amount: 1_000_000,
  terms: '',
  createdAt: '2026-11-01T05:00:00.000Z',
  createdByName: null,
};

const openBilling = () =>
  renderApp(`/app/cases/${caseId}?tab=billing`, { user: makeUser('lawyer') });

describe('the Billing tab', () => {
  it('shows the agreement and the time not yet billed', async () => {
    billing(hourly);
    openBilling();
    expect(await screen.findByText('Rs 10,000 an hour')).toBeVisible();
    expect(await screen.findByText('Read the file')).toBeVisible();
    expect(screen.getByText('Not yet billed')).toBeVisible();
    expect(screen.getByText('1:30')).toBeVisible();
  });

  it('makes a draft invoice from time and a charge, in paisa', async () => {
    billing(hourly);
    let sent: unknown;
    server.use(
      http.post(`*/api/v1/cases/${caseId}/invoices`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ data: { invoice } }, { status: 201 });
      }),
      http.get(`*/api/v1/invoices/${invoiceId}`, () => HttpResponse.json({ data: { invoice } })),
    );
    const user = userEvent.setup();
    const { router } = openBilling();

    await user.click(await screen.findByRole('button', { name: 'New invoice' }));
    const dialog = within(screen.getByRole('dialog'));
    await user.click(await dialog.findByRole('checkbox', { name: /Read the file/ }));
    await user.type(dialog.getByLabelText('Charge'), 'Filing fee');
    await user.type(dialog.getByLabelText('Amount (Rs)'), '2,500');
    await user.type(dialog.getByLabelText('Due date'), '2026-12-20');
    await user.click(dialog.getByRole('button', { name: 'Save draft invoice' }));

    expect(await screen.findByRole('heading', { name: 'INV-2026-0001' })).toBeVisible();
    expect(router.state.location.pathname).toBe(`/app/invoices/${invoiceId}`);
    expect(sent).toMatchObject({
      clientId: record.clients[0]?.id,
      timeEntryIds: [entry.id],
      lines: [{ description: 'Filing fee', amount: 250_000 }],
      dueDate: '2026-12-20',
    });
  });

  it('does not offer to bill time without an hourly rate', async () => {
    billing(null);
    const user = userEvent.setup();
    openBilling();
    await user.click(await screen.findByRole('button', { name: 'New invoice' }));
    expect(
      await within(screen.getByRole('dialog')).findByText(/Set an hourly fee agreement/),
    ).toBeVisible();
  });
});

describe('an invoice', () => {
  it('lets Staff record cash against it', async () => {
    let sent: unknown;
    server.use(
      http.get(`*/api/v1/invoices/${invoiceId}`, () => HttpResponse.json({ data: { invoice } })),
      http.post(`*/api/v1/invoices/${invoiceId}/payments`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ data: { invoice: { ...invoice, status: 'paid' } } });
      }),
    );
    const user = userEvent.setup();
    renderApp(`/app/invoices/${invoiceId}`, { user: makeUser('staff') });
    await user.click(await screen.findByRole('button', { name: 'Record a payment' }));
    await user.click(screen.getByRole('button', { name: 'Mark as paid' }));
    await vi.waitFor(() => expect(sent).toEqual({ method: 'cash', note: '' }));
  });

  it('gives a Lawyer no way to record money', async () => {
    server.use(
      http.get(`*/api/v1/invoices/${invoiceId}`, () => HttpResponse.json({ data: { invoice } })),
    );
    renderApp(`/app/invoices/${invoiceId}`, { user: makeUser('lawyer') });
    expect(await screen.findByRole('button', { name: 'Download PDF' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Record a payment' })).not.toBeInTheDocument();
  });
});

describe('a client’s invoices', () => {
  const portalCase = http.get(`*/api/v1/portal/cases/${caseId}`, () =>
    HttpResponse.json({ data: detail }),
  );

  it('can be paid online when payment is on', async () => {
    const loadPage = vi.spyOn(browser, 'loadPage').mockImplementation(() => {});
    server.use(
      portalCase,
      http.get(`*/api/v1/portal/cases/${caseId}/invoices`, () => page([invoice])),
      http.get('*/api/v1/public/payments/terms', () =>
        HttpResponse.json({
          data: {
            online: true,
            demo: true,
            booking: { required: false, charge: 'none', fee: 0, amountDue: 0 },
          },
        }),
      ),
      http.post(`*/api/v1/portal/invoices/${invoiceId}/checkout`, () =>
        HttpResponse.json(
          { data: { paymentId: 'p', redirectUrl: 'http://pay.test/p' } },
          { status: 201 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderApp(`/portal/cases/${caseId}/invoices`, { user: makeUser('client') });

    await user.click(await screen.findByRole('button', { name: 'Pay online' }));
    await vi.waitFor(() => expect(loadPage).toHaveBeenCalledWith('http://pay.test/p'));
    expect(screen.getByRole('button', { name: /Pay online/ })).toBeDisabled();
    loadPage.mockRestore();
  });

  it('can only be downloaded when payment is off', async () => {
    server.use(
      portalCase,
      http.get(`*/api/v1/portal/cases/${caseId}/invoices`, () => page([invoice])),
    );
    renderApp(`/portal/cases/${caseId}/invoices`, { user: makeUser('client') });
    expect(await screen.findByRole('button', { name: 'Download PDF' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Pay online' })).not.toBeInTheDocument();
  });
});

describe('reports', () => {
  const reports: Reports = {
    casesByStatus: [{ status: 'open', count: 4 }],
    hearingsByWeek: [{ weekStart: '2026-11-30', count: 3 }],
    workload: [
      {
        lawyerId: 'l1',
        name: 'Sara Ahmed',
        openCases: 4,
        upcomingHearings: 2,
        openTasks: 5,
        overdueTasks: 1,
        minutes: 90,
      },
    ],
    revenueByMonth: [{ month: '2026-12', received: 500_000, refunded: 0, demo: 500_000 }],
    conversion: { consultations: 4, becameCases: 1 },
  };

  it('shows the five reports', async () => {
    server.use(http.get('*/api/v1/reports', () => HttpResponse.json({ data: { reports } })));
    renderApp('/app/reports', { user: makeUser('admin') });
    expect(await screen.findByText(/1 of 4 consultations .* \(25%\)/)).toBeVisible();
    expect(screen.getByRole('table', { name: 'Lawyer workload' })).toHaveTextContent('Sara Ahmed');
    expect(screen.getByRole('table', { name: 'Money by month' })).toHaveTextContent(
      'December 2026',
    );
    expect(screen.getByRole('table', { name: 'Cases by status' })).toHaveTextContent('Open');
    expect(screen.getByRole('table', { name: 'Hearings per week' })).toHaveTextContent('3');
  });
});
