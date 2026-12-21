/** The public chat routes and the staff review pages, with a stand-in AI service. */
import { askPersonSchema, CHAT_SESSION_MESSAGE_LIMIT } from '@casebridge/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { createFakeAi, CHAT_ANSWER, unavailable } from '../../../test/ai.js';
import { data, errorCode } from '../../../test/booking.js';
import { useTestDatabase } from '../../../test/db.js';
import {
  browser,
  createTestContext,
  createUser,
  findSetCookie,
  signInAs,
  type TestAgent,
} from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/model.js';
import { EnquiryModel } from '../../enquiries/model.js';
import { FaqModel } from '../../faqs/model.js';
import { LawyerProfileModel } from '../../lawyers/model.js';
import { PracticeAreaModel } from '../../practice-areas/model.js';
import { SettingsModel } from '../../settings/model.js';
import { ChatSessionModel } from '../model.js';

useTestDatabase();

const ai = createFakeAi();
const { app } = createTestContext({
  ai,
  env: { CHAT_RATE_LIMIT_MAX: '1000', CHAT_DAILY_LIMIT: '1000' },
});
const BASE = '/api/v1/public/chat/sessions';

beforeEach(() => {
  ai.chats.length = 0;
  ai.chatWith(() => CHAT_ANSWER);
});

async function open(target = app): Promise<{ agent: TestAgent; id: string }> {
  const agent = browser(target);
  // The start limit is per app, so tests that open many conversations insert them directly.
  const response = await agent.post(BASE).expect(201);
  return { agent, id: data<{ sessionId: string }>(response).sessionId };
}

const say = (agent: TestAgent, id: string, text: string) =>
  agent.post(`${BASE}/${id}/messages`).send({ text });

interface Sent {
  reply: {
    text: string;
    slots: { slotId: string; label: string; lawyerName: string }[];
    booking: unknown;
    guardrail: string | null;
  };
  remaining: number;
}

