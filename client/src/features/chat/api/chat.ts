/** The website assistant (G2): the visitor's conversation, and the team's review of them. */
import {
  chatSummarySchema,
  chatTranscriptSchema,
  paginatedSchema,
  sendChatMessageResponseSchema,
  startChatResponseSchema,
  type AskPerson,
} from '@casebridge/shared';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { apiGet, apiPost } from '@/lib/api';

const visitor = '/api/v1/public/chat/sessions';

/** The conversation's id, made the first time the panel opens and kept while the page lives. */
export function useChatSession() {
  return useQuery({
    queryKey: ['chat', 'session'],
    queryFn: () => apiPost(visitor, {}, startChatResponseSchema),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function useSendChatMessage(sessionId: string) {
  return useMutation({
    mutationFn: (text: string) =>
      apiPost(`${visitor}/${sessionId}/messages`, { text }, sendChatMessageResponseSchema),
  });
}

export function useAskPerson(sessionId: string) {
  return useMutation({
    mutationFn: (input: AskPerson) =>
      apiPost(`${visitor}/${sessionId}/ask-person`, input, z.object({ sent: z.boolean() })),
  });
}

// ---- The team's review --------------------------------------------------------------------------

const staff = '/api/v1/chats';

export const CHATS_PER_PAGE = 20;

export function useChats(filters: { page: number; flagged: boolean }) {
  const query = new URLSearchParams({
    page: String(filters.page),
    limit: String(CHATS_PER_PAGE),
    ...(filters.flagged && { flagged: 'true' }),
  });
  return useQuery({
    queryKey: ['chats', 'list', filters],
    queryFn: () => apiGet(`${staff}?${query}`, paginatedSchema(chatSummarySchema)),
    placeholderData: keepPreviousData,
  });
}

/** One transcript. Opening it is recorded in the audit log, so it is not refetched needlessly. */
export function useChat(id: string) {
  return useQuery({
    queryKey: ['chats', 'one', id],
    queryFn: async () =>
      (await apiGet(`${staff}/${id}`, z.object({ chat: chatTranscriptSchema }))).chat,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
}
