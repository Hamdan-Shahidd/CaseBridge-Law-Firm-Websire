import type { Faq } from '@casebridge/shared';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { page } from '@/test/content';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';

const faq: Faq = {
  id: 'f'.repeat(24),
  question: 'How much is a consultation?',
  answer: 'Rs 5,000.',
  order: 1,
  isActive: true,
  updatedAt: '2026-12-01T05:00:00.000Z',
};

describe('chat questions', () => {
  it('lets an Admin stop using a question, changing only that', async () => {
    let sent: unknown;
    server.use(
      http.get('*/api/v1/admin/faqs', () => page([faq])),
      http.patch(`*/api/v1/admin/faqs/${faq.id}`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ data: { faq: { ...faq, isActive: false } } });
      }),
    );
    const user = userEvent.setup();
    renderApp('/app/admin/faqs', { user: makeUser('admin') });

    await user.click(await screen.findByRole('button', { name: 'Stop using' }));
    expect(await screen.findByText('Question saved.')).toBeVisible();
    expect(sent).toEqual({ isActive: false });
  });

  it('adds a question and shows the public-wording note', async () => {
    let sent: unknown;
    server.use(
      http.get('*/api/v1/admin/faqs', () => page([])),
      http.post('*/api/v1/admin/faqs', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ data: { faq } }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp('/app/admin/faqs', { user: makeUser('admin') });

    await user.click(await screen.findByRole('button', { name: 'Add question' }));
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription(/State facts only/);
    await user.type(screen.getByLabelText('Question'), faq.question);
    await user.type(screen.getByLabelText('Answer'), faq.answer);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Question saved.')).toBeInTheDocument();
    expect(sent).toMatchObject({ question: faq.question, answer: faq.answer, isActive: true });
  });
});
