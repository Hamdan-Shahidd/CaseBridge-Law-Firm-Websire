/** The firm's reports (G6), as tables: they read on any screen and by any reader. */
import { reportsResponseSchema, type Reports } from '@casebridge/shared';
import { useQuery } from '@tanstack/react-query';
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/content/PageHeader';
import { QueryState } from '@/components/data/QueryState';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { calendarDay } from '@/features/billing/components/dates';
import { Rupees } from '@/features/billing/components/money';
import { apiGet } from '@/lib/api';
import { usePageMeta } from '@/lib/seo';

function Report({ title, head, children }: { title: string; head: string[]; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="type-heading">
        {title}
      </h2>
      <Table aria-labelledby={id}>
        <TableHeader>
          <TableRow>
            {head.map((label) => (
              <TableHead key={label}>{label}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>{children}</TableBody>
      </Table>
    </section>
  );
}

function Row({ cells }: { cells: ReactNode[] }) {
  return (
    <TableRow>
      {cells.map((cell, index) => (
        <TableCell key={index} className="type-figures">
          {cell}
        </TableCell>
      ))}
    </TableRow>
  );
}

const monthName = (month: string, language: string) =>
  new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : language, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00Z`));

function Content({ reports }: { reports: Reports }) {
  const { t, i18n } = useTranslation();
  const { conversion } = reports;
  const percent = conversion.consultations
    ? Math.round((conversion.becameCases / conversion.consultations) * 100)
    : 0;

  return (
    <div className="flex flex-col gap-10">
      <section className="flex max-w-prose flex-col gap-3">
        <h2 className="type-heading">{t('reports.conversion')}</h2>
        <p>
          {conversion.consultations
            ? t('reports.conversionText', {
                cases: conversion.becameCases,
                total: conversion.consultations,
                percent,
              })
            : t('reports.noConsultations')}
        </p>
      </section>
      <Report title={t('reports.cases')} head={[t('reports.status'), t('reports.count')]}>
        {reports.casesByStatus.map((row) => (
          <Row key={row.status} cells={[t(`cases.status.${row.status}`), row.count]} />
        ))}
      </Report>
      <Report
        title={t('reports.workload')}
        head={[
          t('reports.lawyer'),
          t('reports.openCases'),
          t('reports.upcoming'),
          t('reports.openTasks'),
          t('reports.overdueTasks'),
          t('reports.hours'),
        ]}
      >
        {reports.workload.map((row) => (
          <Row
            key={row.lawyerId}
            cells={[
              <bdi key="name">{row.name}</bdi>,
              row.openCases,
              row.upcomingHearings,
              row.openTasks,
              row.overdueTasks,
              (row.minutes / 60).toFixed(1),
            ]}
          />
        ))}
      </Report>
      <Report
        title={t('reports.revenue')}
        head={[
          t('reports.month'),
          t('reports.received'),
          t('reports.refunded'),
          t('reports.demoPart'),
        ]}
      >
        {[...reports.revenueByMonth].reverse().map((row) => (
          <Row
            key={row.month}
            cells={[
              monthName(row.month, i18n.language),
              <Rupees key="in" paisa={row.received} />,
              <Rupees key="out" paisa={row.refunded} />,
              <Rupees key="demo" paisa={row.demo} />,
            ]}
          />
        ))}
      </Report>
      <Report title={t('reports.hearings')} head={[t('reports.week'), t('reports.hearingCount')]}>
        {reports.hearingsByWeek.map((row) => (
          <Row key={row.weekStart} cells={[calendarDay(row.weekStart, i18n.language), row.count]} />
        ))}
      </Report>
    </div>
  );
}

export function ReportsPage() {
  const { t } = useTranslation();
  const reports = useQuery({
    queryKey: ['reports'],
    queryFn: async () => (await apiGet('/api/v1/reports', reportsResponseSchema)).reports,
  });
  usePageMeta({ title: t('reports.title'), description: t('reports.lead'), noIndex: true });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('reports.title')} lead={t('reports.lead')} />
      <QueryState
        query={reports}
        loadingLabel={t('reports.loading')}
        errorMessage={t('reports.loadFailed')}
      >
        {(data) => <Content reports={data} />}
      </QueryState>
    </div>
  );
}
