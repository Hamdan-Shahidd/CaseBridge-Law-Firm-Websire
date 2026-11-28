import { describe, expect, it } from 'vitest';
import { formatWhen, karachiDate, toUtc, unitsBetween } from '../../../lib/time.js';
import { generateSlots, type Hours } from '../slots.js';

// 1 December 2026 is a Tuesday.
const MONDAY = '2026-12-07';
const TUESDAY = '2026-12-01';
const NOW = new Date('2026-11-27T00:00:00Z');

const hours = (overrides: Partial<Hours> = {}): Hours => ({
  slotMinutes: 30,
  weeklyHours: [{ day: 2, start: '09:00', end: '11:00' }],
  breaks: [],
  daysOff: [],
  ...overrides,
});

const starts = (
  availability: Hours,
  options: { from?: string; days?: number; now?: Date; taken?: number[] } = {},
) =>
  generateSlots({
    availability,
    from: options.from ?? TUESDAY,
    days: options.days ?? 1,
    now: options.now ?? NOW,
    takenUnits: new Set(options.taken ?? []),
  }).flatMap((day) => day.slots.map((slot) => slot.start.toISOString()));

describe('Pakistan time', () => {
  it('turns 09:00 in Karachi into 04:00 UTC', () => {
    expect(toUtc(TUESDAY, '09:00').toISOString()).toBe('2026-12-01T04:00:00.000Z');
  });

  it('names the date in Karachi, which is ahead of UTC', () => {
    expect(karachiDate(new Date('2026-11-30T20:00:00Z'))).toBe(TUESDAY);
    expect(karachiDate(new Date('2026-11-30T18:59:00Z'))).toBe('2026-11-30');
  });

  it('counts the half-hour blocks a booking covers', () => {
    const units = unitsBetween(toUtc(TUESDAY, '09:00'), toUtc(TUESDAY, '10:00'));
    expect(units).toHaveLength(2);
    expect(units[1]).toBe((units[0] as number) + 1);
  });

  it('writes a time as people read it', () => {
    expect(formatWhen(toUtc(TUESDAY, '09:00'), toUtc(TUESDAY, '09:30'))).toBe(
      'Tuesday 1 December 2026, 09:00 to 09:30 (Pakistan time)',
    );
  });
});

describe('generateSlots', () => {
  it('cuts working hours into slots, stored in UTC', () => {
    expect(starts(hours())).toEqual([
      '2026-12-01T04:00:00.000Z',
      '2026-12-01T04:30:00.000Z',
      '2026-12-01T05:00:00.000Z',
      '2026-12-01T05:30:00.000Z',
    ]);
  });

  it('offers nothing on a day without working hours or on a day off', () => {
    expect(starts(hours(), { from: MONDAY })).toEqual([]);
    expect(starts(hours({ daysOff: [TUESDAY] }))).toEqual([]);
  });

  it('leaves out breaks', () => {
    const result = starts(hours({ breaks: [{ day: 2, start: '09:30', end: '10:30' }] }));
    expect(result).toEqual(['2026-12-01T04:00:00.000Z', '2026-12-01T05:30:00.000Z']);
  });

  it('keeps 60-minute slots whole, counting from the start of each stretch', () => {
    const availability = hours({
      slotMinutes: 60,
      weeklyHours: [{ day: 2, start: '09:00', end: '12:30' }],
      breaks: [{ day: 2, start: '10:00', end: '10:30' }],
    });
    // 09:00-10:00, then 10:30-11:30 and 11:30-12:30.
    expect(starts(availability)).toEqual([
      '2026-12-01T04:00:00.000Z',
      '2026-12-01T05:30:00.000Z',
      '2026-12-01T06:30:00.000Z',
    ]);
  });

  it('starts no sooner than 3 hours from now', () => {
    // 07:00 UTC is 12:00 in Karachi; with 3 hours' notice nothing before 15:00 is offered.
    const availability = hours({ weeklyHours: [{ day: 2, start: '14:00', end: '16:00' }] });
    expect(starts(availability, { now: new Date('2026-12-01T07:00:00Z') })).toEqual([
      '2026-12-01T10:00:00.000Z',
      '2026-12-01T10:30:00.000Z',
    ]);
  });

  it('looks no further than 60 days ahead and never into the past', () => {
    const everyDay = hours({
      weeklyHours: [1, 2, 3, 4, 5, 6, 7].map((day) => ({ day, start: '09:00', end: '09:30' })),
    });
    const days = generateSlots({
      availability: everyDay,
      from: '2026-11-01',
      days: 200,
      now: NOW,
      takenUnits: new Set(),
    });
    expect(days[0]?.date).toBe('2026-11-27');
    expect(days.at(-1)?.date).toBe('2027-01-26');
  });

  it('drops any slot that shares a half hour with a booking', () => {
    const taken = unitsBetween(toUtc(TUESDAY, '09:30'), toUtc(TUESDAY, '10:00'));
    const availability = hours({ slotMinutes: 60 });
    expect(starts(availability, { taken })).toEqual(['2026-12-01T05:00:00.000Z']);
  });
});
