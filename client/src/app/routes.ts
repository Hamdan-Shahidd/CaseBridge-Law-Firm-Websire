import type { RouteObject } from 'react-router';
import { HomePage } from '@/features/health/pages/HomePage';
import { NotFoundPage } from './NotFoundPage';
import { RootLayout } from './RootLayout';

export const routes: RouteObject[] = [
  {
    path: '/',
    Component: RootLayout,
    children: [
      { index: true, Component: HomePage },
      { path: '*', Component: NotFoundPage },
    ],
  },
];
