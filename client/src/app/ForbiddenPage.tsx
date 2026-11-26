import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useAuth } from '@/features/auth/auth-context';
import { homePathFor } from '@/features/auth/navigation';

/** Shown when a signed-in user opens a page their role can't use. */
export function ForbiddenPage() {
  const { t } = useTranslation();
  const auth = useAuth();
  const home = auth.status === 'authenticated' ? homePathFor(auth.user.role) : '/';

  return (
    <div className="flex flex-col items-start gap-3">
      <h1 className="text-2xl font-semibold">{t('forbidden.title')}</h1>
      <p className="text-muted-foreground">{t('forbidden.body')}</p>
      <Link to={home} className="underline underline-offset-4">
        {t('forbidden.home')}
      </Link>
    </div>
  );
}
