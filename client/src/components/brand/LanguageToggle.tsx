import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-context';
import { useSaveLanguage } from '@/features/auth/api/auth';
import { setLanguage } from '@/i18n/language';
import { cn } from '@/lib/utils';

/**
 * The Urdu button: one press turns the whole app into Urdu, right to left, and the same button
 * turns it back. It is labelled in the language it switches to, in that language's own script.
 * Signed in, the choice is also saved to the account, so emails follow it.
 */
export function LanguageToggle({ className }: { className?: string }) {
  const { i18n } = useTranslation();
  const auth = useAuth();
  const save = useSaveLanguage();
  const next = i18n.language === 'ur' ? 'en' : 'ur';

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      lang={next}
      dir={next === 'ur' ? 'rtl' : 'ltr'}
      aria-label={next === 'ur' ? 'اردو میں دیکھیں' : 'View in English'}
      className={cn('h-9 shrink-0 px-3 font-semibold', className)}
      onClick={() => {
        void setLanguage(next);
        if (auth.status === 'authenticated') save.mutate({ language: next });
      }}
    >
      {next === 'ur' ? 'اردو' : 'English'}
    </Button>
  );
}
