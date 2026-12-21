import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** The Latin files of Inter (every page) and Fraunces (every heading). Urdu loads on use. */
const FIRST_FONTS = [
  /inter-latin-wght-normal-[\w-]+\.woff2$/,
  /fraunces-latin-opsz-normal-[\w-]+\.woff2$/,
];

/**
 * Asks for the body font along with the page. Otherwise it is requested only once text is on
 * screen, and the text then changes size and pushes the page down.
 */
function preloadFonts(): Plugin {
  return {
    name: 'casebridge:preload-fonts',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, { bundle }) {
        const names = Object.keys(bundle ?? {});
        return FIRST_FONTS.map((pattern) => {
          const file = names.find((name) => pattern.test(name));
          // Renaming a font would silently bring the jump back, so the build stops instead.
          if (!file) throw new Error(`No font to preload matches ${String(pattern)}.`);
          const attrs = { rel: 'preload', as: 'font', type: 'font/woff2', href: `/${file}` };
          return { tag: 'link', attrs: { ...attrs, crossorigin: true }, injectTo: 'head' as const };
        });
      },
    },
  };
}

export default defineConfig({
  // Besides VITE_ variables, exactly these two reach the browser. They are public by design: the
  // Chatwoot address and its website token. Never add a secret here.
  envPrefix: ['VITE_', 'CHATWOOT_BASE_URL', 'CHATWOOT_WEBSITE_TOKEN'],
  plugins: [react(), tailwindcss(), preloadFonts()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // The API's CORS allowlist names this port, so fail instead of silently moving to another one.
  server: { port: 5173, strictPort: true },
});
