import type { RouteObject } from 'react-router';
import {
  AdminArea,
  ClientArea,
  TeamArea,
  WhatsappArea,
} from '@/features/auth/components/RequireRole';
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

const payPages = () => import('@/features/payments/pages/PayPages');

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
  { path: 'pay/:id', lazy: () => payPages().then((m) => ({ Component: m.DemoPaymentPage })) },
  {
    path: 'pay/:id/return',
    lazy: () => payPages().then((m) => ({ Component: m.PaymentReturnPage })),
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
          {
            path: 'cases/:id',
            lazy: () =>
              import('@/features/portal/pages/PortalCasePage').then((m) => ({
                Component: m.PortalCasePage,
              })),
          },
          {
            path: 'cases/:id/invoices',
            lazy: () =>
              import('@/features/portal/pages/PortalInvoicesPage').then((m) => ({
                Component: m.PortalInvoicesPage,
              })),
          },
          {
            path: 'cases/:id/documents',
            lazy: () =>
              import('@/features/portal/pages/PortalDocumentsPage').then((m) => ({
                Component: m.PortalDocumentsPage,
              })),
          },
          {
            path: 'cases/:id/messages',
            lazy: () =>
              import('@/features/portal/pages/PortalMessagesPage').then((m) => ({
                Component: m.PortalMessagesPage,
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
                path: 'cases',
                lazy: () =>
                  import('@/features/cases/pages/CasesPage').then((m) => ({
                    Component: m.CasesPage,
                  })),
              },
              {
                path: 'cases/:id',
                lazy: () =>
                  import('@/features/cases/pages/CasePage').then((m) => ({
                    Component: m.CasePage,
                  })),
              },
              {
                path: 'drafts/:id',
                lazy: () =>
                  import('@/features/drafts/pages/DraftPage').then((m) => ({
                    Component: m.DraftPage,
                  })),
              },
              {
                path: 'chats',
                lazy: () =>
                  import('@/features/chat/pages/ChatsPage').then((m) => ({
                    Component: m.ChatsPage,
                  })),
              },
              {
                path: 'chats/:id',
                lazy: () =>
                  import('@/features/chat/pages/ChatPage').then((m) => ({
                    Component: m.ChatPage,
                  })),
              },
              {
                path: 'admin/faqs',
                Component: AdminArea,
                children: [
                  {
                    index: true,
                    lazy: () =>
                      import('@/features/faqs/pages/FaqsPage').then((m) => ({
                        Component: m.FaqsPage,
                      })),
                  },
                ],
              },
              {
                path: 'billing',
                lazy: () =>
                  import('@/features/billing/pages/InvoicesPage').then((m) => ({
                    Component: m.InvoicesPage,
                  })),
              },
              {
                path: 'invoices/:id',
                lazy: () =>
                  import('@/features/billing/pages/InvoicePage').then((m) => ({
                    Component: m.InvoicePage,
                  })),
              },
              {
                path: 'payments',
                lazy: () =>
                  import('@/features/payments/pages/PaymentsPage').then((m) => ({
                    Component: m.PaymentsPage,
                  })),
              },
              {
                path: 'reports',
                lazy: () =>
                  import('@/features/reports/pages/ReportsPage').then((m) => ({
                    Component: m.ReportsPage,
                  })),
              },
              {
                path: 'admin/payments',
                Component: AdminArea,
                children: [
                  {
                    index: true,
                    lazy: () =>
                      import('@/features/payments/pages/PaymentSettingsPage').then((m) => ({
                        Component: m.PaymentSettingsPage,
                      })),
                  },
                ],
              },
              {
                path: 'calendar',
                lazy: () =>
                  import('@/features/hearings/pages/CalendarPage').then((m) => ({
                    Component: m.CalendarPage,
                  })),
              },
              {
                path: 'tasks',
                lazy: () =>
                  import('@/features/tasks/pages/TasksPage').then((m) => ({
                    Component: m.TasksPage,
                  })),
              },
              {
                path: 'admin',
                Component: AdminArea,
                children: [
                  {
                    index: true,
                    lazy: () =>
                      import('@/features/admin/pages/AdminHomePage').then((m) => ({
                        Component: m.AdminHomePage,
                      })),
                  },
                ],
              },
              {
                path: 'admin/settings',
                Component: AdminArea,
                children: [
                  {
                    index: true,
                    lazy: () =>
                      import('@/features/admin/pages/SettingsPage').then((m) => ({
                        Component: m.SettingsPage,
                      })),
                  },
                ],
              },
              {
                path: 'admin/email-templates',
                Component: AdminArea,
                children: [
                  {
                    index: true,
                    lazy: () =>
                      import('@/features/admin/pages/TemplatesPage').then((m) => ({
                        Component: m.TemplatesPage,
                      })),
                  },
                ],
              },
              {
                path: 'admin/delivery',
                Component: AdminArea,
                children: [
                  {
                    index: true,
                    lazy: () =>
                      import('@/features/admin/pages/DeliveryPage').then((m) => ({
                        Component: m.DeliveryPage,
                      })),
                  },
                ],
              },
              {
                path: 'admin/activity',
                Component: AdminArea,
                children: [
                  {
                    index: true,
                    lazy: () =>
                      import('@/features/admin/pages/ActivityPage').then((m) => ({
                        Component: m.ActivityPage,
                      })),
                  },
                ],
              },
              {
                path: 'whatsapp',
                Component: WhatsappArea,
                children: [
                  {
                    index: true,
                    lazy: () =>
                      import('@/features/whatsapp/pages/WhatsappPage').then((m) => ({
                        Component: m.WhatsappPage,
                      })),
                  },
                ],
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
