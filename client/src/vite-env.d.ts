/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  /** The website's public address, for canonical links. Defaults to the current one. */
  readonly VITE_SITE_URL?: string;
  /** "true" to include /styleguide in a production build, for example on staging. */
  readonly VITE_SHOW_STYLEGUIDE?: string;
  /** Where Chatwoot runs, for example https://chat.example.com. Empty: no live chat. */
  readonly CHATWOOT_BASE_URL?: string;
  /** The website token of the Chatwoot inbox. Public. */
  readonly CHATWOOT_WEBSITE_TOKEN?: string;
}
