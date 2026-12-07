/** A stand-in for the AI service: records what Express sends and answers as a test directs. */
import type { AiChatResponse, AiDraftResponse } from '@casebridge/shared';
import { AiUnavailableError, type AiClient } from '../modules/ai/client.js';

export const INTERNAL_TOKEN = 'internal-token-for-tests-0123456789abcdef';

const usage = { provider: 'fake', model: null, inputTokens: 10, outputTokens: 5 };

export const CHAT_ANSWER: AiChatResponse = {
  reply: 'Hello from the assistant.',
  slots: [],
  booking: null,
  guardrail: null,
  events: [],
  usage,
};

export const DRAFT_ANSWER: AiDraftResponse = {
  sections: [
    { heading: 'Legal notice', paragraphs: ['Date: 2026-12-02', 'To: Bilal Malik'] },
    { heading: 'Facts', paragraphs: ['1. The deposit has not been returned.'] },
    { heading: 'Time to comply', paragraphs: ['Within [to be confirmed] days.'] },
  ],
  needsReview: true,
  aiText: 'written',
  placeholders: 1,
  usage,
};

export interface FakeAi extends AiClient {
  chats: Record<string, unknown>[];
  drafts: Record<string, unknown>[];
  /** What the next chat calls return: a response, or an Error to throw. */
  chatWith(next: (body: Record<string, unknown>) => AiChatResponse | Error): void;
  draftWith(next: (body: Record<string, unknown>) => AiDraftResponse | Error): void;
}

export function createFakeAi(options: { enabled?: boolean } = {}): FakeAi {
  let onChat: Parameters<FakeAi['chatWith']>[0] = () => CHAT_ANSWER;
  let onDraft: Parameters<FakeAi['draftWith']>[0] = () => DRAFT_ANSWER;
  const chats: Record<string, unknown>[] = [];
  const drafts: Record<string, unknown>[] = [];

  return {
    enabled: options.enabled ?? true,
    chats,
    drafts,
    chatWith: (next) => {
      onChat = next;
    },
    draftWith: (next) => {
      onDraft = next;
    },
    chat: (body) => {
      chats.push(body as Record<string, unknown>);
      const result = onChat(body as Record<string, unknown>);
      return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
    },
    draft: (body) => {
      drafts.push(body as Record<string, unknown>);
      const result = onDraft(body as Record<string, unknown>);
      return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
    },
  };
}

export const unavailable = () => new AiUnavailableError('down');
