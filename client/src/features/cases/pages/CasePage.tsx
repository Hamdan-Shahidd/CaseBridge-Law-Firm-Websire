import { can, type CaseDetail } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router';
import { PageHeader } from '@/components/content/PageHeader';
import { QueryState } from '@/components/data/QueryState';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/features/auth/auth-context';
import { BillingTab } from '@/features/billing/components/BillingTab';
import { DraftsTab } from '@/features/drafts/components/DraftsTab';
import { TasksTab } from '@/features/tasks/components/TasksTab';
import { ChecklistTab } from '@/features/checklist/components/ChecklistTab';
import { HearingsTab } from '@/features/hearings/components/HearingsTab';
import { MessagesTab } from '@/features/messages/components/MessagesTab';
import { usePageMeta } from '@/lib/seo';
import { useCase } from '../api/cases';
import { CaseStatusBadge } from '../components/CaseStatusBadge';
import { DocumentsTab } from '../components/DocumentsTab';
import { NotesTab } from '../components/NotesTab';
import { OverviewTab } from '../components/OverviewTab';
import { TimelineTab } from '../components/TimelineTab';

const TABS = [
  'overview',
  'hearings',
  'timeline',
  'documents',
  'checklist',
  'messages',
  'notes',
  'tasks',
  'billing',
  'drafts',
] as const;

function CaseView({ record }: { record: CaseDetail }) {
  const { t } = useTranslation();
  const [search, setSearch] = useSearchParams();
  const auth = useAuth();
  const mayDraft = auth.status === 'authenticated' && can(auth.user.role, 'ai.drafts');
  const tabs = TABS.filter((name) => name !== 'drafts' || mayDraft);
  const tab = tabs.find((name) => name === search.get('tab')) ?? 'overview';

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={record.title}>
        <div className="flex flex-wrap items-center gap-2">
          <bdi className="type-figures text-muted-foreground">{record.caseNumber}</bdi>
          <CaseStatusBadge status={record.status} />
          {!record.isActive && <Badge variant="destructive">{t('cases.deactivatedBadge')}</Badge>}
        </div>
      </PageHeader>
      {!record.isActive && (
        <Alert variant="warning" role="status" className="max-w-prose">
          <AlertDescription>{t('cases.deactivatedNote')}</AlertDescription>
        </Alert>
      )}
      {/* Only the open tab is mounted, so a view is recorded only for what was looked at. */}
      <Tabs
        value={tab}
        onValueChange={(next) => setSearch({ tab: next }, { replace: true })}
        className="gap-5"
      >
        <TabsList className="max-w-full flex-wrap justify-start group-data-horizontal/tabs:h-auto">
          {tabs.map((name) => (
            <TabsTrigger key={name} value={name} className="h-8 flex-none px-3">
              {t(`cases.tabs.${name}`)}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="overview">
          <OverviewTab record={record} />
        </TabsContent>
        <TabsContent value="hearings">
          <HearingsTab record={record} />
        </TabsContent>
        <TabsContent value="timeline">
          <TimelineTab record={record} />
        </TabsContent>
        <TabsContent value="documents">
          <DocumentsTab record={record} />
        </TabsContent>
        <TabsContent value="checklist">
          <ChecklistTab record={record} />
        </TabsContent>
        <TabsContent value="messages">
          <MessagesTab record={record} />
        </TabsContent>
        <TabsContent value="notes">
          <NotesTab record={record} />
        </TabsContent>
        <TabsContent value="tasks">
          <TasksTab record={record} />
        </TabsContent>
        <TabsContent value="billing">
          <BillingTab record={record} />
        </TabsContent>
        {mayDraft && (
          <TabsContent value="drafts">
            <DraftsTab record={record} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

export function CasePage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const record = useCase(id);
  usePageMeta({
    title: record.data?.caseNumber ?? t('cases.case'),
    description: t('cases.lead'),
    noIndex: true,
  });
  const status = record.error instanceof ApiError ? record.error.status : 0;
  const message =
    status === 403
      ? 'cases.noAccess'
      : status === 404 || status === 400
        ? 'cases.notFound'
        : 'cases.loadFailed';

  return (
    <div className="flex flex-col gap-6">
      <Link to="/app/cases" className="self-start text-primary underline underline-offset-4">
        {t('cases.back')}
      </Link>
      <QueryState query={record} loadingLabel={t('cases.loading')} errorMessage={t(message)}>
        {(data) => <CaseView key={data.id} record={data} />}
      </QueryState>
    </div>
  );
}
