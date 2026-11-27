import type { RouteObject } from 'react-router';
import { AdminArea, ClientArea, TeamArea } from '@/features/auth/components/RequireRole';
import { HomePage } from '@/features/health/pages/HomePage';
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

// Each area loads its code only when first opened, which keeps the first page small.
export const routes: RouteObject[] = [
  {
    path: '/',
    Component: RootLayout,
    children: [
      { index: true, Component: HomePage },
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
