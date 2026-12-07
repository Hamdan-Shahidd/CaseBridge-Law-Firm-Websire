import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lawyerSummary, page, sampleLawyer } from '@/test/content';
import { renderApp } from '@/test/render';
import { server } from '@/test/server';
import { bookingId, confirmed, held, HOLD_TOKEN, slots } from './fixtures';

afterEach(() => {
  vi.useRealTimers();
});

const apiError = (code: string, status = 409) =>
  HttpResponse.json({ error: { code, message: code } }, { status });

function useBookingHandlers() {
  server.use(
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
  );
}

type User = ReturnType<typeof userEvent.setup>;

async function holdNine(user: User) {
  await user.click(await screen.findByRole('button', { name: '09:00' }));
  await user.click(screen.getByRole('button', { name: 'Continue with this time' }));
  await screen.findByRole('heading', { name: /Your details/ });
}

async function fillDetails(user: User) {
  await user.type(screen.getByLabelText('Your name'), 'Sana Visitor');
  await user.type(screen.getByLabelText('Phone'), '+92 300 1234567');
  await user.type(screen.getByLabelText('Email'), 'sana@example.test');
  await user.type(
    screen.getByLabelText('Briefly, what is it about?'),
    'A question about a rented shop.',
  );
  await user.click(screen.getByRole('button', { name: 'Review booking' }));
}

describe('booking a consultation', () => {
  // The whole flow, typing every field, takes longer than the usual limit on a busy machine.
  it('goes from a lawyer to a confirmed booking in four steps', { timeout: 20_000 }, async () => {
    useBookingHandlers();
    const sent: Record<string, unknown>[] = [];
    server.use(
      http.post('*/api/v1/public/bookings/hold', async ({ request }) => {
        sent.push((await request.json()) as Record<string, unknown>);
        return HttpResponse.json({ data: held }, { status: 201 });
      }),
      http.post(`*/api/v1/public/bookings/${bookingId}/confirm`, async ({ request }) => {
        sent.push((await request.json()) as Record<string, unknown>);
        return HttpResponse.json({ data: { booking: confirmed } });
      }),
    );
    const user = userEvent.setup();
    renderApp('/book');

    expect(await screen.findByRole('heading', { name: /Step 1 of 4/ })).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Choose Ayesha Sample' }));

    expect(await screen.findByRole('heading', { name: /Step 2 of 4/ })).toHaveFocus();
    await user.click(await screen.findByRole('radio', { name: 'Online (video call)' }));
    await holdNine(user);

    expect(screen.getByRole('timer')).toHaveTextContent(/held for you for (10:00|9:59)/);
    await fillDetails(user);

    expect(await screen.findByRole('heading', { name: /Step 4 of 4/ })).toBeInTheDocument();
    expect(screen.getByRole('timer')).toBeInTheDocument();
    expect(screen.getByText('Sana Visitor')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirm booking' }));

    expect(await screen.findByRole('heading', { name: /Consultation booked/ })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('sana@example.test');
    expect(sent).toEqual([
      { lawyerSlug: 'ayesha-sample', start: slots().days[0]?.slots[0]?.start, mode: 'online' },
      {
        name: 'Sana Visitor',
        phone: '+92 300 1234567',
        email: 'sana@example.test',
        summary: 'A question about a rented shop.',
        createAccount: false,
        language: 'en',
        holdToken: HOLD_TOKEN,
      },
    ]);
  });

  it('shows only days that have open times', async () => {
    useBookingHandlers();
    renderApp('/book?lawyer=ayesha-sample');

    const calendar = await screen.findByRole('grid');
    expect(within(calendar).getByRole('button', { name: /December 1st/ })).toBeEnabled();
    expect(within(calendar).getByRole('button', { name: /December 2nd/ })).toBeDisabled();
    expect(screen.getByText('Times are shown in Pakistan time.')).toBeInTheDocument();
  });

  it('says the slot was just taken and shows the current times', async () => {
    useBookingHandlers();
    let taken = false;
    server.use(
      http.get('*/api/v1/public/lawyers/ayesha-sample/slots', () =>
        HttpResponse.json({ data: slots({ withoutNine: taken }) }),
      ),
      http.post('*/api/v1/public/bookings/hold', () => {
        taken = true;
        return apiError('SLOT_TAKEN');
      }),
    );
    const user = userEvent.setup();
    renderApp('/book?lawyer=ayesha-sample');

    await user.click(await screen.findByRole('button', { name: '09:00' }));
    await user.click(screen.getByRole('button', { name: 'Continue with this time' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('That slot was just taken.');
    expect(await screen.findByRole('button', { name: '09:30' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '09:00' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue with this time' })).toBeDisabled();
  });

  it('returns to the times when the 10 minutes run out', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    useBookingHandlers();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp('/book?lawyer=ayesha-sample');
    await holdNine(user);

    act(() => {
      vi.advanceTimersByTime(8 * 60_000 + 5_000);
    });
    expect(
      screen.getByText('Less than 2 minutes remain to confirm this time.'),
    ).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2 * 60_000);
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('The 10 minutes ran out');
    expect(screen.getByRole('heading', { name: /Step 2 of 4/ })).toBeInTheDocument();
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
  });

  it('releases the held time when the visitor changes it, keeping their details', async () => {
    useBookingHandlers();
    let released: unknown;
    server.use(
      http.post(`*/api/v1/public/bookings/${bookingId}/release`, async ({ request }) => {
        released = await request.json();
        return HttpResponse.json({ data: { released: true } });
      }),
    );
    const user = userEvent.setup();
    renderApp('/book?lawyer=ayesha-sample');
    await holdNine(user);
    await user.type(screen.getByLabelText('Your name'), 'Sana Visitor');

    await user.click(screen.getByRole('button', { name: 'Change time' }));
    await holdNine(user);

    expect(released).toEqual({ holdToken: HOLD_TOKEN });
    expect(screen.getByLabelText('Your name')).toHaveValue('Sana Visitor');
  });

  it('goes back to the times if the hold has lapsed on the server', async () => {
    useBookingHandlers();
    server.use(
      http.post(`*/api/v1/public/bookings/${bookingId}/confirm`, () => apiError('HOLD_EXPIRED')),
    );
    const user = userEvent.setup();
    renderApp('/book?lawyer=ayesha-sample');
    await holdNine(user);
    await fillDetails(user);

    await user.click(await screen.findByRole('button', { name: 'Confirm booking' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Please choose it again.');
    expect(screen.getByRole('heading', { name: /Step 2 of 4/ })).toBeInTheDocument();
  });

  it('asks for the missing details', async () => {
    useBookingHandlers();
    const user = userEvent.setup();
    renderApp('/book?lawyer=ayesha-sample');
    await holdNine(user);

    await user.click(screen.getByRole('button', { name: 'Review booking' }));

    expect(await screen.findByText('Write at least 10 characters.')).toBeInTheDocument();
    expect(screen.getByLabelText('Phone')).toHaveAttribute('aria-invalid', 'true');
  });

  it('offers the office when nothing is open', async () => {
    useBookingHandlers();
    server.use(
      http.get('*/api/v1/public/lawyers/ayesha-sample/slots', () =>
        HttpResponse.json({ data: { slotMinutes: 30, modes: ['in_person'], days: [] } }),
      ),
    );
    renderApp('/book?lawyer=ayesha-sample');

    expect(await screen.findByText('No open times')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Contact the office' })).toBeInTheDocument();
  });
});