describe('a conversation', () => {
  // One app allows 10 new conversations an hour, so this block shares a few.
  it('starts with a private cookie and saves both sides', async () => {
    const agent = browser(app);
    const started = await agent.post(BASE).expect(201);
    const cookie = findSetCookie(started, 'cb_chat');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Path=/api/v1/public/chat');
    const { sessionId, enabled } = data<{ sessionId: string; enabled: boolean }>(started);
    expect(enabled).toBe(true);

    const sent = data<Sent>(await say(agent, sessionId, 'What are your hours?').expect(200));
    expect(sent.reply.text).toBe(CHAT_ANSWER.reply);
    expect(sent.remaining).toBe(CHAT_SESSION_MESSAGE_LIMIT / 2 - 1);

    const stored = await ChatSessionModel.findById(sessionId).lean();
    expect(stored?.messages.map((message) => [message.role, message.text])).toEqual([
      ['user', 'What are your hours?'],
      ['assistant', CHAT_ANSWER.reply],
    ]);
    expect(stored?.inputTokens).toBe(10);
  });

  it('gives the AI service the transcript, the active FAQs and the date', async () => {
    await FaqModel.create({ question: 'Fee?', answer: 'Rs 5,000.' });
    await FaqModel.create({ question: 'Old?', answer: 'Hidden.', isActive: false });
    const { agent, id } = await open();
    await say(agent, id, 'First').expect(200);
    await say(agent, id, 'Second').expect(200);

    const body = ai.chats[1] as {
      sessionId: string;
      messages: { role: string; text: string }[];
      faqs: unknown[];
      today: string;
    };
    expect(body.sessionId).toBe(id);
    expect(body.messages.map((message) => message.text)).toEqual([
      'First',
      CHAT_ANSWER.reply,
      'Second',
    ]);
    expect(body.faqs).toEqual([{ question: 'Fee?', answer: 'Rs 5,000.' }]);
    expect(body.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('gives the AI service the firm contact facts, with a blank address left empty', async () => {
    await SettingsModel.create({
      _id: 'firm',
      name: 'Demo Chambers',
      city: 'Lahore',
      email: 'office@demo.example.test',
      phone: '+92 42 111 000',
      address: '12 Mall Road, Lahore',
      officeHours: [{ day: 1, open: '09:00', close: '17:00' }],
    });
    const { agent, id } = await open();
    await say(agent, id, 'Where is your office?').expect(200);
    expect(ai.chats[0]?.firm).toMatchObject({
      name: 'Demo Chambers',
      city: 'Lahore',
      email: 'office@demo.example.test',
      phone: '+92 42 111 000',
      address: '12 Mall Road, Lahore',
    });

    await SettingsModel.updateOne({ _id: 'firm' }, { $set: { address: null } });
    await say(agent, id, 'Where is it again?').expect(200);
    expect(ai.chats[1]?.firm).toMatchObject({ address: '' });
  });

  it('gives the AI service published lawyers and what each practice area covers', async () => {
    const area = await PracticeAreaModel.create({
      name: { en: 'Family law' },
      slug: 'family-law',
      description: 'Divorce\nand custody.',
    });
    const profile = { city: 'Lahore', cityKey: 'lahore', practiceAreaIds: [area._id] };
    const shown = await createUser({ role: 'lawyer', name: 'Shown Lawyer' });
    const draft = await createUser({ role: 'lawyer', name: 'Draft Lawyer' });
    await LawyerProfileModel.create({
      ...profile,
      userId: shown._id,
      slug: 'shown',
      courts: ['Family Court Lahore'],
      languages: ['Urdu'],
      education: ['LL.B'],
      bio: 'Family matters.',
      isPublished: true,
    });
    await LawyerProfileModel.create({ ...profile, userId: draft._id, slug: 'draft' });
    const { agent, id } = await open();
    await say(agent, id, 'Who are your lawyers?').expect(200);

    expect(ai.chats[0]?.lawyers).toEqual([
      {
        slug: 'shown',
        name: 'Shown Lawyer',
        areas: ['Family law'],
        city: 'Lahore',
        courts: ['Family Court Lahore'],
        languages: ['Urdu'],
        education: ['LL.B'],
        about: 'Family matters.',
      },
    ]);
    expect(ai.chats[0]?.areaDetails).toEqual([
      { name: 'Family law', description: 'Divorce and custody.' },
    ]);
  });

  it('drops a time the AI service names that this server never offered', async () => {
    const { agent, id } = await open();
    await ChatSessionModel.updateOne(
      { _id: id },
      {
        offeredSlots: [
          {
            slotId: 'real0001',
            label: 'Tue 1 Dec, 9:00 am',
            lawyerName: 'Real Lawyer',
            lawyerSlug: 'real',
            start: new Date('2026-12-01T04:00:00Z'),
            modes: ['online'],
          },
        ],
      },
    );
    ai.chatWith(() => ({
      ...CHAT_ANSWER,
      slots: [
        { slotId: 'real0001', label: 'Sat 5 Dec, 4:00 pm', lawyerName: 'X', modes: ['online'] },
        { slotId: 'made0002', label: 'Sun 6 Dec, 1:00 pm', lawyerName: 'Y', modes: ['online'] },
      ],
      booking: { id: '000000000000000000000009', label: 'Sun 6 Dec', lawyerName: 'Y' },
    }));

    const { reply } = data<Sent>(await say(agent, id, 'Any times?').expect(200));
    // Only the real one, in the server's own words, and no booking it did not make.
    expect(reply.slots).toEqual([
      {
        slotId: 'real0001',
        label: 'Tue 1 Dec, 9:00 am',
        lawyerName: 'Real Lawyer',
        modes: ['online'],
      },
    ]);
    expect(reply.booking).toBeNull();
  });

  it('answers politely and flags the conversation when the AI service fails', async () => {
    const { agent, id } = await open();
    ai.chatWith(() => unavailable());
    const { reply } = data<Sent>(await say(agent, id, 'Hello').expect(200));
    expect(reply.guardrail).toBe('unavailable');
    expect(reply.text).toContain('ask a person');
    expect((await ChatSessionModel.findById(id).lean())?.flagged).toBe(true);
  });

  it('belongs to one browser: the id alone opens nothing', async () => {
    const { id } = await open();
    await say(browser(app), id, 'Hello').expect(404);
    expect(ai.chats).toHaveLength(0);
  });

  it('stops when full', async () => {
    const { agent, id } = await open();
    const message = { role: 'user', text: 'x', at: new Date() };
    await ChatSessionModel.updateOne(
      { _id: id },
      { messages: Array.from({ length: CHAT_SESSION_MESSAGE_LIMIT }, () => message) },
    );
    const response = await say(agent, id, 'One more').expect(409);
    expect(errorCode(response)).toBe('CHAT_SESSION_FULL');
  });

  it('refuses an empty or overlong message', async () => {
    const { agent, id } = await open();
    await say(agent, id, '   ').expect(400);
    await say(agent, id, 'a'.repeat(1001)).expect(400);
  });
});

describe('limits and switches', () => {
  it('stops calling the model once the day is used up', async () => {
    const small = createFakeAi();
    const context = createTestContext({ ai: small, env: { CHAT_DAILY_LIMIT: '1' } });
    const { agent, id } = await open(context.app);
    await say(agent, id, 'One').expect(200);
    const { reply } = data<Sent>(await say(agent, id, 'Two').expect(200));
    expect(reply.guardrail).toBe('busy');
    expect(small.chats).toHaveLength(1);
  });

  it('limits messages from one address', async () => {
    const context = createTestContext({ ai: createFakeAi(), env: { CHAT_RATE_LIMIT_MAX: '2' } });
    const { agent, id } = await open(context.app);
    await say(agent, id, 'One').expect(200);
    await say(agent, id, 'Two').expect(200);
    await say(agent, id, 'Three').expect(429);
  });

  it('says when no AI service is set up, and still lets a visitor ask a person', async () => {
    const off = createFakeAi({ enabled: false });
    const context = createTestContext({ ai: off });
    const agent = browser(context.app);
    const started = data<{ sessionId: string; enabled: boolean }>(await agent.post(BASE));
    expect(started.enabled).toBe(false);
    await say(agent, started.sessionId, 'Hello').expect(503);
    await agent
      .post(`${BASE}/${started.sessionId}/ask-person`)
      .send({ name: 'Sana Visitor', email: 'sana@example.test', phone: '' })
      .expect(201);
    expect(off.chats).toHaveLength(0);
  });
});

describe('ask a person', () => {
  it('makes one enquiry marked as coming from the chat', async () => {
    const context = createTestContext({ ai, env: { CHAT_RATE_LIMIT_MAX: '100' } });
    const { agent, id } = await open(context.app);
    const details = { name: 'ثنا', email: 'sana@example.test', phone: '', message: 'Call me.' };
    await agent.post(`${BASE}/${id}/ask-person`).send(details).expect(201);
    await agent.post(`${BASE}/${id}/ask-person`).send(details).expect(201);

    const enquiries = await EnquiryModel.find().lean();
    expect(enquiries).toHaveLength(1);
    expect(enquiries[0]).toMatchObject({ source: 'chatbot', name: 'ثنا', message: 'Call me.' });
  });

  it('accepts exactly what the widget sends when the optional boxes are empty', async () => {
    const context = createTestContext({ ai });
    const { agent, id } = await open(context.app);
    const typed = { name: 'Sana', email: 'sana@example.test', phone: '', message: '' };
    await agent.post(`${BASE}/${id}/ask-person`).send(askPersonSchema.parse(typed)).expect(201);
  });

  it('needs a name and email', async () => {
    const context = createTestContext({ ai });
    const { agent, id } = await open(context.app);
    await agent.post(`${BASE}/${id}/ask-person`).send({ name: '', email: 'no' }).expect(400);
  });
});

describe('staff review', () => {
  it('lists conversations, filters the flagged ones and records each view', async () => {
    const context = createTestContext({ ai, env: { CHAT_RATE_LIMIT_MAX: '100' } });
    const plain = await open(context.app);
    await say(plain.agent, plain.id, 'Office hours?').expect(200);
    const declined = await open(context.app);
    ai.chatWith(() => ({ ...CHAT_ANSWER, guardrail: 'legal_advice' }));
    await say(declined.agent, declined.id, 'Will I win?').expect(200);

    const { agent } = await signInAs(context.app, 'staff');
    const all = data<{ total: number }>(await agent.get('/api/v1/chats').expect(200));
    expect(all.total).toBe(2);
    const flagged = data<{ items: { id: string; preview: string; messageCount: number }[] }>(
      await agent.get('/api/v1/chats?flagged=true').expect(200),
    );
    expect(flagged.items).toEqual([
      expect.objectContaining({ id: declined.id, preview: 'Will I win?', messageCount: 2 }),
    ]);

    const response = await agent.get(`/api/v1/chats/${declined.id}`).expect(200);
    const { chat } = data<{ chat: { messages: { guardrail: string | null }[] } }>(response);
    expect(chat.messages[1]?.guardrail).toBe('legal_advice');
    expect(JSON.stringify(response.body)).not.toMatch(/visitorKey|holdToken/);
    expect(await AuditLogModel.countDocuments({ action: 'chat.view' })).toBe(1);
  });

  it('is not for Lawyers', async () => {
    const { agent } = await signInAs(app, 'lawyer');
    await agent.get('/api/v1/chats').expect(403);
  });
});
