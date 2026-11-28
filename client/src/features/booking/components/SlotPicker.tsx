import type { SlotsResponse } from '@casebridge/shared';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { formatDay, formatTime } from '@/lib/dates';

type Day = SlotsResponse['days'][number];

/** Calendar dates are handled as local midnight, only for drawing the calendar. */
const toCalendar = (date: string) => {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  return new Date(year, month - 1, day);
};

const toDate = (value: Date) =>
  `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;

/**
 * A calendar of the days with open times, then the times of the chosen day. `days` must not be
 * empty.
 */
export function SlotPicker({
  days,
  selected,
  onSelect,
}: {
  days: Day[];
  selected: string | null;
  onSelect: (start: string | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const headingId = useId();
  const dayOfSelected = days.find((day) => day.slots.some((slot) => slot.start === selected));
  const [chosenDate, setChosenDate] = useState<string | null>(null);
  // A refreshed list may no longer hold the chosen day.
  const firstDay = days[0];
  const day = days.find((candidate) => candidate.date === chosenDate) ?? dayOfSelected ?? firstDay;
  const open = new Set(days.map((candidate) => candidate.date));
  if (!firstDay || !day) return null;
  const first = toCalendar(firstDay.date);
  const last = toCalendar((days.at(-1) ?? firstDay).date);

  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-start md:gap-6">
      <Calendar
        mode="single"
        required
        selected={toCalendar(day.date)}
        onSelect={(value) => {
          setChosenDate(toDate(value));
          onSelect(null);
        }}
        defaultMonth={toCalendar(day.date)}
        startMonth={first}
        endMonth={last}
        disabled={(value) => !open.has(toDate(value))}
        className="w-fit self-start rounded-xl border bg-card [--cell-size:--spacing(10)]"
      />
      <div className="flex flex-1 flex-col gap-3">
        <h3 id={headingId} className="type-subheading">
          {formatDay(day.slots[0]?.start ?? `${day.date}T07:00:00Z`, i18n.language)}
        </h3>
        <p className="type-small text-muted-foreground">{t('booking.timeZone')}</p>
        <ul aria-labelledby={headingId} className="flex flex-wrap gap-2">
          {day.slots.map((slot) => (
            <li key={slot.start}>
              <Button
                type="button"
                size="lg"
                variant={slot.start === selected ? 'default' : 'outline'}
                aria-pressed={slot.start === selected}
                onClick={() => onSelect(slot.start)}
                className="type-figures min-w-20"
              >
                <bdi>{formatTime(slot.start, i18n.language)}</bdi>
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
