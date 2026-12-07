import type { AuditEntryView } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { PageHeader } from '@/components/content/PageHeader';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatDateTime } from '@/lib/dates';
import { usePageMeta } from '@/lib/seo';
import { LOG_PER_PAGE, useAuditLog, type AuditFilterValues } from '../api/admin';
import { AuditFilters } from '../components/AuditFilters';
import { useAuditWords } from '../words';

const NAMES = ['userId', 'entity', 'action', 'from', 'to', 'caseNumber'] as const;
const COLUMNS = ['when', 'who', 'what', 'record', 'ip'] as const;

function Entry({ entry }: { entry: AuditEntryView }) {
  const { t, i18n } = useTranslation();
  const words = useAuditWords();

  return (
    <TableRow>
      <TableCell className="whitespace-nowrap">{formatDateTime(entry.at, i18n.language)}</TableCell>
      <TableCell>
        {entry.user ? (
          <>
            <bdi>{entry.user.name}</bdi>
            <span className="block type-caption text-muted-foreground">
              {t(`roles.${entry.user.role}`)}
            </span>
          </>
        ) : (
          t('audit.signedOut')
        )}
      </TableCell>
      <TableCell>
        {words.action(entry.action)}
        {entry.via === 'portal' && (
          <span className="block type-caption text-muted-foreground">{t('audit.viaPortal')}</span>
        )}
      </TableCell>
      <TableCell className="min-w-48 whitespace-normal">
        <span className="type-caption text-muted-foreground">{words.entity(entry.entity)}</span>
        {entry.record && <bdi className="block wrap-anywhere">{entry.record}</bdi>}
        {entry.caseNumber && (
          <span className="block type-caption">
            {t('audit.inCase', { caseNumber: entry.caseNumber })}
          </span>
        )}
      </TableCell>
      <TableCell dir="ltr" className="type-caption">
        {entry.ip}
      </TableCell>
    </TableRow>
  );
}

export function ActivityPage() {
  const { t } = useTranslation();
  const [search, setSearch] = useSearchParams();
  usePageMeta({ title: t('audit.title'), description: t('audit.lead'), noIndex: true });
  const values = Object.fromEntries(
    NAMES.map((name) => [name, search.get(name) ?? '']),
  ) as unknown as AuditFilterValues;
  const page = Number(search.get('page')) || 1;
  const log = useAuditLog(values, page);

  const show = (filters: Partial<AuditFilterValues>, at = 1) => {
    const next = new URLSearchParams();
    for (const [name, value] of Object.entries(filters)) {
      if (typeof value === 'string' && value) next.set(name, value);
    }
    if (at > 1) next.set('page', String(at));
    setSearch(next, { replace: true });
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('audit.title')} lead={t('audit.lead')} />
      <AuditFilters key={NAMES.map((n) => values[n]).join('|')} values={values} apply={show} />
      <QueryState
        query={log}
        loadingLabel={t('audit.loading')}
        errorMessage={t('audit.loadFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('audit.empty'),
          description: t('audit.lead'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-4">
            {/* The table scrolls inside its own box on a phone, not the whole page. */}
            <div className="overflow-x-auto rounded-xl border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    {COLUMNS.map((column) => (
                      <TableHead key={column}>{t(`audit.columns.${column}`)}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.items.map((entry) => (
                    <Entry key={entry.id} entry={entry} />
                  ))}
                </TableBody>
              </Table>
            </div>
            <Pagination
              page={data.page}
              total={data.total}
              limit={LOG_PER_PAGE}
              onChange={(next) => show(values, next)}
            />
          </div>
        )}
      </QueryState>
    </div>
  );
}
