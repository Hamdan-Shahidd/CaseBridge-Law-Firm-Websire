import {
  HORIZON_DAYS,
  MIN_NOTICE_HOURS,
  type SlotLength,
  type TimeRange,
} from '@casebridge/shared';
import {
  addDaysToDate,
  HOUR_MS,
  karachiDate,
  MINUTE_MS,
  toUtc,
  unitsBetween,
  weekdayOf,
} from '../../lib/time.js';

export interface Hours {
  slotMinutes: SlotLength;
  weeklyHours: TimeRange[];
  breaks: TimeRange[];
  daysOff: string[];
}

export interface Slot {
  start: Date;
  end: Date;
}

export interface DaySlots {
  date: string;
  slots: Slot[];
}

/** Minutes after midnight. */
const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

const toTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

type Stretch = [from: number, to: number];

/** The working time on a weekday with its breaks cut out, earliest first. */
function freeStretches(availability: Hours, weekday: number): Stretch[] {
  const on = (ranges: TimeRange[]): Stretch[] =>
    ranges
      .filter((range) => range.day === weekday)
      .map((range): Stretch => [toMinutes(range.start), toMinutes(range.end)])
      .sort((a, b) => a[0] - b[0]);

  return on(availability.breaks).reduce(
    (stretches, [breakFrom, breakTo]) =>
      stretches.flatMap(([from, to]): Stretch[] => {
        if (breakTo <= from || breakFrom >= to) return [[from, to]];
        const parts: Stretch[] = [];
        if (from < breakFrom) parts.push([from, breakFrom]);
        if (breakTo < to) parts.push([breakTo, to]);
        return parts;
      }),
    on(availability.weeklyHours),
  );
}

/**
 * The open slots from `from` for `days` dates: inside working hours, outside breaks and days off,
 * no sooner than the minimum notice, no later than the booking horizon, and clear of every booked
 * half hour. Dates with nothing open are left out.
 */
export function generateSlots(input: {
  availability: Hours;
  from: string;
  days: number;
  now: Date;
  takenUnits: ReadonlySet<number>;
}): DaySlots[] {
  const { availability, from, days, now, takenUnits } = input;
  const today = karachiDate(now);
  const lastDate = addDaysToDate(today, HORIZON_DAYS);
  const earliest = now.getTime() + MIN_NOTICE_HOURS * HOUR_MS;
  const result: DaySlots[] = [];

  for (let index = 0; index < days; index++) {
    const date = addDaysToDate(from, index);
    if (date < today || availability.daysOff.includes(date)) continue;
    if (date > lastDate) break;

    const slots: Slot[] = [];
    for (const [stretchFrom, stretchTo] of freeStretches(availability, weekdayOf(date))) {
      const length = availability.slotMinutes;
      for (let minute = stretchFrom; minute + length <= stretchTo; minute += length) {
        const start = toUtc(date, toTime(minute));
        const end = new Date(start.getTime() + length * MINUTE_MS);
        if (start.getTime() < earliest) continue;
        if (unitsBetween(start, end).some((unit) => takenUnits.has(unit))) continue;
        slots.push({ start, end });
      }
    }
    if (slots.length > 0) result.push({ date, slots });
  }
  return result;
}
