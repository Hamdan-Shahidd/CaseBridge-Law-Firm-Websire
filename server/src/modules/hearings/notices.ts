/** The emails about a hearing: to the case's clients, and the reminder to its lawyers too. */
import type { Language } from '@casebridge/shared';
import type { ClientSession, Types } from 'mongoose';
import type { Logger } from 'pino';
import type { Env } from '../../config/env.js';
import { hearingCalendar } from '../../lib/calendar.js';
import { formatCourtDate, HOUR_MS } from '../../lib/time.js';
import type { Case } from '../cases/model.js';
import type { Notifier, NotifyInput } from '../notify/notifier.js';
import { activeClientUsers, activeUsers } from '../notify/recipients.js';
import { emailWords } from '../notify/words.js';
import type { StoredHearing } from './model.js';

export type NoticeCase = Case & { _id: Types.ObjectId };

type Change = 'scheduled' | 'changed' | 'cancelled';

const clientsOf = (record: NoticeCase, session: ClientSession) =>
  activeClientUsers(record.clientIds, session);

const lawyersOf = (record: NoticeCase, session: ClientSession) =>
  activeUsers(record.lawyerIds, session);

function calendar(record: NoticeCase, hearing: StoredHearing, language: Language) {
  const words = emailWords(language);
  return hearingCalendar({
    id: hearing._id.toString(),
    sequence: hearing.sequence,
    cancelled: hearing.status === 'cancelled',
    title: words.hearingTitle(record.caseNumber),
    location: hearing.court ?? words.courtToBeConfirmed,
    // Courts give no end time; an hour keeps the entry visible.
    when: hearing.time
      ? { start: hearing.startsAt, end: new Date(hearing.startsAt.getTime() + HOUR_MS) }
      : { day: hearing.date },
  });
}

const facts = (record: NoticeCase, hearing: StoredHearing, language: Language) => ({
  caseNumber: record.caseNumber,
  caseTitle: record.title,
  when: formatCourtDate(hearing.date, hearing.time ?? null, language),
  court: hearing.court ?? emailWords(language).toBeConfirmed,
  purpose: hearing.purpose,
});

export function createHearingNotices(deps: { env: Env; notifier: Notifier; logger: Logger }) {
  const { env, notifier, logger } = deps;

  async function queueAll(inputs: NotifyInput[], session: ClientSession) {
    const ids: Types.ObjectId[] = [];
    // One after another: a session cannot run operations side by side.
    for (const input of inputs) ids.push(await notifier.queue(input, session));
    return ids;
  }

  async function toClients(
    templateKey: NotifyInput['templateKey'],
    record: NoticeCase,
    hearing: StoredHearing,
    session: ClientSession,
    options: { data?: (language: Language) => Record<string, string>; attach: boolean },
  ): Promise<NotifyInput[]> {
    const clients = await clientsOf(record, session);
    if (clients.length === 0) {
      logger.warn({ caseId: record._id.toString() }, 'No active client to email about a hearing');
    }
    return clients.map((client) => ({
      to: client.email,
      userId: client._id,
      templateKey,
      language: client.language,
      link: `/portal/cases/${record._id.toString()}`,
      data: {
        ...facts(record, hearing, client.language),
        ...options.data?.(client.language),
        name: client.name,
      },
      attachments: options.attach ? [calendar(record, hearing, client.language)] : [],
    }));
  }

  return {
    /** Queues the clients' email about a change of date. Flush the ids after the commit. */
    async queueChange(
      change: Change,
      record: NoticeCase,
      hearing: StoredHearing,
      session: ClientSession,
      previous?: { date: string; time: string | null },
    ) {
      const data = (language: Language): Record<string, string> =>
        previous ? { previousWhen: formatCourtDate(previous.date, previous.time, language) } : {};
      const inputs = await toClients(`hearing-${change}`, record, hearing, session, {
        data,
        attach: true,
      });
      return queueAll(inputs, session);
    },

    /** Queues the day-before reminder to the clients and the assigned lawyers. */
    async queueReminder(record: NoticeCase, hearing: StoredHearing, session: ClientSession) {
      const inputs = await toClients('hearing-reminder', record, hearing, session, {
        attach: false,
      });
      const clients = await clientsOf(record, session);
      const lawyers = await lawyersOf(record, session);
      for (const lawyer of lawyers) {
        inputs.push({
          to: lawyer.email,
          userId: lawyer._id,
          templateKey: 'lawyer-hearing-reminder',
          link: `/app/cases/${record._id.toString()}?tab=hearings`,
          language: lawyer.language,
          data: {
            ...facts(record, hearing, lawyer.language),
            name: lawyer.name,
            clientNames:
              clients
                .map((client) => client.name)
                .join(emailWords(lawyer.language).listSeparator) ||
              emailWords(lawyer.language).noneRecorded,
            appLink: `${env.APP_URL}/app/cases/${record._id.toString()}?tab=hearings`,
          },
        });
      }
      return queueAll(inputs, session);
    },
  };
}

export type HearingNotices = ReturnType<typeof createHearingNotices>;
