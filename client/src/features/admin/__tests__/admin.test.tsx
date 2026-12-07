import { DEFAULT_SETTINGS } from '@casebridge/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { page } from '@/test/content';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';

const admin = makeUser('admin');
const open = (path: string) => {
  const user = userEvent.setup();
  const { router } = renderApp(path, { user: admin });
  return { user, router };
};

const template = {
  key: 'new-message',
  subject: { en: 'New message', ur: null },
  body: { en: 'Read it: {{link}}', ur: null },
  variables: [{ name: 'link', required: true }],
  changed: true,
};

describe('the admin pages', () => {
  it('are closed to everyone but Admins', async () => {
    renderApp('/app/admin/activity', { user: makeUser('staff') });

    expect(await screen.findByRole('heading', { name: /access/i })).toBeInTheDocument();
  });

  it('save the firm details and office hours', async () => {
    let sent: unknown;
    server.use(
      http.put('*/api/v1/admin/settings', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ data: { settings: DEFAULT_SETTINGS } });
      }),
    );
    const { user } = open('/app/admin/settings');
    const name = await screen.findByLabelText('Firm name');

    await user.clear(name);
    await user.type(name, 'Example Chambers');
    await user.click(screen.getByRole('checkbox', { name: 'Monday' }));
    await user.click(screen.getByRole('button', { name: 'Save details' }));

    expect(await screen.findByText('The firm details were saved.')).toBeInTheDocument();
    expect(sent).toMatchObject({
      name: 'Example Chambers',
      phone: null,
      officeHours: [{ day: 1, open: '09:00', close: '17:00' }],
    });
  });

  it('show a template’s problem beside the field', async () => {
    server.use(
      http.get('*/api/v1/admin/email-templates', () =>
        HttpResponse.json({ data: { templates: [template] } }),
      ),
      http.put('*/api/v1/admin/email-templates/new-message', () =>
        HttpResponse.json(
          {
            error: {
              code: 'TEMPLATE_INVALID',
              message: 'Check.',
              details: [{ path: 'body.body.en', message: 'validation.templateRequired' }],
            },
          },
          { status: 400 },
        ),
      ),
    );
    const { user } = open('/app/admin/email-templates');

    expect(await screen.findByText('{{link}}')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save template' }));

    expect(await screen.findByText('A required word is missing from the text.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Restore original' })).toBeInTheDocument();
  });

  it('send a failed email again', async () => {
    let retried = 0;
    const failed = {
      id: '1'.repeat(24),
      type: 'new-message',
      to: 'sana@example.test',
      subject: 'New message',
      status: 'failed',
      attempts: 4,
      lastError: 'Connection refused',
      createdAt: '2026-11-24T06:00:00.000Z',
      sentAt: null,
      nextAttemptAt: null,
    };
    server.use(
      http.get('*/api/v1/admin/notifications', () => page([failed])),
      http.post(`*/api/v1/admin/notifications/${failed.id}/retry`, () => {
        retried += 1;
        return HttpResponse.json({ data: { queued: true } });
      }),
    );
    const { user } = open('/app/admin/delivery');

    expect(await screen.findByText('Last error: Connection refused')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send again to sana@example.test' }));

    expect(await screen.findByText('Queued to be sent again.')).toBeInTheDocument();
    expect(retried).toBe(1);
  });

  it('show the activity log in words and filter it', async () => {
    const asked: URLSearchParams[] = [];
    const entry = {
      id: '2'.repeat(24),
      at: '2026-11-24T06:00:00.000Z',
      user: { id: '3'.repeat(24), name: 'Sana Tariq', role: 'client' },
      action: 'document.download',
      entity: 'document',
      entityId: '4'.repeat(24),
      record: 'interim order.pdf',
      caseNumber: '2026-0001',
      ip: '127.0.0.1',
      via: 'portal',
    };
    server.use(
      http.get('*/api/v1/admin/audit-logs/filters', () =>
        HttpResponse.json({
          data: { users: [], entities: ['document'], actions: ['document.download'] },
        }),
      ),
      http.get('*/api/v1/admin/audit-logs', ({ request }) => {
        asked.push(new URL(request.url).searchParams);
        return page([entry]);
      }),
    );
    const { user, router } = open('/app/admin/activity');

    const row = (await screen.findByText('interim order.pdf')).closest('tr') as HTMLElement;
    expect(row).toHaveTextContent('Sana Tariq');
    expect(row).toHaveTextContent('Opened a document');
    expect(row).toHaveTextContent('Through the client portal');
    expect(row).toHaveTextContent('Case 2026-0001');
    await within(screen.getByLabelText('Action')).findByRole('option', {
      name: 'Opened a document',
    });
    await user.selectOptions(screen.getByLabelText('Action'), 'document.download');
    await user.type(screen.getByLabelText('Case number'), '2026-0001');
    await user.click(screen.getByRole('button', { name: 'Show entries' }));

    await waitFor(() => expect(asked.at(-1)?.get('caseNumber')).toBe('2026-0001'));
    expect(asked.at(-1)?.get('action')).toBe('document.download');
    expect(router.state.location.search).toContain('caseNumber=2026-0001');
  });
});
