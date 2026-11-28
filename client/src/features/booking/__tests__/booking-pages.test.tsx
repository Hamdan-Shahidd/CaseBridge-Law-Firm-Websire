import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { page } from '@/test/content';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';
import { availability, bookingId, confirmed, consultation, MANAGE_TOKEN, slots } from './fixtures';

const booking = (value: typeof confirmed) => HttpResponse.json({ data: { booking: value } });
const manageUrl = `/bookings/${bookingId}/manage#${MANAGE_TOKEN}`;
const lookup = (value = confirmed) =>
  http.post(`*/api/v1/public/bookings/${bookingId}/lookup`, () => booking(value));

describe('the emailed booking link', () => {
  it('shows the booking and sends the secret in the request body', async () => {
    let sent: unknown;
    server.use(
      http.post(`*/api/v1/public/bookings/${bookingId}/lookup`, async ({ request }) => {
        sent = await request.json();
        return booking(confirmed);
      }),
    );
    renderApp(manageUrl);

    expect(await screen.findByText('Ayesha Sample')).toBeInTheDocument();
    expect(screen.getByText(/Tuesday,? 1 December 2026/)).toBeInTheDocument();
    expect(sent).toEqual({ token: MANAGE_TOKEN });
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex',
    );
  });

  it('moves the booking to a new time', async () => {
    let sent: unknown;
    server.use(
      lookup(),
      http.get('*/api/v1/public/lawyers/ayesha-sample/slots', () =>
        HttpResponse.json({ data: slots() }),
      ),
      http.patch(`*/api/v1/public/bookings/${bookingId}/reschedule`, async ({ request }) => {
        sent = await request.json();
        return booking({
          ...confirmed,
          start: '2026-12-01T04:30:00.000Z',
          end: '2026-12-01T05:00:00.000Z',
        });
      }),
    );
    renderApp(manageUrl);

    await userEvent.click(await screen.findByRole('button', { name: 'Choose a new time' }));
    await userEvent.click(await screen.findByRole('button', { name: '09:30' }));
    await userEvent.click(screen.getByRole('button', { name: /Move to Tuesday/ }));

    expect(await screen.findByText('Your consultation was moved.')).toBeInTheDocument();
    expect(screen.getByText('09:30–10:00')).toBeInTheDocument();
    expect(sent).toEqual({
      token: MANAGE_TOKEN,
      start: '2026-12-01T04:30:00.000Z',
      mode: 'online',
    });
  });

  it('cancels only after asking', async () => {
    let called = false;
    server.use(
      lookup(),
      http.post(`*/api/v1/public/bookings/${bookingId}/cancel`, () => {
        called = true;
        return booking({ ...confirmed, status: 'cancelled', canChange: false });
      }),
    );
    renderApp(manageUrl);

    await userEvent.click(await screen.findByRole('button', { name: 'Cancel booking' }));
    expect(called).toBe(false);
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel booking' }),
    );

    expect(await screen.findByText('This consultation is cancelled.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Book another consultation' })).toBeInTheDocument();
  });

  it('offers no changes within 24 hours', async () => {
    server.use(lookup({ ...confirmed, canChange: false }));
    renderApp(manageUrl);

    expect(await screen.findByText(/can no longer be changed online/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).not.toBeInTheDocument();
  });

  it('explains a link that does not work', async () => {
    server.use(
      http.post(`*/api/v1/public/bookings/${bookingId}/lookup`, () =>
        HttpResponse.json({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404 }),
      ),
    );
    renderApp(manageUrl);

    expect(await screen.findByText(/This link does not open a booking/)).toBeInTheDocument();
  });

  it('asks nothing of the server when the link is incomplete', async () => {
    renderApp(`/bookings/${bookingId}/manage#short`);

    expect(await screen.findByText(/This link does not open a booking/)).toBeInTheDocument();
  });
});

