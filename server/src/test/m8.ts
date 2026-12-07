/** Shortcuts for the tasks and notification tests. */
import { taskResponseSchema, type Task } from '@casebridge/shared';
import { data } from './booking.js';
import type { TestAgent } from './helpers.js';

export const taskOf = (response: { body: unknown }): Task =>
  taskResponseSchema.parse(data(response)).task;

export async function addTask(
  agent: TestAgent,
  caseId: string,
  input: { assigneeId: string; dueDate: string; title?: string; priority?: string },
): Promise<Task> {
  const response = await agent
    .post(`/api/v1/cases/${caseId}/tasks`)
    .send({ title: 'File the reply', ...input })
    .expect(201);
  return taskOf(response);
}
