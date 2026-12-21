/** The firm's WhatsApp: connection, conversations and messages. All through the API; WAHA is never called from here. */
import {
  paginatedSchema,
  whatsappConversationSchema,
  whatsappMessageResultSchema,
  whatsappMessageSchema,
  whatsappQrSchema,
  whatsappStatusSchema,
  type WhatsappStatusView,
} from '@casebridge/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiBlob, apiGet, apiPost, apiUpload } from '@/lib/api';

const base = '/api/v1/whatsapp';
const key = ['whatsapp'] as const;

/** How often each part refreshes while the page is open. Nothing is polled in a hidden tab. */
const CONNECTING_MS = 3_000;
const STEADY_MS = 20_000;
const CHAT_MS = 5_000;
const LIST_MS = 10_000;
export const MESSAGES_SHOWN = 100;

export function useWhatsappStatus() {
  return useQuery({
    queryKey: [...key, 'status'],
    queryFn: () => apiGet(`${base}/status`, whatsappStatusSchema),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      if (status === 'NOT_CONFIGURED') return false;
      return status === 'STARTING' || status === 'SCAN_QR_CODE' ? CONNECTING_MS : STEADY_MS;
    },
  });
}

/** The QR code changes about every 20 seconds, so it is fetched again while it is on show. */
export function useWhatsappQr(enabled: boolean) {
  return useQuery({
    queryKey: [...key, 'qr'],
    queryFn: () => apiGet(`${base}/qr`, whatsappQrSchema),
    enabled,
    refetchInterval: 8_000,
    retry: false,
    gcTime: 0,
  });
}

function useSession(action: 'connect' | 'restart' | 'disconnect') {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiPost(`${base}/${action}`, {}, whatsappStatusSchema),
    onSuccess: (status: WhatsappStatusView) => {
      queryClient.setQueryData([...key, 'status'], status);
      return queryClient.invalidateQueries({ queryKey: [...key, 'qr'] });
    },
  });
}

export const useConnectWhatsapp = () => useSession('connect');
export const useRestartWhatsapp = () => useSession('restart');
export const useDisconnectWhatsapp = () => useSession('disconnect');

export function useConversations(q: string) {
  const query = new URLSearchParams({ limit: '50', ...(q && { q }) });
  return useQuery({
    queryKey: [...key, 'conversations', q],
    queryFn: () =>
      apiGet(`${base}/conversations?${query}`, paginatedSchema(whatsappConversationSchema)),
    placeholderData: keepPreviousData,
    refetchInterval: LIST_MS,
  });
}

/** The newest messages of a conversation. Opening it marks it read. */
export function useWhatsappMessages(conversationId: string | null) {
  return useQuery({
    queryKey: [...key, 'messages', conversationId],
    queryFn: () =>
      apiGet(
        `${base}/conversations/${conversationId}/messages?limit=${MESSAGES_SHOWN}`,
        paginatedSchema(whatsappMessageSchema),
      ),
    enabled: conversationId !== null,
    refetchInterval: CHAT_MS,
  });
}

export interface OutgoingMessage {
  conversationId?: string;
  phone?: string;
  text: string;
  file?: File | null;
}

export function useSendWhatsapp() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (message: OutgoingMessage) => {
      const form = new FormData();
      if (message.conversationId) form.append('conversationId', message.conversationId);
      if (message.phone) form.append('phone', message.phone);
      form.append('text', message.text);
      // The file goes last, so the server has read the text fields before the upload starts.
      if (message.file) form.append('file', message.file);
      return apiUpload(`${base}/messages`, form, whatsappMessageResultSchema);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [...key] }),
  });
}

export const fetchWhatsappFile = (messageId: string) =>
  apiBlob(`${base}/messages/${messageId}/media`);
