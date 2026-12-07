import type { Hearing } from '@casebridge/shared';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/react/daygrid';
import classicThemePlugin from '@fullcalendar/react/themes/classic';
import timeGridPlugin from '@fullcalendar/react/timegrid';
import '@fullcalendar/react/skeleton.css';
import '@fullcalendar/react/themes/classic/theme.css';
import { useTranslation } from 'react-i18next';
import { formatTime, todayInPakistan } from '@/lib/dates';
import type { CalendarMode } from '../when';
import './calendar.css';

const VIEWS = { day: 'timeGridDay', week: 'timeGridWeek', month: 'dayGridMonth' } as const;
const TIME = { hour: '2-digit', minute: '2-digit', hour12: false } as const;

/** Court hours, widened to take in any hearing outside them. */
function hoursFor(hearings: Hearing[]) {
  const hours = hearings.flatMap((h) => (h.time ? [Number(h.time.slice(0, 2))] : []));
  const at = (hour: number) => `${String(hour).padStart(2, '0')}:00:00`;
  return {
    slotMinTime: at(Math.min(8, ...hours)),
    slotMaxTime: at(Math.min(24, Math.max(18, ...hours.map((hour) => hour + 2)))),
  };
}

/**
 * The day, week or month grid. Dates and times are given to it as plain Pakistan clock readings
 * with its time zone set to UTC, so it shows them unchanged whatever the browser's zone.
 */
export function CalendarView({
  mode,
  date,
  hearings,
  onOpen,
}: {
  mode: CalendarMode;
  date: string;
  hearings: Hearing[];
  onOpen: (hearingId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const events = hearings.map((hearing) => ({
    id: hearing.id,
    title: `${hearing.caseTitle} (${hearing.caseNumber})`,
    start: hearing.time ? `${hearing.date}T${hearing.time}:00` : hearing.date,
    allDay: !hearing.time,
    ...(hearing.status === 'held' && {
      color: 'var(--secondary)',
      contrastColor: 'var(--secondary-foreground)',
    }),
  }));

  return (
    <div className="casebridge-calendar min-w-0 type-small">
      <FullCalendar
        // Remounted for each period, so what is shown follows the page's own controls.
        key={`${mode}-${date}-${i18n.language}`}
        plugins={[classicThemePlugin, dayGridPlugin, timeGridPlugin]}
        initialView={VIEWS[mode]}
        initialDate={date}
        headerToolbar={false}
        timeZone="UTC"
        now={`${todayInPakistan()}T${formatTime(new Date().toISOString())}:00`}
        locale={i18n.language === 'ur' ? 'ur' : 'en-gb'}
        direction={i18n.dir()}
        firstDay={1}
        fixedWeekCount={false}
        height="auto"
        allDayText={t('hearings.noTime')}
        eventTimeFormat={TIME}
        slotHeaderFormat={TIME}
        {...hoursFor(hearings)}
        events={events}
        // Entries can be reached and opened from the keyboard.
        eventInteractive
        eventClick={(info) => onOpen(info.event.id)}
      />
    </div>
  );
}
