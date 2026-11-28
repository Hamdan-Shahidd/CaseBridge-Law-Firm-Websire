import type { RouteObject } from 'react-router';
import { AdminArea, ClientArea, TeamArea } from '@/features/auth/components/RequireRole';
import { HomePage } from '@/features/public/pages/HomePage';
import { NotFoundPage } from './NotFoundPage';
import { RootLayout } from './RootLayout';

/** The design reference at /styleguide: development builds, or VITE_SHOW_STYLEGUIDE=true. */
const showStyleguide = import.meta.env.DEV || import.meta.env.VITE_SHOW_STYLEGUIDE === 'true';

const styleguideRoutes: RouteObject[] = showStyleguide
  ? [
      {
        path: 'styleguide',
        lazy: () =>
          import('@/features/styleguide/pages/StyleguidePage').then((m) => ({
            Component: m.StyleguidePage,
          })),
      },
    ]
  : [];

const staticPages = () => import('@/features/public/pages/StaticPage');

/** The public website. The home page is in the first download; the rest load when opened. */
const publicRoutes: RouteObject[] = [
  { index: true, Component: HomePage },
  { path: 'about', lazy: () => staticPages().then((m) => ({ Component: m.AboutPage })) },
  { path: 'disclaimer', lazy: () => staticPages().then((m) => ({ Component: m.DisclaimerPage })) },
  { path: 'privacy', lazy: () => staticPages().then((m) => ({ Component: m.PrivacyPage })) },
  {
    path: 'practice-areas',
    lazy: () =>
      import('@/features/public/pages/PracticeAreasPage').then((m) => ({
        Component: m.PracticeAreasPage,
      })),
  },
  {
    path: 'practice-areas/:slug',
    lazy: () =>
      import('@/features/public/pages/PracticeAreaPage').then((m) => ({
        Component: m.PracticeAreaPage,
      })),
  },
  {
    path: 'lawyers',
    lazy: () =>
      import('@/features/public/pages/LawyersPage').then((m) => ({ Component: m.LawyersPage })),
  },
  {
    path: 'lawyers/:slug',
    lazy: () =>
      import('@/features/public/pages/LawyerPage').then((m) => ({ Component: m.LawyerPage })),
  },
  {
    path: 'legal-updates',
    lazy: () =>
      import('@/features/public/pages/ArticlesPage').then((m) => ({ Component: m.ArticlesPage })),
  },
  {
    path: 'legal-updates/:slug',
    lazy: () =>
      import('@/features/public/pages/ArticlePage').then((m) => ({ Component: m.ArticlePage })),
  },
  {
    path: 'book',
    lazy: () =>
      import('@/features/booking/pages/BookPage').then((m) => ({ Component: m.BookPage })),
  },
  {
    path: 'bookings/:id/manage',
    lazy: () =>
      import('@/features/booking/pages/ManageBookingPage').then((m) => ({
        Component: m.ManageBookingPage,
      })),
  },
  {
    path: 'contact',
    lazy: () =>
      import('@/features/public/pages/ContactPage').then((m) => ({ Component: m.ContactPage })),
  },
];

// Each area loads its code only when first opened, which keeps the first page small.
export const routes: RouteObject[] = [
  {
    path: '/',
    Component: RootLayout,
    children: [
      ...publicRoutes,
      {
        path: 'login',
        lazy: () =>
          import('@/features/auth/pages/LoginPage').then((m) => ({ Component: m.LoginPage })),
      },
      {
        path: 'forgot-password',
        lazy: () =>
          import('@/features/auth/pages/ForgotPasswordPage').then((m) => ({
            Component: m.ForgotPasswordPage,
          })),
      },
      {
        path: 'reset-password',
        lazy: () =>
          import('@/features/auth/pages/SetPasswordPage').then((m) => ({
            Component: m.ResetPasswordPage,
          })),
      },
      {
        path: 'accept-invite',
        lazy: () =>
          import('@/features/auth/pages/SetPasswordPage').then((m) => ({
            Component: m.AcceptInvitePage,
          })),
      },
      {
        path: 'portal',
        Component: ClientArea,
        children: [
          {
            index: true,
            lazy: () =>
              import('@/features/dashboard/pages/PortalHomePage').then((m) => ({
                Component: m.PortalHomePage,
              })),
          },
        ],
      },
      {
        path: 'app',
        Component: TeamArea,
        children: [
          {
            lazy: () => import('./AppLayout').then((m) => ({ Component: m.AppLayout })),
            children: [
              {
                index: true,
                lazy: () =>
                  import('@/features/dashboard/pages/AppHomePage').then((m) => ({
                    Component: m.AppHomePage,
                  })),
              },
              {
                path: 'consultations',
                lazy: () =>
                  import('@/features/booking/pages/ConsultationsPage').then((m) => ({
                    Component: m.ConsultationsPage,
                  })),
              },
              {
                path: 'availability',
                lazy: () =>
                  import('@/features/booking/pages/AvailabilityPage').then((m) => ({
                    Component: m.AvailabilityPage,
                  })),
              },
              {
                path: 'intakes',
                lazy: () =>
                  import('@/features/intakes/pages/IntakesPage').then((m) => ({
                    Component: m.IntakesPage,
                  })),
              },
              {
                path: 'intakes/new',
                lazy: () =>
                  import('@/features/intakes/pages/NewIntakePage').then((m) => ({
                    Component: m.NewIntakePage,
                  })),
              },
              {
                path: 'intakes/:id',
                lazy: () =>
                  import('@/features/intakes/pages/IntakePage').then((m) => ({
                    Component: m.IntakePage,
                  })),
              },
              {
                path: 'enquiries',
                lazy: () =>
                  import('@/features/enquiries/pages/EnquiriesPage').then((m) => ({
                    Component: m.EnquiriesPage,
                  })),
              },
              {
                path: 'articles',
                lazy: () =>
                  import('@/features/content/pages/ArticlesAdminPage').then((m) => ({
                    Component: m.ArticlesAdminPage,
                  })),
              },
              {
                path: 'articles/new',
                lazy: () =>
                  import('@/features/content/pages/ArticleEditorPage').then((m) => ({
                    Component: m.ArticleEditorPage,
                  })),
              },
              {
                path: 'articles/:id',
                lazy: () =>
                  import('@/features/content/pages/ArticleEditorPage').then((m) => ({
                    Component: m.ArticleEditorPage,
                  })),
              },
              {
                path: 'admin/practice-areas',
                Component: AdminArea,
                children: [
                  {
                    index: true,
                    lazy: () =>
                      import('@/features/content/pages/PracticeAreasAdminPage').then((m) => ({
                        Component: m.PracticeAreasAdminPage,
                      })),
                  },
                ],
              },
              {
                path: 'admin/lawyers',
                Component: AdminArea,
                children: [
                  {
                    index: true,
                    lazy: () =>
                      import('@/features/content/pages/LawyerProfilesPage').then((m) => ({
                        Component: m.LawyerProfilesPage,
                      })),
                  },
                ],
              },
              {
                path: 'admin/users',
                Component: AdminArea,
                children: [
                  {
                    index: true,
                    lazy: () =>
                      import('@/features/users/pages/UsersPage').then((m) => ({
                        Component: m.UsersPage,
                      })),
                  },
                ],
              },
            ],
          },
        ],
      },
      ...styleguideRoutes,
      { path: '*', Component: NotFoundPage },
    ],
  },
];
