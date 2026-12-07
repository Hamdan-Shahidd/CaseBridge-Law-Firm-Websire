/** Paying: the booking wizard's fee, the demo and return pages, refunds and the Admin's switch. */
import type { PaymentRecord, PaymentTerms, PaymentView } from '@casebridge/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it, vi } from 'vitest';
import { bookingId, held, HOLD_TOKEN, slots } from '@/features/booking/__tests__/fixtures';
import { browser } from '@/lib/browser';
import { lawyerSummary, page, sampleLawyer } from '@/test/content';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';

const paymentId = 'f'.repeat(24);
const KEY = 'k'.repeat(43);

const terms: PaymentTerms = {
  online: true,
  demo: true,
  booking: { required: true, charge: 'deposit', fee: 500_000, amountDue: 100_000 },
};

const view = (extra: Partial<PaymentView> = {}): PaymentView => ({
  id: paymentId,
  kind: 'consultation',
  status: 'pending',
  amount: 100_000,
  demo: true,
  booking: {
    confirmed: false,
    start: '2026-12-01T04:00:00.000Z',
    end: '2026-12-01T04:30:00.000Z',
    mode: 'online',
    lawyerName: 'Ayesha Sample',
  },
  invoiceNumber: null,
  ...extra,
});

const answer = (payment: PaymentView) => HttpResponse.json({ data: { payment } });
const status = (payment: PaymentView) =>
  http.post(`*/api/v1/public/payments/${paymentId}/status`, () => answer(payment));

