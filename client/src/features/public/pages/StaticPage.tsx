import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { FIRM } from '@/config/firm';
import { legalServiceData, useJsonLd, usePageMeta } from '@/lib/seo';
import { PageHeader } from '@/components/content/PageHeader';

type Key = 'about' | 'disclaimer' | 'privacy';

/** Sections of each static page, in order. The text lives in the translation files. */
const SECTIONS = {
  about: ['firm', 'site', 'people'],
  disclaimer: ['advice', 'relationship', 'solicitation', 'accuracy'],
  privacy: ['collect', 'use', 'share', 'cookies', 'choices'],
} as const;

function StaticContent({ page }: { page: Key }) {
  const { t } = useTranslation();
  const values = { firm: FIRM.name, city: FIRM.city, email: FIRM.email };

  usePageMeta({
    title: t(`public.${page}.title`),
    description: t(`public.${page}.metaDescription`, values),
  });

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t(`public.${page}.title`)} lead={t(`public.${page}.lead`, values)} />
      {SECTIONS[page].map((section) => (
        <section key={section} className="flex max-w-prose flex-col gap-2">
          <h2 className="type-subheading">
            {t(`public.${page}.${section}.title` as 'public.about.firm.title')}
          </h2>
          <p className="type-body">
            {t(`public.${page}.${section}.body` as 'public.about.firm.body', values)}
          </p>
        </section>
      ))}
    </div>
  );
}

export function AboutPage() {
  const { t } = useTranslation();
  useJsonLd(legalServiceData([]));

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
