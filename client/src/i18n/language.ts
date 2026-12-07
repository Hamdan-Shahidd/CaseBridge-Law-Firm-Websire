/**
 * The reader's language. The choice is kept in localStorage and applied by a script in
 * index.html before the first paint, so an Urdu page is never drawn left to right first. The Urdu
 * text is a separate file, loaded only when someone reads in Urdu.
 */
import { LANGUAGES, type Language } from '@casebridge/shared';
import i18n from '.';

const KEY = 'cb-lang';

export function storedLanguage(): Language | null {
  try {
    const value = localStorage.getItem(KEY);
    return LANGUAGES.find((language) => language === value) ?? null;
  } catch {
    return null;
  }
}

export const currentLanguage = (): Language => (i18n.language === 'ur' ? 'ur' : 'en');

async function load(language: Language): Promise<void> {
  if (language !== 'ur' || i18n.hasResourceBundle('ur', 'translation')) return;
  const { default: ur } = await import('./locales/ur.json');
  i18n.addResourceBundle('ur', 'translation', ur);
}

/** Switches the whole app. `remember: false` follows an account without overriding a choice. */
export async function setLanguage(language: Language, { remember = true } = {}): Promise<void> {
  await load(language);
  await i18n.changeLanguage(language);
  if (!remember) return;
  try {
    localStorage.setItem(KEY, language);
  } catch {
    // Private windows may refuse storage; the language still changes for this visit.
  }
}

/** Applies the remembered choice. Awaited before the first draw. */
export async function restoreLanguage(): Promise<void> {
  const language = storedLanguage();
  if (language && language !== 'en') await setLanguage(language, { remember: false });
}
