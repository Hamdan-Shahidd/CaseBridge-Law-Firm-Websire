import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { useSignOut } from '../api/auth';
import { useAuth } from '../auth-context';
import { homePathFor } from '../navigation';

/** Header corner: "Sign in" for visitors; name, dashboard link and "Sign out" for users. */
export function AccountMenu() {
  const { t } = useTranslation();
  const auth = useAuth();
  const signOut = useSignOut();

  if (auth.status !== 'authenticated') {
    return (
      <Link to="/login" className="py-2 text-sm whitespace-nowrap underline underline-offset-4">
        {t('nav.signIn')}
      </Link>
    );
  }

  return (
    <nav aria-label={t('nav.account')} className="flex items-center gap-3 text-sm">
      <span className="hidden text-muted-foreground sm:inline">
        {t('nav.signedInAs', { name: auth.user.name, role: t(`roles.${auth.user.role}`) })}
      </span>
      <Link to={homePathFor(auth.user.role)} className="py-2 underline underline-offset-4">
        {/* "Dashboard" is the firm's word, and too long for a client's phone header. */}
        {t(auth.user.role === 'client' ? 'nav.home' : 'nav.dashboard')}
      </Link>
      <Button
        variant="outline"
        size="sm"
        disabled={signOut.isPending}
        onClick={() => signOut.mutate()}
      >
        {signOut.isPending ? t('nav.signingOut') : t('nav.signOut')}
      </Button>
    </nav>
  );
}
