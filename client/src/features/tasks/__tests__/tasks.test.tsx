import type { Task } from '@casebridge/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { caseId, record } from '@/features/cases/__tests__/data';
import { page } from '@/test/content';
import { makeUser, renderApp } from '@/test/render';
import { server } from '@/test/server';

const task: Task = {
  id: '5'.repeat(24),
  caseId,
  caseNumber: '2026-0001',
  caseTitle: 'Tariq v Aslam',
  title: 'File the reply',
  assigneeId: '6'.repeat(24),
  assigneeName: 'Clerk Example',
  dueDate: '2026-11-20',
  priority: 'high',
  status: 'todo',
  overdue: true,
  completedAt: null,
};
const later: Task = {
  ...task,
  id: '7'.repeat(24),
  title: 'Collect the order',
  dueDate: '2099-01-01',
  priority: 'normal',
  overdue: false,
};

/** Answers the task list, keeping each query asked for. */
function lists(tasks: Task[] = [task, later]) {
  const asked: URLSearchParams[] = [];
  server.use(
    http.get('*/api/v1/tasks', ({ request }) => {
      asked.push(new URL(request.url).searchParams);
      return page(tasks);
    }),
  );
  return asked;
}

describe('the tasks page', () => {
  it('opens a clerk on everybody’s week, with the late ones marked', async () => {
    const asked = lists();
    renderApp('/app/tasks', { user: makeUser('staff') });

    const late = (await screen.findByText('File the reply')).closest('li') as HTMLElement;

    expect(late).toHaveTextContent('Overdue');
    expect(late).toHaveTextContent('High priority');
    expect(late).toHaveTextContent('Due 20 November 2026');
    expect(within(late).getByRole('link', { name: /2026-0001/ })).toHaveAttribute(
      'href',
      `/app/cases/${caseId}?tab=tasks`,
    );
    const other = screen.getByText('Collect the order').closest('li');
    expect(other).not.toHaveTextContent('Overdue');
    expect(screen.getByText('2 tasks, 1 overdue')).toBeInTheDocument();
    expect(asked[0]?.get('due')).toBe('week');
    expect(asked[0]?.get('mine')).toBeNull();
  });

  it('opens a Lawyer on their own', async () => {
    const asked = lists();
    renderApp('/app/tasks', { user: makeUser('lawyer') });

    await screen.findByText('File the reply');

    expect(asked[0]?.get('mine')).toBe('true');
  });

  it('asks again when a filter changes', async () => {
    const asked = lists();
    const user = userEvent.setup();
    renderApp('/app/tasks', { user: makeUser('staff') });
    await screen.findByText('File the reply');

    await user.selectOptions(screen.getByLabelText('Due'), 'overdue');
    await user.selectOptions(screen.getByLabelText('Assigned to'), 'me');

    await screen.findByText('File the reply');
    expect(asked.at(-1)?.get('due')).toBe('overdue');
    expect(asked.at(-1)?.get('mine')).toBe('true');
  });

  it('saves a new status straight from the list', async () => {
    lists([task]);
    let sent: unknown;
    server.use(
      http.patch(`*/api/v1/tasks/${task.id}`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ data: { task: { ...task, status: 'done', overdue: false } } });
      }),
    );
    const user = userEvent.setup();
    renderApp('/app/tasks', { user: makeUser('staff') });

    await user.selectOptions(await screen.findByLabelText('Status of File the reply'), 'done');

    expect(await screen.findByText('Task saved.')).toBeInTheDocument();
    expect(sent).toEqual({ status: 'done' });
  });

  it('adds a task from a case to one of the people allowed', async () => {
    lists([]);
    let sent: unknown;
    server.use(
      http.get(`*/api/v1/cases/${caseId}`, () => HttpResponse.json({ data: { case: record } })),
      http.get(`*/api/v1/cases/${caseId}/assignees`, () =>
        HttpResponse.json({ data: { people: [{ id: task.assigneeId, name: 'Clerk Example' }] } }),
      ),
      http.post(`*/api/v1/cases/${caseId}/tasks`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ data: { task } }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp(`/app/cases/${caseId}?tab=tasks`, { user: makeUser('staff') });

    await user.click(await screen.findByRole('button', { name: 'Add a task' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(await within(dialog).findByLabelText('Task'), 'File the reply');
    await user.click(within(dialog).getByRole('button', { name: 'Save task' }));
    expect(within(dialog).getByText('Fill in this field.')).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText('Assigned to'), task.assigneeId);
    await user.click(within(dialog).getByRole('button', { name: 'Save task' }));

    expect(await screen.findByText('Task added.')).toBeInTheDocument();
    expect(sent).toMatchObject({
      title: 'File the reply',
      assigneeId: task.assigneeId,
      priority: 'normal',
    });
  });
});
