/**
 * The website chat. Express keeps the conversation and the rules; the AI service only turns a
 * transcript into the next reply. Whatever it says is checked again here before a visitor sees it.
 */
import {
  CHAT_ERRORS,
  CHAT_HISTORY_MESSAGES,
  CHAT_SESSION_MESSAGE_LIMIT,
  type AskPerson,
  type ChatReply,
  type ChatSlot,
  type ChatSummary,
  type ChatTranscript,
  type ListChatsQuery,
  type Paginated,
  type SendChatMessageResponse,
} from '@casebridge/shared';
import mongoose, { type Types } from 'mongoose';
import type { Env } from '../../config/env.js';
import { karachiDate } from '../../lib/time.js';
import { AppError } from '../../middleware/errors.js';
import { AiUnavailableError, type AiClient } from '../ai/client.js';
import { audit } from '../audit/service.js';
import { hashToken, randomToken } from '../auth/tokens.js';
import { CounterModel } from '../cases/model.js';
import { EnquiryModel } from '../enquiries/model.js';
import { activeFaqs } from '../faqs/routes.js';
import { LawyerProfileModel } from '../lawyers/model.js';
import { PracticeAreaModel } from '../practice-areas/model.js';
import { readSettings } from '../settings/model.js';
import { UserModel } from '../users/model.js';
import type { Actor } from '../users/service.js';
import { ChatSessionModel, type ChatSession } from './model.js';

type Stored = ChatSession & { _id: Types.ObjectId; createdAt: Date };

export const BUSY_REPLY =
  'The chat has reached its limit for today. You can book a consultation, or ask a person to contact you.';
export const UNAVAILABLE_REPLY =
  "I can't answer that right now. You can book a consultation, or ask a person to contact you.";
const ASKED_MESSAGE = 'The visitor asked to speak to a person from the website chat.';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const notFound = () => new AppError(404, 'NOT_FOUND', 'Conversation not found.');

export const newVisitorKey = randomToken;

const slotView = (slot: ChatSlot): ChatSlot => ({
  slotId: slot.slotId,
  label: slot.label,
  lawyerName: slot.lawyerName,
  modes: [...slot.modes],
});

/** What the AI service is told about the firm. Facts only; the model may repeat these. */
/** Enough of a description to answer from, on one line, without swelling every request. */
function short(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, 500);
}

async function firmFacts() {
  const [settings, faqs, areas, profiles] = await Promise.all([
    readSettings(),
    activeFaqs(),
    PracticeAreaModel.find({ isActive: true }, { name: 1, slug: 1, description: 1 })
      .sort({ order: 1 })
      .limit(40)
      .lean(),
    LawyerProfileModel.find(
      { isPublished: true },
      {
        userId: 1,
        slug: 1,
        practiceAreaIds: 1,
        city: 1,
        courts: 1,
        languages: 1,
        education: 1,
        bio: 1,
      },
    )
      .limit(40)
      .lean(),
  ]);
  const users = await UserModel.find(
    {
      _id: mongoose.trusted({ $in: profiles.map((profile) => profile.userId) }),
      isActive: true,
      role: 'lawyer',
    },
    { name: 1 },
  ).lean();
  const areaName = new Map(areas.map((area) => [area._id.toString(), area.name?.en ?? '']));
  const lawyers = profiles.flatMap((profile) => {
    const user = users.find((candidate) => candidate._id.equals(profile.userId));
    if (!user) return [];
    const names = profile.practiceAreaIds.flatMap((id) => areaName.get(id.toString()) ?? []);
    return [
      {
        slug: profile.slug,
        name: user.name,
        areas: names,
        city: profile.city,
        courts: profile.courts.slice(0, 10),
        languages: profile.languages.slice(0, 10),
        education: profile.education.slice(0, 10),
        about: short(profile.bio),
      },
    ];
  });
  const officeHours = settings.officeHours
    .map((day) => `${DAYS[day.day - 1] ?? ''} ${day.open} to ${day.close}`)
    .join('; ');
  return {
    faqs: faqs.map(({ question, answer }) => ({ question, answer })),
    firm: {
      name: settings.name,
      officeHours,
      phone: settings.phone ?? '',
      city: settings.city,
      email: settings.email,
      address: settings.address ?? '',
    },
    practiceAreas: areas.flatMap((area) => area.name?.en ?? []),
    areaDetails: areas.flatMap((area) =>
      area.name?.en ? [{ name: area.name.en, description: short(area.description) }] : [],
    ),
    lawyers,
  };
}

