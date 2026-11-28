import { INTAKE_STATUSES, type IntakeStatus } from '@casebridge/shared';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { PageHeader } from '@/components/content/PageHeader';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { Field, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatDate } from '@/lib/dates';
import { usePageMeta } from '@/lib/seo';
import { INTAKES_PER_PAGE, useIntakes } from '../api/intakes';
import { IntakeStatusBadge } from '../components/IntakeStatusBadge';

export function IntakesPage() {
  const { t, i18n } = useTranslation();
  const statusId = useId();
  const [filters, setFilters] = useState<{ status: IntakeStatus | ''; page: number }>({
    status: '',
    page: 1,
  });
  const intakes = useIntakes(filters);
  usePageMeta({ title: t('intakes.title'), description: t('intakes.lead'), noIndex: true });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('intakes.title')} lead={t('intakes.lead')} />
      <Field className="sm:w-64">
        <FieldLabel htmlFor={statusId}>{t('users.columns.status')}</FieldLabel>
        <NativeSelect
          id={statusId}
          className="w-full"
          value={filters.status}
          onChange={(event) =>
            setFilters({ status: event.target.value as IntakeStatus | '', page: 1 })
          }
        >
          <NativeSelectOption value="">{t('enquiries.anyStatus')}</NativeSelectOption>
          {INTAKE_STATUSES.map((status) => (
            <NativeSelectOption key={status} value={status}>
              {t(`intakes.status.${status}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>

      <QueryState
        query={intakes}
        loadingLabel={t('intakes.loading')}
        errorMessage={t('intakes.loadFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('intakes.emptyTitle'),
          description: filters.status ? t('intakes.noMatch') : t('intakes.needsSource'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('intakes.client')}</TableHead>
                  <TableHead>{t('users.columns.status')}</TableHead>
                  <TableHead>{t('intakes.caseType')}</TableHead>
                  <TableHead>{t('intakes.startedBy')}</TableHead>
                  <TableHead>{t('intakes.started')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((intake) => (
                  <TableRow key={intake.id}>
                    <TableCell className="min-w-36 whitespace-normal" dir="auto">
                      <Link
                        to={`/app/intakes/${intake.id}`}
                        className="text-primary underline underline-offset-4"
                      >
                        {intake.clientName}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <IntakeStatusBadge status={intake.status} />
                    </TableCell>
                    <TableCell>{t(`enquiryTypes.${intake.caseType}`)}</TableCell>
                    <TableCell dir="auto">{intake.createdByName}</TableCell>
                    <TableCell>{formatDate(intake.createdAt, i18n.language)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pagination
              page={data.page}
              total={data.total}
              limit={INTAKES_PER_PAGE}
              onChange={(page) => setFilters({ ...filters, page })}
            />
          </div>
        )}
      </QueryState>
    </div>
  );
}
