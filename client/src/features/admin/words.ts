import { useTranslation } from 'react-i18next';

/** Words for the codes in the activity log. A code without words is shown as it is. */
export function useAuditWords() {
  const { t, i18n } = useTranslation();
  const say = (key: string, otherwise: string) =>
    i18n.exists(key) ? t(key as 'audit.title') : otherwise;
  return {
    // Translation keys cannot hold dots, so they are written with underscores.
    action: (code: string) => say(`audit.actions.${code.split('.').join('_')}`, code),
    entity: (code: string) => say(`audit.entities.${code}`, code),
  };
}
