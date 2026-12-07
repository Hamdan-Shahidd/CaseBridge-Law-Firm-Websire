import { describe, expect, it } from 'vitest';
import { data } from '../../../test/booking.js';
import { useTestDatabase } from '../../../test/db.js';
import { createTestContext, signInAs } from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/model.js';
import { activeFaqs } from '../routes.js';

useTestDatabase();

const { app } = createTestContext();
const BASE = '/api/v1/admin/faqs';
const FAQ = { question: 'How much is a consultation?', answer: 'Rs 5,000 for 30 minutes.' };

describe('FAQ list', () => {
  it('lets an Admin add, list in order and edit questions, with an audit entry', async () => {
    const { agent } = await signInAs(app, 'admin');
    await agent
      .post(BASE)
      .send({ ...FAQ, order: 2 })
      .expect(201);
    const first = data<{ faq: { id: string } }>(
      await agent.post(BASE).send({ question: 'Where are you?', answer: 'In Lahore.', order: 1 }),
    ).faq;

    const list = data<{ items: { question: string }[] }>(await agent.get(BASE).expect(200));
    expect(list.items.map((item) => item.question)).toEqual(['Where are you?', FAQ.question]);

    const changed = await agent.patch(`${BASE}/${first.id}`).send({ answer: 'On the Mall.' });
    // Changing one field leaves the others alone.
    expect(data(changed)).toMatchObject({ faq: { order: 1, answer: 'On the Mall.' } });
    expect(await AuditLogModel.countDocuments({ entity: 'faq' })).toBe(3);
  });

  it('gives the chatbot only the questions that are still active', async () => {
    const { agent } = await signInAs(app, 'admin');
    const { faq } = data<{ faq: { id: string } }>(await agent.post(BASE).send(FAQ));
    expect(await activeFaqs()).toHaveLength(1);
    await agent.patch(`${BASE}/${faq.id}`).send({ isActive: false }).expect(200);
    expect(await activeFaqs()).toHaveLength(0);
  });

  it('refuses an empty question and an empty change', async () => {
    const { agent } = await signInAs(app, 'admin');
    await agent.post(BASE).send({ question: ' ', answer: 'x' }).expect(400);
    const { faq } = data<{ faq: { id: string } }>(await agent.post(BASE).send(FAQ));
    await agent.patch(`${BASE}/${faq.id}`).send({}).expect(400);
    await agent.patch(`${BASE}/000000000000000000000001`).send({ order: 1 }).expect(404);
  });

  it('is for Admins only', async () => {
    const { agent } = await signInAs(app, 'staff');
    await agent.post(BASE).send(FAQ).expect(403);
  });
});
