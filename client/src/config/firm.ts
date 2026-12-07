/**
 * The address of the website, for canonical links. Falls back to where the app is open. The
 * firm's own details are set by an Admin (see features/settings).
 */
export const SITE_URL: string =
  import.meta.env.VITE_SITE_URL?.replace(/\/$/, '') ?? window.location.origin;
