/**
 * Facts about the firm shown on the public site and in its structured data. These are made-up
 * demonstration values. Admin settings (slice 23) will replace this file. Never add a fact that
 * is not true: pages and structured data repeat exactly what is here.
 */
export const FIRM = {
  name: 'CaseBridge Demo Chambers',
  city: 'Lahore',
  country: 'PK',
  email: 'office@example.test',
} as const;

/** The address of the website, for canonical links. Falls back to where the app is open. */
export const SITE_URL: string =
  import.meta.env.VITE_SITE_URL?.replace(/\/$/, '') ?? window.location.origin;
