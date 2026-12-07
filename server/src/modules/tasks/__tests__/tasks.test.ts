import { paginatedSchema, taskSchema } from '@casebridge/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { data, errorCode } from '../../../test/booking.js';
import { seedCase } from '../../../test/cases.js';
import { useTestDatabase } from '../../../test/db.js';
import { createTestContext, createUser, signIn, type TestAgent } from '../../../test/helpers.js';
import { NOW } from '../../../test/hearings.js';
import { addTask, taskOf } from '../../../test/m8.js';
import { AuditLogModel } from '../../audit/model.js';
import { CaseModel } from '../../cases/model.js';
import { NotificationModel } from '../../notify/model.js';

useTestDatabase();

const { app, mailer, notifier } = createTestContext({
  env: { LOGIN_RATE_LIMIT_MAX: '1000', RATE_LIMIT_MAX: '5000' },
});

// NOW is Saturday 28 November 2026: its week runs from Monday 23 to Sunday 29.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  mailer.sent.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
});

const sent = async () => {
  await notifier.idle();
  return mailer.sent;
};

async function list(agent: TestAgent, query = '') {
  const response = await agent.get(`/api/v1/tasks${query}`).expect(200);
  return paginatedSchema(taskSchema).parse(data(response));
}

async function setUp() {
  const first = await seedCase({ title: 'First matter' });
  const second = await seedCase({ title: 'Second matter' });
  const clerkUser = await createUser({ role: 'staff', name: 'Clerk Example' });
  const clerk = await signIn(app, clerkUser);
  return { first, second, clerkUser, clerk };
}

describe('giving a task', () => {
  it('saves it, emails the assignee once and puts it in their bell', async () => {
    const { first, clerk } = await setUp();

    const task = await addTask(clerk, first.id, {
      assigneeId: first.lawyer.id,
      dueDate: '2026-11-30',
      priority: 'high',
    });
    const emails = await sent();

    expect(task).toMatchObject({
      caseNumber: first.record.caseNumber,
      assigneeName: first.lawyer.name,
      status: 'todo',
      overdue: false,
    });
    expect(emails.map((mail) => mail.to)).toEqual([first.lawyer.email]);
    expect(emails[0]?.text).toContain('Task: File the reply');
    expect(emails[0]?.text).toContain('Monday 30 November 2026');
    expect(emails[0]?.text).toContain('Clerk Example');
    expect(await NotificationModel.findOne().lean()).toMatchObject({
      inApp: true,
      link: '/app/tasks',
    });
    expect(await AuditLogModel.countDocuments({ action: 'task.create' })).toBe(1);
  });

  it('refuses a Lawyer who is not on the case, a client and a deactivated account', async () => {
    const { first, second, clerk } = await setUp();
    const gone = await createUser({ role: 'staff', isActive: false });

    for (const user of [second.lawyer, first.clientUser, gone]) {
      const response = await clerk
        .post(`/api/v1/cases/${first.id}/tasks`)
        .send({ title: 'Task', assigneeId: user.id, dueDate: '2026-11-30' })
        .expect(400);
      expect(errorCode(response)).toBe('TASK_ASSIGNEE_NO_ACCESS');
    }
    expect(await sent()).toEqual([]);
  });

  it('offers the firm’s staff and the case’s own lawyers', async () => {
    const { first, second, clerk } = await setUp();

    const response = await clerk.get(`/api/v1/cases/${first.id}/assignees`).expect(200);

    const ids = data<{ people: { id: string }[] }>(response).people.map((p) => p.id);
    expect(ids).toContain(first.lawyer.id);
    expect(ids).not.toContain(second.lawyer.id);
    expect(ids).not.toContain(first.clientUser.id);
  });

  it('emails again only when it moves to someone else', async () => {
    const { first, clerk, clerkUser } = await setUp();
    const task = await addTask(clerk, first.id, {
      assigneeId: first.lawyer.id,
      dueDate: '2026-11-30',
    });
    await sent();
    mailer.sent.length = 0;
    const change = (body: object) => clerk.patch(`/api/v1/tasks/${task.id}`).send(body).expect(200);

    await change({ priority: 'low', dueDate: '2026-12-02' });
    expect(await sent()).toEqual([]);
    await change({ assigneeId: clerkUser.id });

    expect((await sent()).map((mail) => mail.to)).toEqual([clerkUser.email]);
  });

  it('notes when it was finished, and forgets that if reopened', async () => {
    const { first, clerk } = await setUp();
    const task = await addTask(clerk, first.id, {
      assigneeId: first.lawyer.id,
      dueDate: '2026-11-20',
    });
    expect(task.overdue).toBe(true);
    const change = async (status: string) =>
      taskOf(await clerk.patch(`/api/v1/tasks/${task.id}`).send({ status }).expect(200));

    expect(await change('done')).toMatchObject({ overdue: false, completedAt: NOW.toISOString() });
    expect(await change('todo')).toMatchObject({ overdue: true, completedAt: null });
  });
});

