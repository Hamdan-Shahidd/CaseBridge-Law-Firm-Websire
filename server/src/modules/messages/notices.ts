/** The email that says a message is waiting. It never carries the message itself. */
import type { ClientSession, Types } from 'mongoose';
import type { Env } from '../../config/env.js';
import type { CaseActor, StoredCase } from '../cases/access.js';
import type { Notifier } from '../notify/notifier.js';
import { activeClientUsers, activeUsers } from '../notify/recipients.js';
import { UserModel } from '../users/model.js';

export function createMessageNotices(deps: { env: Env; notifier: Notifier }) {
  const { env, notifier } = deps;

  return {
    /**
     * A client's message goes to the assigned lawyers; the firm's goes to the case's clients.
     * Returns the queued ids, to flush after the commit.
     */
    async queue(owner: StoredCase, sender: CaseActor, session: ClientSession) {
      const fromClient = sender.role === 'client';
      const recipients = fromClient
        ? await activeUsers(owner.lawyerIds, session)
        : await activeClientUsers(owner.clientIds, session);
      const author = await UserModel.findById(sender.id, { name: 1 }).session(session).lean();
      const caseId = owner._id.toString();
      const page = fromClient
        ? `/app/cases/${caseId}?tab=messages`
        : `/portal/cases/${caseId}/messages`;

      const ids: Types.ObjectId[] = [];
      for (const user of recipients) {
        if (user._id.toString() === sender.id) continue;
        const input = {
          to: user.email,
          userId: user._id,
          templateKey: 'new-message' as const,
          language: user.language,
          link: page,
          data: {
            name: user.name,
            senderName: author?.name ?? '',
            caseNumber: owner.caseNumber,
            caseTitle: owner.title,
            link: `${env.APP_URL}${page}`,
          },
        };
        ids.push(await notifier.queue(input, session));
      }
      return ids;
    },
  };
}
