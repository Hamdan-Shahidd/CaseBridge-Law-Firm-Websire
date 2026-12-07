import type { CaseSummary } from '@casebridge/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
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
import { useAuth } from '@/features/auth/auth-context';
import { usePageMeta } from '@/lib/seo';
import { CASES_PER_PAGE, useCaseFilters, useCases, type CaseListFilters } from '../api/cases';
import { CaseFilterBar } from '../components/CaseFilterBar';
import { CaseStatusBadge } from '../components/CaseStatusBadge';

const EVERY: CaseListFilters = {
  status: '',
  court: '',
  lawyerId: '',
  clientId: '',
  q: '',
  deactivated: false,
  page: 1,
};

const namesOf = (people: { name: string }[]) =>
  people.map((person, index) => (
    <span key={`${index}-${person.name}`} className="block" dir="auto">
      {person.name}
    </span>
  ));

function CaseTable({ cases }: { cases: CaseSummary[] }) {
  const { t } = useTranslation();
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t('cases.case')}</TableHead>
          <TableHead>{t('cases.fields.status')}</TableHead>
          <TableHead>{t('intakes.client')}</TableHead>
          <TableHead>{t('intakes.court')}</TableHead>
          <TableHead>{t('cases.lawyers')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {cases.map((record) => (
          <TableRow key={record.id}>
            <TableCell className="min-w-44 whitespace-normal">
              <Link
                to={`/app/cases/${record.id}`}
                className="text-primary underline underline-offset-4"
                dir="auto"
              >
                {record.title}
              </Link>
              <span className="block type-caption text-muted-foreground">
                <bdi>{record.caseNumber}</bdi>
                {record.courtCaseNumber && (
                  <>
                    {' · '}
                    <bdi>{record.courtCaseNumber}</bdi>
                  </>
                )}
              </span>
            </TableCell>
            <TableCell>
              <CaseStatusBadge status={record.status} />
            </TableCell>
            <TableCell>{namesOf(record.clients)}</TableCell>
            <TableCell className="min-w-32 whitespace-normal" dir="auto">
              {record.court ?? t('cases.notRecorded')}
            </TableCell>
            <TableCell>{namesOf(record.lawyers)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function CasesPage() {
  const { t } = useTranslation();
  const auth = useAuth();
  const [filters, setFilters] = useState(EVERY);
  const cases = useCases(filters);
  const choices = useCaseFilters();
  const lawyer = auth.status === 'authenticated' && auth.user.role === 'lawyer';
  const lead = t(lawyer ? 'cases.leadLawyer' : 'cases.lead');
  usePageMeta({ title: t('cases.title'), description: lead, noIndex: true });
  const filtered = Object.entries(filters).some(
    ([name, value]) => name !== 'page' && Boolean(value),
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('cases.title')} lead={lead} />
      <CaseFilterBar
        filters={filters}
        choices={choices.data ?? { courts: [], lawyers: [], clients: [] }}
        onChange={(changes) => setFilters({ ...filters, ...changes, page: 1 })}
      />
      <QueryState
        query={cases}
        loadingLabel={t('cases.loading')}
        errorMessage={t('cases.loadFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('cases.emptyTitle'),
          description: t(filtered ? 'cases.noMatch' : 'cases.emptyBody'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-4">
            <p role="status" className="type-small text-muted-foreground">
              {t('cases.count', { count: data.total })}
            </p>
            <CaseTable cases={data.items} />
            <Pagination
              page={data.page}
              total={data.total}
              limit={CASES_PER_PAGE}
              onChange={(page) => setFilters({ ...filters, page })}
            />
          </div>
        )}
      </QueryState>
    </div>
  );
}
