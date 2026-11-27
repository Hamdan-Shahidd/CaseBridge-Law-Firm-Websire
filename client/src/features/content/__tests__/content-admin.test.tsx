import type { AdminArticle, AdminPracticeArea } from '@casebridge/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { page } from '@/test/content';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';

const id = 'a'.repeat(24);

const area: AdminPracticeArea = {
  id,
  slug: 'family',
  name: { en: 'Family law', ur: null },
  description: 'Family matters.',
  order: 0,
  isActive: true,
};

const draft: AdminArticle = {
  id,
  title: 'A draft article',
  slug: 'a-draft-article',
  body: 'General words.',
  status: 'draft',
  publishedAt: null,
  updatedAt: '2026-11-20T10:00:00.000Z',
  authorName: 'Test staff',
};

const articleResponse = (article: AdminArticle) => HttpResponse.json({ data: { article } });

describe('practice area management', () => {
  it('adds a practice area', async () => {
    let sent: unknown;
    server.use(
      http.get('*/api/v1/admin/practice-areas', () => page<AdminPracticeArea>([])),
      http.post('*/api/v1/admin/practice-areas', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ data: { practiceArea: area } }, { status: 201 });
      }),
    );
    renderApp('/app/admin/practice-areas', { user: makeUser('admin') });

    await userEvent.click(await screen.findByRole('button', { name: 'Add a practice area' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Name in English'), 'Family law');
    await userEvent.type(within(dialog).getByLabelText('Description'), 'Family matters.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Family law was saved.')).toBeInTheDocument();
    expect(sent).toEqual({
      name: { en: 'Family law', ur: null },
      description: 'Family matters.',
      order: 0,
    });
  });

  it('shows a taken web address beside its field', async () => {
    server.use(
      http.get('*/api/v1/admin/practice-areas', () => page([area])),
      http.patch(`*/api/v1/admin/practice-areas/${id}`, () =>
        HttpResponse.json({ error: { code: 'SLUG_TAKEN', message: 'Taken.' } }, { status: 409 }),
      ),
    );
    renderApp('/app/admin/practice-areas', { user: makeUser('admin') });

    await userEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText('That web address is already used. Choose another.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Web address (optional)')).toHaveAttribute('aria-invalid', 'true');
  });

  it('asks before deactivating', async () => {
    let called = false;
    server.use(
      http.get('*/api/v1/admin/practice-areas', () => page([area])),
      http.post(`*/api/v1/admin/practice-areas/${id}/deactivate`, () => {
        called = true;
        return HttpResponse.json({ data: { practiceArea: { ...area, isActive: false } } });
      }),
    );
    renderApp('/app/admin/practice-areas', { user: makeUser('admin') });

    await userEvent.click(await screen.findByRole('button', { name: 'Deactivate' }));
    expect(called).toBe(false);
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Deactivate' }),
    );

    expect(await screen.findByText('Family law was deactivated.')).toBeInTheDocument();
    expect(called).toBe(true);
  });

  it.each(['staff', 'lawyer'] as const)('is closed to a %s', async (role) => {
    renderApp('/app/admin/practice-areas', { user: makeUser(role) });

    expect(
      await screen.findByRole('heading', { name: "You don't have access to this page" }),
    ).toBeInTheDocument();
  });
});

describe('lawyer profile management', () => {
  it('creates a profile with one court per line', async () => {
    const account = makeUser('lawyer', { id: 'b'.repeat(24), name: 'Sample Lawyer' });
    let sent: unknown;
    server.use(
      http.get('*/api/v1/admin/lawyer-profiles', () => page([])),
      http.get('*/api/v1/admin/users', () => page([account])),
      http.get('*/api/v1/admin/practice-areas', () => page([area])),
      http.post('*/api/v1/admin/lawyer-profiles', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(
          {
            data: {
              profile: {
                id,
                userId: account.id,
                name: account.name,
                slug: 'sample-lawyer',
                bio: '',
                practiceAreaIds: [id],
                city: 'Lahore',
                courts: [],
                education: [],
                languages: [],
                isPublished: false,
                userActive: true,
              },
            },
          },
          { status: 201 },
        );
      }),
    );
    renderApp('/app/admin/lawyers', { user: makeUser('admin') });

    await userEvent.click(await screen.findByRole('button', { name: 'Add a profile' }));
    await userEvent.selectOptions(await screen.findByLabelText('Lawyer account'), account.id);
    await userEvent.type(screen.getByLabelText('City'), 'Lahore');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Family law' }));
    await userEvent.type(screen.getByLabelText('Courts'), 'District courts{Enter}High Court');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Sample Lawyer was saved.')).toBeInTheDocument();
    expect(sent).toMatchObject({
      userId: account.id,
      city: 'Lahore',
      practiceAreaIds: [id],
      courts: ['District courts', 'High Court'],
      education: [],
    });
  });
});

describe('article editor', () => {
  it('lets staff save a draft but not publish it', async () => {
    let sent: unknown;
    server.use(
      http.post('*/api/v1/admin/articles', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ data: { article: draft } }, { status: 201 });
      }),
      http.get(`*/api/v1/admin/articles/${id}`, () => articleResponse(draft)),
    );
    const { router } = renderApp('/app/articles/new', { user: makeUser('staff') });

    await userEvent.type(await screen.findByLabelText('Title'), 'A draft article');
    await userEvent.type(screen.getByLabelText('Text'), 'General words.');
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    expect(await screen.findByText('A draft article was saved.')).toBeInTheDocument();
    expect(sent).toEqual({ title: 'A draft article', body: 'General words.' });
    expect(router.state.location.pathname).toBe(`/app/articles/${id}`);
    expect(await screen.findByText('An Admin publishes drafts.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publish' })).not.toBeInTheDocument();
  });

  it('lets an Admin publish a saved draft', async () => {
    server.use(
      http.get(`*/api/v1/admin/articles/${id}`, () => articleResponse(draft)),
      http.post(`*/api/v1/admin/articles/${id}/publish`, () =>
        articleResponse({ ...draft, status: 'published', publishedAt: draft.updatedAt }),
      ),
    );
    renderApp(`/app/articles/${id}`, { user: makeUser('admin') });

    await userEvent.click(await screen.findByRole('button', { name: 'Publish' }));

    expect(
      await screen.findByText('A draft article is now on the public website.'),
    ).toBeInTheDocument();
  });

  it('shows a published article to staff without letting them change it', async () => {
    server.use(
      http.get(`*/api/v1/admin/articles/${id}`, () =>
        articleResponse({ ...draft, status: 'published', publishedAt: draft.updatedAt }),
      ),
    );
    renderApp(`/app/articles/${id}`, { user: makeUser('lawyer') });

    expect(await screen.findByLabelText('Title')).toHaveAttribute('readonly');
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
  });
});
