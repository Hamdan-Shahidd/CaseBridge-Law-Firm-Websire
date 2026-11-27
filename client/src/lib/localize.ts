import { useTranslation } from 'react-i18next';

/** A name stored in English and optionally Urdu, in the page's language. */
export function useLocalizedName() {
  const { i18n } = useTranslation();
  return (name: { en: string; ur: string | null }) =>
    i18n.language === 'ur' && name.ur ? name.ur : name.en;
}
