import { MoonIcon, SunIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { setTheme, useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';

/** Sun and moon in one button: the new theme spreads out from it. */
export function ThemeToggle({ className }: { className?: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-lg"
      className={cn('relative overflow-hidden', className)}
      aria-label={t(next === 'dark' ? 'nav.theme.toDark' : 'nav.theme.toLight')}
      onClick={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        setTheme(next, { x: box.left + box.width / 2, y: box.top + box.height / 2 });
      }}
    >
      <SunIcon
        aria-hidden="true"
        className="absolute transition-all duration-500 ease-[var(--ease-bridge)] dark:-translate-y-6 dark:rotate-90 dark:opacity-0"
      />
      <MoonIcon
        aria-hidden="true"
        className="absolute translate-y-6 -rotate-90 opacity-0 transition-all duration-500 ease-[var(--ease-bridge)] dark:translate-y-0 dark:rotate-0 dark:opacity-100"
      />
    </Button>
  );
}
