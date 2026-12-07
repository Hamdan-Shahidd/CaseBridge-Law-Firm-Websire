/** The emails about a checklist, both to the one client who was asked. */
import type { Language } from '@casebridge/shared';
import type { ClientSession, Types } from 'mongoose';
import type { Env } from '../../config/env.js';
import { formatCalendarDay } from '../../lib/time.js';
import type { StoredCase } from '../cases/access.js';
import type { Notifier } from '../notify/notifier.js';
import { activeClientUsers } from '../notify/recipients.js';
import { emailWords } from '../notify/words.js';
import type { DocumentRequestRecord } from './model.js';

export function createChecklistNotices(deps: { env: Env; notifier: Notifier }) {
  const { env, notifier } = deps;

  /** Queues one email to the client, if they can sign in. Flush the ids after the commit. */
  async function toClient(
    templateKey: 'documents-requested' | 'document-rejected',
    owner: StoredCase,
    clientId: Types.ObjectId,
    data: (language: Language) => Record<string, string>,
    session: ClientSession,
  ): Promise<Types.ObjectId[]> {
    const ids: Types.ObjectId[] = [];
    for (const user of await activeClientUsers([clientId], session)) {
      const input = {
        to: user.email,
        userId: user._id,
        templateKey,
        language: user.language,
        link: `/portal/cases/${owner._id.toString()}/documents`,
        data: {
          ...data(user.language),
          name: user.name,
          caseNumber: owner.caseNumber,
          caseTitle: owner.title,
          link: `${env.APP_URL}/portal/cases/${owner._id.toString()}/documents`,
        },
      };
      ids.push(await notifier.queue(input, session));
    }
    return ids;
  }

  return {
    requested(owner: StoredCase, request: DocumentRequestRecord, session: ClientSession) {
      const items = request.items.map((item) => `- ${item.label}`).join('\n');
      const data = (language: Language) => ({
        items,
        dueLine: request.dueDate
          ? emailWords(language).sendBy(formatCalendarDay(request.dueDate, language))
          : '',
      });
      return toClient('documents-requested', owner, request.clientId, data, session);
    },

    rejected(
      owner: StoredCase,
      clientId: Types.ObjectId,
      item: { label: string; reason: string },
      session: ClientSession,
    ) {
      const data = () => ({ item: item.label, reason: item.reason });
      return toClient('document-rejected', owner, clientId, data, session);
    },
  };
}
