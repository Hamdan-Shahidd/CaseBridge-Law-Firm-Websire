import type { ConsultationMode } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { formatDay, formatTime } from '@/lib/dates';

interface Props {
  lawyerName: string;
  start: string;
  end: string;
  mode: ConsultationMode;
  meetingUrl?: string | null;
  visitor?: { name: string; email: string; phone: string; summary: string };
}

/** The facts of a consultation as a list of labelled values. */
export function BookingSummary({ lawyerName, start, end, mode, meetingUrl, visitor }: Props) {
  const { t, i18n } = useTranslation();
  const rows: [string, React.ReactNode][] = [
    [t('booking.fields.lawyer'), <bdi key="lawyer">{lawyerName}</bdi>],
    [t('booking.fields.day'), formatDay(start, i18n.language)],
    [
      t('booking.fields.time'),
      <span key="time">
        <bdi className="type-figures">
          {formatTime(start, i18n.language)}–{formatTime(end, i18n.language)}
        </bdi>{' '}
        ({t('booking.pakistanTime')})
      </span>,
    ],
    [t('booking.modeLabel'), t(`booking.mode.${mode}`)],
  ];
  if (meetingUrl) {
    rows.push([
      t('booking.fields.link'),
      <a key="link" href={meetingUrl} className="text-primary underline underline-offset-4">
        <bdi>{meetingUrl}</bdi>
      </a>,
    ]);
  }
  if (visitor) {
    rows.push(
      [t('public.contact.name'), <bdi key="name">{visitor.name}</bdi>],
      [
        t('public.contact.phone'),
        <bdi key="phone" dir="ltr">
          {visitor.phone}
        </bdi>,
      ],
      [t('public.contact.email'), <bdi key="email">{visitor.email}</bdi>],
      [
        t('booking.summary'),
        <span key="summary" className="whitespace-pre-line" dir="auto">
          {visitor.summary}
        </span>,
      ],
    );
  }

  return (
    <dl className="grid w-full grid-cols-1 gap-x-4 gap-y-1 rounded-xl border bg-card p-4 sm:grid-cols-[auto_1fr] sm:gap-y-2">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="type-small text-muted-foreground sm:self-baseline">{label}</dt>
          <dd className="mb-2 wrap-anywhere sm:mb-0">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
