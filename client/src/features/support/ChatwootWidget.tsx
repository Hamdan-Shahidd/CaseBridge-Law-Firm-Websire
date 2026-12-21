import { chatIdentitySchema } from '@casebridge/shared';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/features/auth/auth-context';
import { apiGet } from '@/lib/api';
import { chatwootConfig, loadChatwoot, type ChatwootApi } from './chatwoot';

/**
 * Chatwoot remembers a signed-in person in the browser after the page closes. Signing out loads
 * a new page, so this note, kept in the browser, tells the next page to wipe that memory.
 */
export const IDENTIFIED_KEY = 'cb-chat-identified';

/**
 * Live chat with the firm's staff, through Chatwoot. It loads the first time a page that shows it
 * is opened (never on the others), once for the whole visit, and follows the visitor around the
 * site without reloading. A signed-in person is identified with details the API signs, so the
 * widget cannot be told to be someone else; a visitor stays anonymous.
 */
export function ChatwootWidget({ visible }: { visible: boolean }) {
  const config = chatwootConfig();
  const { i18n } = useTranslation();
  const auth = useAuth();
  const [api, setApi] = useState<ChatwootApi | null>(null);
  const user = auth.user;
  const language = i18n.language === 'ur' ? 'ur' : 'en';

  // Load, the first time the widget is wanted.
  useEffect(() => {
    if (!config || !visible || api) return;
    let current = true;
    void loadChatwoot(config, {
      // Opposite the site's own assistant button, which sits at the end of the line.
      position: document.documentElement.dir === 'rtl' ? 'right' : 'left',
      type: 'standard',
      locale: language,
      darkMode: 'auto',
      hideMessageBubble: false,
    }).then((loaded) => {
      if (current && loaded) setApi(loaded);
    });
    return () => {
      current = false;
    };
    // The first load decides the settings; later changes are applied below.
  }, [config?.baseUrl, config?.websiteToken, visible, api]); // eslint-disable-line react-hooks/exhaustive-deps

  // Show or hide the button as the visitor moves between pages.
  useEffect(() => {
    if (!api) return;
    if (!visible) api.toggle('close');
    api.toggleBubbleVisibility(visible ? 'show' : 'hide');
  }, [api, visible]);

  useEffect(() => {
    api?.setLocale(language);
  }, [api, language]);

  // Who the chat thinks the visitor is. Anything unsigned is left anonymous.
  const userId = user?.id;
  const name = user?.name;
  const email = user?.email;
  useEffect(() => {
    if (!api) return;
    if (!userId) {
      if (localStorage.getItem(IDENTIFIED_KEY)) {
        api.reset();
        localStorage.removeItem(IDENTIFIED_KEY);
      }
      return;
    }
    let current = true;
    apiGet('/api/v1/support/chat-identity', chatIdentitySchema)
      .then((identity) => {
        if (!current || !identity.hash) return;
        api.setUser(identity.identifier, {
          name: identity.name,
          email: identity.email,
          identifier_hash: identity.hash,
        });
        localStorage.setItem(IDENTIFIED_KEY, '1');
      })
      .catch(() => undefined); // Chat then continues as an anonymous visitor.
    return () => {
      current = false;
    };
  }, [api, userId, name, email]);

  return null;
}
