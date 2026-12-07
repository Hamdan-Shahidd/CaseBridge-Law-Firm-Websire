import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { page } from '@/test/content';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';

const item = {
  id: '1'.repeat(24),
  type: 'task-assigned',
  subject: 'A task for you, case 2026-0001',
  link: '/app/tasks',
  read: false,
  createdAt: '2026-11-24T06:00:00.000Z',
};

function open(items = [item]) {
  const read: string[] = [];
  server.use(
    http.get('*/api/v1/notifications/unread-count', () =>
      HttpResponse.json({ data: { unread: items.filter((i) => !i.read).length } }),
    ),
    http.get('*/api/v1/notifications', () => page(items)),
    http.get('*/api/v1/tasks', () => page([])),
    http.patch('*/api/v1/notifications/:id/read', ({ params }) => {
      read.push(String(params.id));
      return HttpResponse.json({ data: { read: true } });
    }),
    http.post('*/api/v1/notifications/read-all', () => {
      read.push('all');
      return HttpResponse.json({ data: { read: true } });
    }),
  );
  const user = userEvent.setup();
  const { router } = renderApp('/app', { user: makeUser('staff') });
  return { user, router, read };
}

describe('the notification bell', () => {
  it('counts what is unread, and opening an entry reads it and goes there', async () => {
    const { user, router, read } = open();

    await user.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    const panel = await screen.findByRole('dialog');
    await user.click(await within(panel).findByRole('button', { name: /A task for you/ }));

    expect(await screen.findByRole('heading', { name: 'Tasks' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/app/tasks');
    expect(read).toEqual([item.id]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('marks everything read at once', async () => {
    const { user, read } = open();

    await user.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    await user.click(await screen.findByRole('button', { name: 'Mark all as read' }));

    expect(read).toEqual(['all']);
  });

  it('says when there is nothing', async () => {
    const { user } = open([]);

    await user.click(await screen.findByRole('button', { name: 'Notifications' }));

    expect(await screen.findByText('No notifications yet.')).toBeInTheDocument();
  });

  it('is not shown to visitors', async () => {
    renderApp('/', { user: null });

    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Notifications/ })).not.toBeInTheDocument();
  });
});