/** The earlier messages as the AI service reads them: the latest few, starting with a visitor. */
interface Turn {
  role: 'user' | 'assistant';
  text: string;
  slots: readonly ChatSlot[];
}

function history(messages: readonly Turn[]) {
  const recent = messages.slice(-CHAT_HISTORY_MESSAGES);
  const first = recent.findIndex((message) => message.role === 'user');
  return recent.slice(Math.max(first, 0)).map((message) => ({
    role: message.role,
    text: message.text,
    slots: message.slots.map(slotView),
  }));
}

/** Counts one answered message toward today's firm-wide allowance. False once it is used up. */
async function withinDailyLimit(limit: number, now: Date): Promise<boolean> {
  const counter = await CounterModel.findOneAndUpdate(
    { _id: `chat-${karachiDate(now)}` },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' },
  ).lean();
  return counter.seq <= limit;
}

interface Row {
  _id: Types.ObjectId;
  createdAt: Date;
  lastMessageAt: Date;
  flagged: boolean;
  messageCount: number;
  first: string;
  bookingId?: Types.ObjectId | null;
  enquiryId?: Types.ObjectId | null;
}

function toSummary(row: Row): ChatSummary {
  return {
    id: row._id.toString(),
    startedAt: row.createdAt.toISOString(),
    lastMessageAt: row.lastMessageAt.toISOString(),
    messageCount: row.messageCount,
    flagged: row.flagged,
    booked: Boolean(row.bookingId),
    askedPerson: Boolean(row.enquiryId),
    preview: row.first.slice(0, 140),
  };
}

