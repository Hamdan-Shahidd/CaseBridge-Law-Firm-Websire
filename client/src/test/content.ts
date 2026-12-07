/** Made-up public website data and handlers for tests. */
import {
  DEFAULT_SETTINGS,
  type PublicArticle,
  type PublicLawyer,
  type PublicLawyerSummary,
  type PublicPracticeArea,
} from '@casebridge/shared';
import { http, HttpResponse } from 'msw/http';

export const familyArea: PublicPracticeArea = {
  slug: 'family',
  name: { en: 'Family law', ur: null },
  description: 'Marriage, maintenance and guardianship matters.\n\nA second paragraph.',
};

export const sampleLawyer: PublicLawyer = {
  slug: 'ayesha-sample',
  name: 'Ayesha Sample',
  city: 'Lahore',
  practiceAreas: [{ slug: 'family', name: familyArea.name }],
  languages: ['English', 'Urdu'],
  bio: 'A made-up profile.',
  courts: ['Family courts, Lahore'],
  education: ['LL.B. (sample entry)'],
  photoUrl: null,
};

export const lawyerSummary: PublicLawyerSummary = {
  slug: sampleLawyer.slug,
  name: sampleLawyer.name,
  city: sampleLawyer.city,
  practiceAreas: sampleLawyer.practiceAreas,
  languages: sampleLawyer.languages,
};

export const sampleArticle: PublicArticle = {
  slug: 'stages-of-a-case',
  title: 'Stages of a civil case',
  excerpt: 'A general outline.',
  publishedAt: '2026-11-20T20:00:00.000Z',
  body: 'A general outline.\n\n## Filing\n\nA case starts with a plaint.',
};

export const page = <T>(items: T[], total = items.length) =>
  HttpResponse.json({ data: { items, page: 1, limit: 20, total } });

export const notFound = () =>
  HttpResponse.json({ error: { code: 'NOT_FOUND', message: 'Not found.' } }, { status: 404 });

const none = { total: 0, items: [] };
const ok = (data: unknown) => () => HttpResponse.json({ data });

/** What every page of the app may ask for, answered with "nothing yet". */
export const appHandlers = [
  // Online payment is off unless a test turns it on.
  http.get('*/api/v1/public/payments/terms', () =>
    HttpResponse.json({
      data: {
        online: false,
        demo: false,
        booking: { required: false, charge: 'none', fee: 0, amountDue: 0 },
      },
    }),
  ),
  http.get('*/api/v1/public/settings', ok({ settings: DEFAULT_SETTINGS })),
  http.get('*/api/v1/notifications/unread-count', ok({ unread: 0 })),
  http.get(
    '*/api/v1/dashboard/work',
    ok({
      todaysHearings: none,
      consultations: none,
      overdueTasks: none,
      documentsToReview: none,
      newEnquiries: none,
    }),
  ),
  http.get(
    '*/api/v1/dashboard/admin',
    ok({ openCases: 0, consultationsThisMonth: 0, newEnquiries: 0 }),
  ),
  http.get(
    '*/api/v1/portal/dashboard',
    ok({ nextHearing: null, outstandingDocuments: none, unreadMessages: none }),
  ),
];

/** An empty public website: the default in every test, replaced with `server.use()`. */
export const emptyContentHandlers = [
  http.get('*/api/v1/public/practice-areas', () => page([])),
  http.get('*/api/v1/public/lawyers', () => page([])),
  http.get('*/api/v1/public/lawyer-cities', () => HttpResponse.json({ data: { cities: [] } })),
  http.get('*/api/v1/public/articles', () => page([])),
];
