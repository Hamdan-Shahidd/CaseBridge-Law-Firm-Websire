/** A message as sent out, the same for the firm and the client: it holds nothing internal. */
import type { Message } from '@casebridge/shared';
import type { MessageRecord } from './model.js';

export function toMessage(
  record: MessageRecord,
  names: Map<string, string>,
  viewerId: string,
): Message {
  const mine = record.senderId.toString() === viewerId;
  return {
    id: record._id.toString(),
    body: record.body,
    senderName: names.get(record.senderId.toString()) ?? '',
    from: record.senderRole === 'client' ? 'client' : 'firm',
    mine,
    unread: !mine && !record.readBy.some((id) => id.toString() === viewerId),
    attachments: record.attachments.map((file) => ({
      id: file._id.toString(),
      fileName: file.fileName,
      mimeType: file.mimeType,
      size: file.size,
    })),
    createdAt: record.createdAt.toISOString(),
  };
}
