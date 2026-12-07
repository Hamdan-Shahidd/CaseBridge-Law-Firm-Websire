import type { ChatReply } from '@casebridge/shared';
import { useState } from 'react';
import { useSendChatMessage } from '../api/chat';

export interface Entry {
  role: 'user' | 'assistant';
  text: string;
  reply?: ChatReply;
}

/**
 * What has been said. It is held above the panel's content, which is removed when the panel
 * closes, so closing and reopening keeps the conversation.
 */
export function useConversation(sessionId: string) {
  const send = useSendChatMessage(sessionId);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [text, setText] = useState('');
  const [view, setView] = useState<'chat' | 'ask' | 'asked'>('chat');

  function say(message: string) {
    const clean = message.trim();
    if (!clean || send.isPending) return;
    setEntries((previous) => [...previous, { role: 'user', text: clean }]);
    setText('');
    send.mutate(clean, {
      onSuccess: ({ reply }) =>
        setEntries((previous) => [...previous, { role: 'assistant', text: reply.text, reply }]),
      // What the visitor typed comes back, so they can send it again.
      onError: () => {
        setEntries((previous) => previous.slice(0, -1));
        setText(clean);
      },
    });
  }

  return { send, entries, text, setText, view, setView, say };
}

export type Conversation = ReturnType<typeof useConversation>;
