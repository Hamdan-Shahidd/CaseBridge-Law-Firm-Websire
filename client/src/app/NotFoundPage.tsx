import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { usePageMeta } from '@/lib/seo';

export function NotFoundPage() {
  const { t } = useTranslation();
  usePageMeta({ title: t('notFound.title'), description: t('notFound.title'), noIndex: true });

  return (
    <div className="flex flex-col items-start gap-3">
      <h1 className="type-title">{t('notFound.title')}</h1>
      <Link to="/" className="underline underline-offset-4">
        {t('notFound.back')}
      </Link>
    </div>
  );
}
