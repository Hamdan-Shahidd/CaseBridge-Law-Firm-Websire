/**
 * The Chatwoot live-chat widget: reading its public settings and loading its script, once.
 * Only the public website token is used here. Nothing about who a visitor is comes from this
 * file; the signed identity comes from the API (see ChatwootWidget).
 */

export interface ChatwootConfig {
  baseUrl: string;
  websiteToken: string;
}

export interface ChatwootApi {
  toggle(state?: 'open' | 'close'): void;
  toggleBubbleVisibility(state: 'show' | 'hide' | 'toggle'): void;
  setUser(
    identifier: string,
    user: { name?: string; email?: string; identifier_hash?: string },
  ): void;
  setLocale(locale: string): void;
  reset(): void;
}

export interface ChatwootSettings {
  position: 'left' | 'right';
  type: 'standard' | 'expanded_bubble';
  locale: string;
  darkMode: 'auto' | 'light';
  hideMessageBubble: boolean;
}

declare global {
  interface Window {
    $chatwoot?: ChatwootApi;
    chatwootSDK?: { run(options: { websiteToken: string; baseUrl: string }): void };
    chatwootSettings?: Partial<ChatwootSettings>;
  }
}

const SCRIPT_ID = 'chatwoot-sdk';
/** Chatwoot's own page can be slow on a free server; after this the site carries on without it. */
const READY_TIMEOUT_MS = 20_000;

/** The widget's settings from the build, or null when live chat is not set up. */
export function chatwootConfig(): ChatwootConfig | null {
  const raw = import.meta.env.CHATWOOT_BASE_URL?.trim();
  const websiteToken = import.meta.env.CHATWOOT_WEBSITE_TOKEN?.trim();
  if (!raw || !websiteToken || !URL.canParse(raw)) return null;
  const url = new URL(raw);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  return { baseUrl: url.origin + url.pathname.replace(/\/$/, ''), websiteToken };
}

let loading: Promise<ChatwootApi | null> | null = null;

/**
 * Adds the script once and resolves when the widget is ready. Resolves null, never rejects, if it
 * cannot load (blocked, offline, wrong address): the site works the same without the widget, and
 * it is not tried again until the page is reloaded.
 */
export function loadChatwoot(
  config: ChatwootConfig,
  settings: ChatwootSettings,
): Promise<ChatwootApi | null> {
  loading ??= new Promise((resolve) => {
    let finished = false;
    const finish = (api: ChatwootApi | null) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      window.removeEventListener('chatwoot:ready', onReady);
      if (!api) document.getElementById(SCRIPT_ID)?.remove();
      resolve(api);
    };
    const onReady = () => finish(window.$chatwoot ?? null);
    const timer = setTimeout(() => finish(null), READY_TIMEOUT_MS);

    window.chatwootSettings = settings;
    window.addEventListener('chatwoot:ready', onReady);

    const script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.src = `${config.baseUrl}/packs/js/sdk.js`;
    script.async = true;
    script.addEventListener('load', () => {
      try {
        window.chatwootSDK?.run(config);
      } catch {
        finish(null);
      }
    });
    script.addEventListener('error', () => finish(null));
    document.head.append(script);
  });
  return loading;
}

/** For tests: forget a finished load so the next one starts again. */
export function resetChatwootForTests(): void {
  loading = null;
  document.getElementById(SCRIPT_ID)?.remove();
  delete window.$chatwoot;
  delete window.chatwootSDK;
  delete window.chatwootSettings;
}
