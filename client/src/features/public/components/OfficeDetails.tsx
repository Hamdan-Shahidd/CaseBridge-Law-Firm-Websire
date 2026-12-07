import { useTranslation } from 'react-i18next';
import { useFirm } from '@/features/settings/api/settings';

/** How to reach the office, and when it is open, as the Admin has entered them. */
export function OfficeDetails() {
  const { t } = useTranslation();
  const firm = useFirm();

  return (
    <div className="flex flex-col gap-3">
      <p className="type-body">
        {t('public.contact.officeLine', { city: firm.city })}{' '}
        <a href={`mailto:${firm.email}`} className="text-primary underline underline-offset-4">
          <bdi>{firm.email}</bdi>
        </a>
      </p>
      {firm.phone && (
        <p className="type-body">
          <a
            href={`tel:${firm.phone.replace(/[^+0-9]/g, '')}`}
            className="inline-block py-1 text-primary underline underline-offset-4"
          >
            <bdi dir="ltr">{firm.phone}</bdi>
          </a>
        </p>
      )}
      {firm.address && (
        <address className="type-body whitespace-pre-line not-italic" dir="auto">
          {firm.address}
        </address>
      )}
      {firm.officeHours.length > 0 && (
        <section aria-labelledby="office-hours">
          <h2 id="office-hours" className="type-subheading">
            {t('settings.hours')}
          </h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 type-body">
            {firm.officeHours.map((day) => (
              <div key={day.day} className="contents">
                <dt>{t(`settings.days.${day.day as 1}`)}</dt>
                <dd className="type-figures">
                  <bdi dir="ltr">
                    {day.open} – {day.close}
                  </bdi>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}
