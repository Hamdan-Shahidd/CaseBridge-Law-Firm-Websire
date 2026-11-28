/** Made-up booking data for tests. */
import type {
  AvailabilitySettings,
  Consultation,
  PublicBooking,
  SlotsResponse,
} from '@casebridge/shared';

export const bookingId = 'd'.repeat(24);
export const HOLD_TOKEN = 'h'.repeat(43);
export const MANAGE_TOKEN = 'm'.repeat(43);

/** 09:00 and 09:30 on Tuesday 1 December 2026 in Pakistan. */
const NINE = '2026-12-01T04:00:00.000Z';
const NINE_THIRTY = '2026-12-01T04:30:00.000Z';
const TEN = '2026-12-01T05:00:00.000Z';

export const slots = (options: { withoutNine?: boolean } = {}): SlotsResponse => ({
  slotMinutes: 30,
  modes: ['in_person', 'online'],
  days: [
    {
      date: '2026-12-01',
      slots: [
        ...(options.withoutNine ? [] : [{ start: NINE, end: NINE_THIRTY }]),
        { start: NINE_THIRTY, end: TEN },
      ],
    },
    {
      date: '2026-12-08',
      slots: [{ start: '2026-12-08T04:00:00.000Z', end: '2026-12-08T04:30:00.000Z' }],
    },
  ],
});

export const held = {
  booking: {
    id: bookingId,
    start: NINE,
    end: NINE_THIRTY,
    holdExpiresAt: '2026-11-27T05:10:00.000Z',
  },
  holdToken: HOLD_TOKEN,
};

export const confirmed: PublicBooking = {
  id: bookingId,
  status: 'confirmed',
  start: NINE,
  end: NINE_THIRTY,
  mode: 'online',
  lawyerName: 'Ayesha Sample',
  lawyerSlug: 'ayesha-sample',
  meetingUrl: 'https://meet.example.test/room',
  canChange: true,
};

export const consultation: Consultation = {
  id: bookingId,
  lawyerId: 'e'.repeat(24),
  lawyerName: 'Ayesha Sample',
  start: '2099-12-01T04:00:00.000Z',
  end: '2099-12-01T04:30:00.000Z',
  mode: 'in_person',
  status: 'confirmed',
  visitor: { name: 'Sana Visitor', email: 'sana@example.test', phone: '+92 300 1234567' },
  summary: 'A question about a rented shop.',
  cancelledBy: null,
  createdAt: '2026-11-27T05:00:00.000Z',
};

export const availability: AvailabilitySettings = {
  lawyerId: 'e'.repeat(24),
  lawyerName: 'Ayesha Sample',
  configured: true,
  slotMinutes: 30,
  weeklyHours: [{ day: 1, start: '09:00', end: '17:00' }],
  breaks: [],
  daysOff: [],
  modes: ['in_person'],
  meetingUrl: null,
};
