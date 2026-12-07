import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { page } from '@/test/content';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';
import { periodOf, step } from '../when';
import { hearing } from './data';

const filters = http.get('*/api/v1/hearings/filters', () =>
  HttpResponse.json({ data: { courts: ['Civil Court, Lahore'], lawyers: hearing.lawyers } }),
);

/** Answers the calendar and remembers what each request asked for. */
function calendar(items = [hearing]) {
  const asked: Record<string, string>[] = [];
  server.use(
    filters,
    http.get('*/api/v1/hearings', ({ request }) => {
      asked.push(Object.fromEntries(new URL(request.url).searchParams));
      return page(items);
    }),
  );
  return asked;
}

const december = '/app/calendar?view=month&date=2099-12-15';

describe('the periods shown', () => {
  it('covers a day, a Monday-to-Sunday week and a month with its whole weeks', () => {
    expect(periodOf('day', '2026-12-01')).toEqual({ from: '2026-12-01', to: '2026-12-01' });
    expect(periodOf('week', '2026-12-01')).toEqual({ from: '2026-11-30', to: '2026-12-06' });
    expect(periodOf('month', '2026-12-15')).toEqual({ from: '2026-11-30', to: '2027-01-03' });
  });

  it('steps by one period, across months of different lengths', () => {
    expect(step('day', '2026-12-31', 1)).toBe('2027-01-01');
    expect(step('week', '2026-12-01', -1)).toBe('2026-11-24');
    expect(step('month', '2027-01-31', 1)).toBe('2027-02-01');
    expect(step('month', '2027-03-31', -1)).toBe('2027-02-01');
  });
});

describe('the calendar', () => {
  it('shows the month’s hearings and asks again for another view', async () => {
    const asked = calendar();
    const user = userEvent.setup();
    const { router } = renderApp(december, { user: makeUser('staff') });

    expect(await screen.findByText(/Tariq v Aslam/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'December 2099' })).toBeInTheDocument();
    expect(asked.at(-1)).toMatchObject({ from: '2099-11-30', to: '2100-01-03', page: '1' });

    await user.click(screen.getByRole('button', { name: 'Week' }));
    await expect.poll(() => asked.at(-1)?.from).toBe('2099-12-14');
    expect(asked.at(-1)?.to).toBe('2099-12-20');
    await user.click(screen.getByRole('button', { name: 'Day' }));
    await expect.poll(() => asked.at(-1)?.to).toBe('2099-12-15');
    await user.click(screen.getByRole('button', { name: 'Next day' }));
    await expect.poll(() => asked.at(-1)?.from).toBe('2099-12-16');
    expect(router.state.location.search).toContain('view=day');
  });

  it('filters by lawyer and court', async () => {
    const asked = calendar();
    const user = userEvent.setup();
    renderApp(december, { user: makeUser('admin') });
    await screen.findByRole('option', { name: 'Zara Advocate' });

    await user.selectOptions(screen.getByLabelText('Lawyer'), hearing.lawyers[0]?.id ?? '');
    await user.selectOptions(screen.getByLabelText('Court'), 'Civil Court, Lahore');

    await expect.poll(() => asked.at(-1)?.court).toBe('Civil Court, Lahore');
    expect(asked.at(-1)?.lawyerId).toBe(hearing.lawyers[0]?.id);
  });

  it('offers a Lawyer no lawyer filter, and says when a period is empty', async () => {
    calendar([]);
    renderApp(december, { user: makeUser('lawyer') });

    expect(await screen.findByText('No hearings in this period.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Lawyer')).not.toBeInTheDocument();
  });

  it('offers to try again when loading fails', async () => {
    server.use(
      filters,
      http.get('*/api/v1/hearings', () => new HttpResponse(null, { status: 500 })),
    );
    renderApp(december, { user: makeUser('staff') });

    const alert = await screen.findByRole('alert', {}, { timeout: 15_000 });

    expect(alert).toHaveTextContent('The hearings could not be loaded.');
  }, 20_000);
});
