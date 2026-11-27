import type { PublicLawyer } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { NotFoundPage } from '@/app/NotFoundPage';
import { Prose } from '@/components/content/Prose';
import { QueryState } from '@/components/data/QueryState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';
import { useLocalizedName } from '@/lib/localize';
import { usePageMeta } from '@/lib/seo';
import { useLawyer } from '../api/content';
import { summarize } from '../text';

function Facts({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <h2 className="type-subheading">{title}</h2>
      <ul className="flex flex-col gap-1 type-body">
        {items.map((item) => (
          <li key={item} dir="auto">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Profile({ lawyer }: { lawyer: PublicLawyer }) {
  const { t } = useTranslation();
  const localize = useLocalizedName();
  const areas = lawyer.practiceAreas.map((area) => localize(area.name)).join(', ');
  usePageMeta({
    title: lawyer.name,
    description: summarize(
      areas
        ? t('lawyers.profileDescription', { name: lawyer.name, areas, city: lawyer.city })
        : t('lawyers.profileDescriptionNoAreas', { name: lawyer.name, city: lawyer.city }),
    ),
  });

  return (
    <article className="flex flex-col gap-8">
      <header className="flex flex-col items-start gap-3">
        <h1 className="type-title" dir="auto">
          {lawyer.name}
        </h1>
        <p className="type-lead text-muted-foreground">{lawyer.city}</p>
        {lawyer.practiceAreas.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label={t('lawyers.areas')}>
            {lawyer.practiceAreas.map((area) => (
              <li key={area.slug}>
                <Badge variant="secondary" asChild>
                  <Link to={`/practice-areas/${area.slug}`}>{localize(area.name)}</Link>
                </Badge>
              </li>
            ))}
          </ul>
        )}
        <Button asChild size="lg">
          <Link to={`/contact?lawyer=${lawyer.slug}`}>{t('public.bookConsultation')}</Link>
        </Button>
      </header>

      {lawyer.photoUrl && (
        <img
          src={lawyer.photoUrl}
          alt={t('lawyers.photoAlt', { name: lawyer.name })}
          className="size-40 rounded-xl border object-cover"
        />
      )}
      {lawyer.bio && <Prose text={lawyer.bio} />}

      <div className="grid gap-6 sm:grid-cols-3">
        <Facts title={t('lawyers.courts')} items={lawyer.courts} />
        <Facts title={t('lawyers.education')} items={lawyer.education} />
        <Facts title={t('lawyers.languages')} items={lawyer.languages} />
      </div>
    </article>
  );
}

export function LawyerPage() {
  const { t } = useTranslation();
  const { slug = '' } = useParams();
  const lawyer = useLawyer(slug);

  if (lawyer.error instanceof ApiError && lawyer.error.status === 404) return <NotFoundPage />;

  return (
    <QueryState
      query={lawyer}
      loadingLabel={t('lawyers.loading')}
      errorMessage={t('lawyers.loadFailed')}
    >
      {(data) => <Profile lawyer={data} />}
    </QueryState>
  );
}