export function createChatService(deps: { env: Env; ai: AiClient }) {
  async function owned(id: string, visitorKey: string | undefined): Promise<Stored> {
    if (!visitorKey) throw notFound();
    const session = await ChatSessionModel.findOne({
      _id: id,
      visitorKeyHash: hashToken(visitorKey),
    }).lean();
    if (!session) throw notFound();
    return session;
  }

  /** Saves the assistant's turn, with what it cost and what its tools did. */
  async function saveReply(
    id: string,
    reply: ChatReply,
    more: {
      tokens?: { input: number; output: number };
      events?: { tool: string; ok: boolean; ms: number }[];
    } = {},
  ) {
    const at = new Date();
    await ChatSessionModel.updateOne(
      { _id: id },
      {
        $push: {
          messages: {
            role: 'assistant',
            text: reply.text,
            at,
            slots: reply.slots,
            guardrail: reply.guardrail,
          },
          events: { $each: (more.events ?? []).map((event) => ({ ...event, at })) },
        },
        $set: { lastMessageAt: at, ...(reply.guardrail && { flagged: true }) },
        $inc: { inputTokens: more.tokens?.input ?? 0, outputTokens: more.tokens?.output ?? 0 },
      },
    );
  }

  return {
    enabled: deps.ai.enabled,

    async start(visitorKey: string): Promise<string> {
      const session = await ChatSessionModel.create({
        visitorKeyHash: hashToken(visitorKey),
        lastMessageAt: new Date(),
      });
      return session._id.toString();
    },

    async send(
      id: string,
      visitorKey: string | undefined,
      text: string,
    ): Promise<SendChatMessageResponse> {
      if (!deps.ai.enabled) {
        throw new AppError(503, CHAT_ERRORS.unavailable, 'The chat is not available right now.');
      }
      const session = await owned(id, visitorKey);
      if (session.messages.length >= CHAT_SESSION_MESSAGE_LIMIT) {
        throw new AppError(409, CHAT_ERRORS.sessionFull, 'This conversation is full.');
      }
      // Questions left once this exchange is saved.
      const remaining = Math.max(
        0,
        Math.floor((CHAT_SESSION_MESSAGE_LIMIT - session.messages.length - 2) / 2),
      );

      const now = new Date();
      const visitor = { role: 'user' as const, text, at: now, slots: [], guardrail: null };
      await ChatSessionModel.updateOne(
        { _id: id },
        { $push: { messages: visitor }, $set: { lastMessageAt: now } },
      );

      const fixed = async (message: string, guardrail: 'busy' | 'unavailable') => {
        const reply: ChatReply = { text: message, slots: [], booking: null, guardrail };
        await saveReply(id, reply);
        return { reply, remaining };
      };
      if (!(await withinDailyLimit(deps.env.CHAT_DAILY_LIMIT, now))) {
        return fixed(BUSY_REPLY, 'busy');
      }

      let answer;
      try {
        answer = await deps.ai.chat({
          sessionId: id,
          messages: history([...session.messages, visitor]),
          today: karachiDate(now),
          ...(await firmFacts()),
        });
      } catch (error) {
        if (error instanceof AiUnavailableError) return fixed(UNAVAILABLE_REPLY, 'unavailable');
        throw error;
      }

      // Only times this server itself offered in this conversation may reach the visitor, shown
      // in this server's wording. Anything else the AI service sends is dropped.
      const fresh = await ChatSessionModel.findById(id, { offeredSlots: 1, bookingId: 1 }).lean();
      const offered = new Map((fresh?.offeredSlots ?? []).map((slot) => [slot.slotId, slot]));
      const slots = answer.slots.flatMap((slot) => {
        const real = offered.get(slot.slotId);
        return real ? [slotView({ ...real, modes: [...real.modes] })] : [];
      });
      // A booking counts only if this conversation really made it.
      const booking =
        answer.booking && fresh?.bookingId?.toString() === answer.booking.id
          ? answer.booking
          : null;

      const reply: ChatReply = {
        text: answer.reply,
        slots,
        booking,
        guardrail: answer.guardrail ?? null,
      };
      await saveReply(id, reply, {
        tokens: { input: answer.usage.inputTokens, output: answer.usage.outputTokens },
        events: answer.events,
      });
      return { reply, remaining };
    },

    /** Passes the visitor's request to the team as an enquiry. Asking twice makes one. */
    async askPerson(
      id: string,
      visitorKey: string | undefined,
      input: AskPerson,
      actor: Actor,
    ): Promise<void> {
      const session = await owned(id, visitorKey);
      if (session.enquiryId) return;
      const enquiry = await EnquiryModel.create({
        type: 'other',
        name: input.name,
        email: input.email,
        phone: input.phone,
        message: input.message ?? ASKED_MESSAGE,
        source: 'chatbot',
      });
      await ChatSessionModel.updateOne({ _id: id }, { $set: { enquiryId: enquiry._id } });
      await audit({
        action: 'enquiry.create',
        entity: 'enquiry',
        entityId: enquiry._id,
        ip: actor.ip,
        meta: { source: 'chatbot' },
      });
    },

    async list(query: ListChatsQuery): Promise<Paginated<ChatSummary>> {
      const match = query.flagged ? { flagged: true } : {};
      const [rows, total] = await Promise.all([
        ChatSessionModel.aggregate<Row>([
          { $match: match },
          { $sort: { lastMessageAt: -1, _id: -1 } },
          { $skip: (query.page - 1) * query.limit },
          { $limit: query.limit },
          {
            $project: {
              createdAt: 1,
              lastMessageAt: 1,
              flagged: 1,
              bookingId: 1,
              enquiryId: 1,
              messageCount: { $size: '$messages' },
              first: { $ifNull: [{ $arrayElemAt: ['$messages.text', 0] }, ''] },
            },
          },
        ]),
        ChatSessionModel.countDocuments(match),
      ]);
      return { items: rows.map(toSummary), page: query.page, limit: query.limit, total };
    },

    async get(id: string, actor: Actor): Promise<ChatTranscript> {
      const session = await ChatSessionModel.findById(id).lean();
      if (!session) throw notFound();
      await audit({
        action: 'chat.view',
        entity: 'chatSession',
        entityId: session._id,
        userId: actor.id,
        ip: actor.ip,
      });
      return {
        ...toSummary({
          ...session,
          createdAt: (session as Stored).createdAt,
          messageCount: session.messages.length,
          first: session.messages[0]?.text ?? '',
        }),
        messages: session.messages.map((message) => ({
          role: message.role,
          text: message.text,
          at: message.at.toISOString(),
          slots: message.slots.map((slot) => slotView({ ...slot, modes: [...slot.modes] })),
          guardrail: message.guardrail ?? null,
        })),
        events: session.events.map((event) => ({
          tool: event.tool,
          ok: event.ok,
          ms: event.ms,
          at: event.at.toISOString(),
        })),
        enquiryId: session.enquiryId?.toString() ?? null,
        bookingId: session.bookingId?.toString() ?? null,
        tokens: { input: session.inputTokens, output: session.outputTokens },
      };
    },
  };
}

export type ChatService = ReturnType<typeof createChatService>;