describe('the week’s tasks', () => {
  async function week() {
    const f = await setUp();
    const add = (caseId: string, title: string, dueDate: string, assigneeId: string) =>
      addTask(f.clerk, caseId, { title, dueDate, assigneeId });
    const clerkId = f.clerkUser.id;
    await add(f.first.id, 'Overdue', '2026-11-10', clerkId);
    await add(f.second.id, 'Monday', '2026-11-23', f.second.lawyer.id);
    await add(f.first.id, 'Sunday', '2026-11-29', clerkId);
    await add(f.first.id, 'Next week', '2026-11-30', clerkId);
    const done = await add(f.second.id, 'Done this week', '2026-11-27', clerkId);
    await f.clerk.patch(`/api/v1/tasks/${done.id}`).send({ status: 'done' }).expect(200);
    return f;
  }

  const titles = (page: { items: { title: string }[] }) => page.items.map((task) => task.title);

  it('shows a clerk everything due by Sunday across all cases, oldest first', async () => {
    const f = await week();

    const page = await list(f.clerk, '?due=week');

    expect(titles(page)).toEqual(['Overdue', 'Monday', 'Sunday']);
    expect(page.items.map((task) => task.overdue)).toEqual([true, true, false]);
    expect(new Set(page.items.map((task) => task.caseId)).size).toBe(2);
  });

  it('can add what was finished, or narrow to the overdue and to their own', async () => {
    const f = await week();

    expect(titles(await list(f.clerk, '?due=week&status=all'))).toEqual([
      'Overdue',
      'Monday',
      'Done this week',
      'Sunday',
    ]);
    expect(titles(await list(f.clerk, '?due=overdue'))).toEqual(['Overdue', 'Monday']);
    expect(titles(await list(f.clerk, '?mine=true&due=week'))).toEqual(['Overdue', 'Sunday']);
    expect(titles(await list(f.clerk, '?mine=true'))).toEqual(['Overdue', 'Sunday', 'Next week']);
  });

  it('shows a Lawyer only the tasks of their own cases', async () => {
    const f = await week();
    const lawyer = await signIn(app, f.second.lawyer);

    expect(titles(await list(lawyer, '?due=week'))).toEqual(['Monday']);
    await lawyer.get(`/api/v1/tasks?caseId=${f.first.id}`).expect(403);
  });

  it('leaves out deactivated cases and records a case’s list being read', async () => {
    const f = await week();
    await list(f.clerk, `?caseId=${f.first.id}`);
    expect(await AuditLogModel.countDocuments({ action: 'case.tasks.view' })).toBe(1);

    await CaseModel.updateOne({ _id: f.first.id }, { isActive: false });

    expect(titles(await list(f.clerk, '?due=week'))).toEqual(['Monday']);
  });
});