describe('working hours', () => {
  const lawyers = http.get('*/api/v1/availability', () =>
    HttpResponse.json({
      data: { lawyers: [{ id: availability.lawyerId, name: 'Ayesha Sample' }] },
    }),
  );
  const settings = http.get(`*/api/v1/availability/${availability.lawyerId}`, () =>
    HttpResponse.json({ data: { availability } }),
  );

  it('lets a lawyer change their own week and save it', async () => {
    let sent: unknown;
    server.use(
      lawyers,
      settings,
      http.put(`*/api/v1/availability/${availability.lawyerId}`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ data: { availability } });
      }),
    );
    renderApp('/app/availability', { user: makeUser('lawyer') });

    await userEvent.selectOptions(await screen.findByLabelText('Length of a consultation'), '60');
    await userEvent.click(screen.getByRole('button', { name: 'Add a break' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Online (video call)' }));
    await userEvent.type(
      screen.getByLabelText('Video-call link for online consultations (optional)'),
      'https://meet.example.test/room',
    );
    await userEvent.type(screen.getByLabelText('Date off'), '2099-01-05');
    await userEvent.click(screen.getByRole('button', { name: 'Add day off' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save working hours' }));

    expect(
      await screen.findByText('The working hours of Ayesha Sample were saved.'),
    ).toBeInTheDocument();
    expect(sent).toEqual({
      slotMinutes: 60,
      weeklyHours: [{ day: 1, start: '09:00', end: '17:00' }],
      breaks: [{ day: 1, start: '13:00', end: '14:00' }],
      daysOff: ['2099-01-05'],
      modes: ['in_person', 'online'],
      meetingUrl: 'https://meet.example.test/room',
    });
  });

  it('points out an end before the start', async () => {
    server.use(lawyers, settings);
    renderApp('/app/availability', { user: makeUser('lawyer') });

    const row = await screen.findByRole('group', { name: 'Weekly working hours, row 1' });
    await userEvent.selectOptions(within(row).getByLabelText('To'), '08:00');
    await userEvent.click(screen.getByRole('button', { name: 'Save working hours' }));

    expect(await screen.findByText('The end must be after the start.')).toBeInTheDocument();
  });

  it('lets staff choose which lawyer', async () => {
    server.use(lawyers, settings);
    renderApp('/app/availability', { user: makeUser('staff') });

    expect(screen.queryByLabelText('Length of a consultation')).not.toBeInTheDocument();
    await userEvent.selectOptions(await screen.findByLabelText('Lawyer'), availability.lawyerId);

    expect(await screen.findByLabelText('Length of a consultation')).toHaveValue('30');
  });
});

describe('consultations', () => {
  const list = http.get('*/api/v1/consultations', () => page([consultation]));
  const one = http.get(`*/api/v1/consultations/${bookingId}`, () =>
    HttpResponse.json({ data: { consultation } }),
  );

  it('lets staff open one and cancel it', async () => {
    let cancelled = false;
    server.use(
      list,
      one,
      http.post(`*/api/v1/consultations/${bookingId}/cancel`, () => {
        cancelled = true;
        return HttpResponse.json({
          data: { consultation: { ...consultation, status: 'cancelled', cancelledBy: 'firm' } },
        });
      }),
    );
    renderApp('/app/consultations', { user: makeUser('staff') });

    await userEvent.click(
      await screen.findByRole('button', { name: /Open consultation with Sana Visitor/ }),
    );
    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByText('A question about a rented shop.')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel consultation' }));
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel consultation' }),
    );

    expect(
      await screen.findByText('The consultation was cancelled and the visitor was emailed.'),
    ).toBeInTheDocument();
    expect(cancelled).toBe(true);
    expect(await within(dialog).findByText('Cancelled by the firm')).toBeInTheDocument();
  });

  it('shows a client their history in the portal', async () => {
    server.use(list);
    renderApp('/portal', { user: makeUser('client') });

    expect(await screen.findByText('Ayesha Sample')).toBeInTheDocument();
    expect(screen.getByText('Confirmed')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Open consultation/ })).not.toBeInTheDocument();
  });
});
