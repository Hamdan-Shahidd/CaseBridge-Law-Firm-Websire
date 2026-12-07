import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { useFirm } from '@/features/settings/api/settings';
import { legalServiceData, useJsonLd, usePageMeta } from '@/lib/seo';
import { PublicHeader } from '../components/PublicHeader';

type Key = 'about' | 'disclaimer' | 'privacy';

const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi'];

/** Sections of each static page, in order. The text lives in the translation files. */
const SECTIONS = {
  about: ['firm', 'site', 'people'],
  disclaimer: ['advice', 'relationship', 'solicitation', 'accuracy'],
  privacy: ['collect', 'use', 'share', 'cookies', 'choices'],
} as const;

function StaticContent({ page }: { page: Key }) {
  const firm = useFirm();
  const { t } = useTranslation();
  const values = { firm: firm.name, city: firm.city, email: firm.email };

  usePageMeta({
    title: t(`public.${page}.title`),
    description: t(`public.${page}.metaDescription`, values),
  });

  return (
    <div className="flex flex-col gap-8">
      <PublicHeader title={t(`public.${page}.title`)} lead={t(`public.${page}.lead`, values)} />
      {SECTIONS[page].map((section, index) => (
        <section
          key={section}
          className="grid max-w-3xl gap-x-8 gap-y-2 border-b border-foreground/15 pb-8 sm:grid-cols-[3rem_1fr]"
        >
          <span aria-hidden="true" className="font-display text-xl text-muted-foreground italic">
            {ROMAN[index]}.
          </span>
          <h2 className="type-subheading sm:col-start-2">
            {t(`public.${page}.${section}.title` as 'public.about.firm.title')}
          </h2>
          <p className="type-body sm:col-start-2">
            {t(`public.${page}.${section}.body` as 'public.about.firm.body', values)}
          </p>
        </section>
      ))}
    </div>
  );
}

export function AboutPage() {
  const { t } = useTranslation();
  const firm = useFirm();
  useJsonLd(legalServiceData(firm, []));

  return (
    <div className="flex flex-col items-start gap-8">
      <StaticContent page="about" />
      <Button asChild size="lg">
        <Link to="/contact">{t('public.contactOffice')}</Link>
      </Button>
    </div>
  );
}

export const DisclaimerPage = () => <StaticContent page="disclaimer" />;
export const PrivacyPage = () => <StaticContent page="privacy" />;
