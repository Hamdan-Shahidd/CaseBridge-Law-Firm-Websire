import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/content/PageHeader';
import { LinkRow } from '@/features/portal/components/LinkRow';
import { usePageMeta } from '@/lib/seo';

const AREAS = [
  ['users', '/app/admin/users'],
  ['settings', '/app/admin/settings'],
  ['practiceAreas', '/app/admin/practice-areas'],
  ['lawyers', '/app/admin/lawyers'],
  ['articles', '/app/articles'],
  ['faqs', '/app/admin/faqs'],
  ['payments', '/app/admin/payments'],
  ['templates', '/app/admin/email-templates'],
  ['delivery', '/app/admin/delivery'],
  ['activity', '/app/admin/activity'],
] as const;

export function AdminHomePage() {
  const { t } = useTranslation();
  usePageMeta({ title: t('admin.title'), description: t('admin.lead'), noIndex: true });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('admin.title')} lead={t('admin.lead')} />
      <ul className="flex max-w-prose flex-col divide-y rounded-xl border bg-card">
        {AREAS.map(([key, to]) => (
          <LinkRow
            key={key}
            to={to}
            title={t(`admin.${key}.title`)}
            detail={t(`admin.${key}.body`)}
          />
        ))}
      </ul>
    </div>
  );
}