describe('booking with a fee', () => {
  it('says what is payable, then leaves for the payment page', { timeout: 20_000 }, async () => {
    const loadPage = vi.spyOn(browser, 'loadPage').mockImplementation(() => {});
    let sent: unknown;
    server.use(
      http.get('*/api/v1/public/payments/terms', () => HttpResponse.json({ data: terms })),
      http.get('*/api/v1/public/lawyers', () => page([lawyerSummary])),
      http.get('*/api/v1/public/lawyers/ayesha-sample', () =>
        HttpResponse.json({ data: { lawyer: sampleLawyer } }),
      ),
      http.get('*/api/v1/public/lawyers/ayesha-sample/slots', () =>
        HttpResponse.json({ data: slots() }),
      ),
      http.post('*/api/v1/public/bookings/hold', () =>
        HttpResponse.json({ data: held }, { status: 201 }),
      ),
      http.post('*/api/v1/public/payments/booking', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(
          { data: { paymentId, redirectUrl: `http://pay.test/${paymentId}#${KEY}` } },
          { status: 201 },
        );
      }),
    );
    const user = userEvent.setup();
    renderApp('/book?lawyer=ayesha-sample');
    await user.click(await screen.findByRole('button', { name: '09:00' }));
    await user.click(screen.getByRole('button', { name: 'Continue with this time' }));
    await user.type(await screen.findByLabelText('Your name'), 'Sana Visitor');
    await user.type(screen.getByLabelText('Phone'), '+92 300 1234567');
    await user.type(screen.getByLabelText('Email'), 'sana@example.test');
    await user.type(screen.getByLabelText('Briefly, what is it about?'), 'A rented shop question.');
    await user.click(screen.getByRole('button', { name: 'Review booking' }));

    const fee = await screen.findByRole('note');
    expect(fee).toHaveTextContent('A deposit of Rs 1,000, from the fee of Rs 5,000');
    expect(fee).toHaveTextContent('Demo payment: no money moves.');
    expect(screen.queryByRole('button', { name: 'Confirm booking' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Pay Rs 1,000 and book' }));
    await vi.waitFor(() =>
      expect(loadPage).toHaveBeenCalledWith(`http://pay.test/${paymentId}#${KEY}`),
    );
    expect(sent).toMatchObject({ bookingId, holdToken: HOLD_TOKEN, name: 'Sana Visitor' });
    loadPage.mockRestore();
  });
});

describe('the demo payment page', () => {
  it('simulates a payment and says the consultation is booked', async () => {
    let sent: unknown;
    server.use(
      status(view()),
      http.post(`*/api/v1/public/payments/${paymentId}/demo`, async ({ request }) => {
        sent = await request.json();
        return answer(view({ status: 'paid' }));
      }),
    );
    const user = userEvent.setup();
    renderApp(`/pay/${paymentId}#${KEY}`);

    expect(await screen.findByText(/no card is asked for and no money moves/i)).toBeVisible();
    expect(await screen.findByText(/Consultation with Ayesha Sample/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Simulate a successful payment' }));
    expect(await screen.findByText(/Your consultation is booked/)).toBeVisible();
    expect(sent).toEqual({ key: KEY, outcome: 'success' });
  });

  it('offers to choose again after a failure', async () => {
    server.use(status(view({ status: 'failed' })));
    renderApp(`/pay/${paymentId}#${KEY}`);
    expect(await screen.findByText(/did not go through/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Choose a time again' })).toHaveAttribute(
      'href',
      '/book',
    );
  });
});

describe('the return page', () => {
  it('waits while nothing is confirmed, and has no demo buttons', async () => {
    server.use(status(view({ demo: false })));
    renderApp(`/pay/${paymentId}/return#${KEY}?tracker=track_1`);
    expect(await screen.findByText(/Waiting for the payment company/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Check again' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Simulate/ })).not.toBeInTheDocument();
  });

  it('says an invoice is paid', async () => {
    server.use(
      status(view({ kind: 'invoice', status: 'paid', booking: null, invoiceNumber: 'INV-1' })),
    );
    renderApp(`/pay/${paymentId}/return#${KEY}`);
    expect(await screen.findByText(/The invoice is paid/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to your portal' })).toBeInTheDocument();
  });

  it('asks nothing without the key', async () => {
    renderApp(`/pay/${paymentId}/return`);
    expect(await screen.findByText(/This payment link is not complete/)).toBeVisible();
  });
});

describe('the office', () => {
  const record: PaymentRecord = {
    id: paymentId,
    kind: 'invoice',
    provider: 'safepay',
    status: 'refund_failed',
    amount: 250_000,
    createdAt: '2026-12-01T05:00:00.000Z',
    paidAt: '2026-12-01T05:01:00.000Z',
    refundedAt: null,
    payer: 'Ali Khan',
    reference: 'invoice INV-2026-0001',
    note: 'Safepay did not accept the refund.',
    canRefund: true,
  };

  it('lets an Admin record a refund made by hand, after asking', async () => {
    let sent: unknown;
    server.use(
      http.get('*/api/v1/payments', () => page([record])),
      http.post(`*/api/v1/payments/${paymentId}/refund`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ data: { payment: { ...record, status: 'refunded' } } });
      }),
    );
    const user = userEvent.setup();
    renderApp('/app/payments', { user: makeUser('admin') });

    expect(
      await screen.findByText('Refund needed', { selector: '[data-slot="badge"]' }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Record as refunded by hand' }));
    expect(sent).toBeUndefined();
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Record as refunded by hand',
      }),
    );
    await vi.waitFor(() => expect(sent).toEqual({ byHand: true }));
  });

  it('shows Staff the payments without a way to refund', async () => {
    server.use(http.get('*/api/v1/payments', () => page([record])));
    renderApp('/app/payments', { user: makeUser('staff') });
    expect(await screen.findByText('Ali Khan')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Refund' })).not.toBeInTheDocument();
  });

  it('saves the fee in paisa, and warns about demo payments', async () => {
    let sent: unknown;
    const settings = { bookingCharge: 'none', consultationFee: 0, deposit: 0, demoMode: false };
    server.use(
      http.get('*/api/v1/admin/payment-settings', () =>
        HttpResponse.json({ data: { settings, safepay: null } }),
      ),
      http.put('*/api/v1/admin/payment-settings', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ data: { settings: sent, safepay: null } });
      }),
    );
    const user = userEvent.setup();
    renderApp('/app/admin/payments', { user: makeUser('admin') });

    expect(await screen.findByText(/never leave it on for real clients/)).toBeVisible();
    await user.selectOptions(screen.getByLabelText('When booking a consultation'), 'full');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText(/Enter an amount in rupees/)).toBeVisible();
    expect(sent).toBeUndefined();

    await user.type(screen.getByLabelText('Consultation fee (Rs)'), '5,000');
    await user.click(screen.getByRole('checkbox', { name: 'Demo payments' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await vi.waitFor(() =>
      expect(sent).toEqual({
        bookingCharge: 'full',
        consultationFee: 500_000,
        deposit: 0,
        demoMode: true,
      }),
    );
  });
});
