/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  /** "true" to include /styleguide in a production build, for example on staging. */
  readonly VITE_SHOW_STYLEGUIDE?: string;
}
