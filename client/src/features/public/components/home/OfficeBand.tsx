import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Emblem } from '@/components/brand/Emblem';
import { Button } from '@/components/ui/button';
import { useFirm } from '@/features/settings/api/settings';
import { useReveal } from '@/lib/motion';

/** Where the office is and when it is open, set on Dark Grey, with the ways to get in touch. */
export function OfficeBand() {
  const { t } = useTranslation();
  const firm = useFirm();
  const reveal = useReveal<HTMLDivElement>();

  return (
    <section
      aria-labelledby="office-title"
      className="dark relative isolate overflow-hidden bg-background text-foreground"
    >
      <Emblem className="absolute -end-24 -bottom-24 -z-10 w-[28rem] text-metal opacity-[0.07]" />
      <div
        {...reveal}
        className="mx-auto grid w-full max-w-6xl gap-14 px-4 py-24 sm:px-6 sm:py-32 lg:grid-cols-[1.2fr_1fr]"
      >
        <div className="flex flex-col items-start gap-6">
          <p className="type-label text-muted-foreground">{t('public.home.officeLabel')}</p>
          <h2 id="office-title" className="type-title max-w-[14ch]">
            {t('public.home.officeTitle')}
          </h2>
          <p className="type-lead max-w-[40ch] text-foreground/75">{t('public.home.officeLead')}</p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Button asChild size="lg" className="px-6">
              <Link to="/book">{t('public.bookConsultation')}</Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="px-6">
              <Link to="/contact">{t('public.contactOffice')}</Link>
            </Button>
          </div>
        </div>
        <dl className="grid content-start gap-8 sm:grid-cols-2 lg:grid-cols-1">
          <div className="flex flex-col gap-2 border-t border-border pt-4">
            <dt className="type-label text-muted-foreground">{t('footer.office')}</dt>
            <dd className="font-display text-2xl">{firm.city}</dd>
            {firm.address && (
              <dd className="type-small whitespace-pre-line text-foreground/75" dir="auto">
                {firm.address}
              </dd>
            )}
            <dd className="type-small">
              <a href={`mailto:${firm.email}`} className="link-sweep">
                <bdi>{firm.email}</bdi>
              </a>
            </dd>
            {firm.phone && (
              <dd className="type-small">
                <a href={`tel:${firm.phone.replace(/[^+0-9]/g, '')}`} className="link-sweep">
                  <bdi dir="ltr">{firm.phone}</bdi>
                </a>
              </dd>
            )}
          </div>
          {firm.officeHours.length > 0 && (
            <div className="flex flex-col gap-2 border-t border-border pt-4">
              <dt className="type-label text-muted-foreground">{t('public.home.hoursTitle')}</dt>
              {firm.officeHours.map((day) => (
                <dd key={day.day} className="flex justify-between gap-6 type-small">
                  <span>{t(`settings.days.${day.day as 1}`)}</span>
                  <bdi dir="ltr" className="type-figures text-foreground/75">
                    {day.open} – {day.close}
                  </bdi>
                </dd>
              ))}
            </div>
          )}
        </dl>
      </div>
    </section>
  );
}
