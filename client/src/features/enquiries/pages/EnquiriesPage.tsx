import {
  can,
  ENQUIRY_STATUSES,
  ENQUIRY_TYPES,
  type Enquiry,
  type EnquiryStatus,
  type EnquiryType,
} from '@casebridge/shared';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { PageHeader } from '@/components/content/PageHeader';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { useApiErrorMessage } from '@/components/form/errors';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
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
import { useAuth } from '@/features/auth/auth-context';
import { formatDateTime } from '@/lib/dates';
import { usePageMeta } from '@/lib/seo';
import {
  ENQUIRIES_PER_PAGE,
  useEnquiries,
  useEnquiry,
  useSetEnquiryStatus,
  type EnquiryFilters,
} from '../api/enquiries';

function StatusBadge({ status }: { status: EnquiryStatus }) {
  const { t } = useTranslation();
  const variant = status === 'new' ? 'info' : status === 'in_progress' ? 'warning' : 'outline';
  return <Badge variant={variant}>{t(`enquiries.status.${status}`)}</Badge>;
}

function Detail({ enquiry }: { enquiry: Enquiry }) {
  const { t, i18n } = useTranslation();
  const auth = useAuth();
  const errorMessage = useApiErrorMessage();
  const setStatus = useSetEnquiryStatus(enquiry.id);
  const statusId = useId();
  const mayUpdate = auth.status === 'authenticated' && can(auth.user.role, 'enquiries.update');

  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        <dt className="text-muted-foreground">{t('enquiries.type')}</dt>
        <dd>{t(`enquiryTypes.${enquiry.type}`)}</dd>
        <dt className="text-muted-foreground">{t('public.contact.email')}</dt>
        <dd className="break-all">
          <a href={`mailto:${enquiry.email}`} className="text-primary underline underline-offset-4">
            <bdi>{enquiry.email}</bdi>
          </a>
        </dd>
        {enquiry.phone && (
          <>
            <dt className="text-muted-foreground">{t('public.contact.phone')}</dt>
            <dd>
              <bdi dir="ltr">{enquiry.phone}</bdi>
            </dd>
          </>
        )}
        <dt className="text-muted-foreground">{t('enquiries.received')}</dt>
        <dd>{formatDateTime(enquiry.createdAt, i18n.language)}</dd>
      </dl>
      <p className="type-body whitespace-pre-line wrap-anywhere" dir="auto">
        {enquiry.message}
      </p>
      <Button asChild variant="outline" className="self-start">
        <Link to={`/app/intakes/new?enquiry=${enquiry.id}`}>{t('intakes.start')}</Link>
      </Button>
      {mayUpdate ? (
        <Field>
          <FieldLabel htmlFor={statusId}>{t('users.columns.status')}</FieldLabel>
          <NativeSelect
            id={statusId}
            className="w-full"
            value={enquiry.status}
            disabled={setStatus.isPending}
            onChange={(event) =>
              setStatus.mutate(event.target.value as EnquiryStatus, {
                onSuccess: () => toast.success(t('enquiries.statusSaved')),
                onError: (error) => toast.error(errorMessage(error)),
              })
            }
          >
            {ENQUIRY_STATUSES.map((status) => (
              <NativeSelectOption key={status} value={status}>
                {t(`enquiries.status.${status}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      ) : (
        <p className="flex items-center gap-2">
          <StatusBadge status={enquiry.status} />
        </p>
      )}
    </div>
  );
}

/** Loads the enquiry only once its dialog is open, so only opened enquiries are recorded. */
function LoadedDetail({ id }: { id: string }) {
  const { t } = useTranslation();
  const enquiry = useEnquiry(id);
  return (
    <QueryState
      query={enquiry}
      loadingLabel={t('enquiries.loading')}
      errorMessage={t('enquiries.loadFailed')}
    >
      {(data) => <Detail enquiry={data} />}
    </QueryState>
  );
}

function EnquiryDialog({ enquiry }: { enquiry: Enquiry }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" aria-label={t('enquiries.openFrom', enquiry)}>
          {t('enquiries.open')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle dir="auto">{t('enquiries.from', { name: enquiry.name })}</DialogTitle>
          <DialogDescription>{t('enquiries.detailDescription')}</DialogDescription>
        </DialogHeader>
        <LoadedDetail id={enquiry.id} />
      </DialogContent>
    </Dialog>
  );
}

export function EnquiriesPage() {
  const { t, i18n } = useTranslation();
  const [filters, setFilters] = useState<EnquiryFilters>({ status: '', type: '', page: 1 });
  const enquiries = useEnquiries(filters);
  const statusId = useId();
  const typeId = useId();
  usePageMeta({ title: t('enquiries.title'), description: t('enquiries.lead'), noIndex: true });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('enquiries.title')} lead={t('enquiries.lead')} />

      <div className="flex flex-col gap-4 sm:flex-row">
        <Field className="sm:w-56">
          <FieldLabel htmlFor={statusId}>{t('users.columns.status')}</FieldLabel>
          <NativeSelect
            id={statusId}
            className="w-full"
            value={filters.status}
            onChange={(event) =>
              setFilters({
                ...filters,
                status: event.target.value as EnquiryFilters['status'],
                page: 1,
              })
            }
          >
            <NativeSelectOption value="">{t('enquiries.anyStatus')}</NativeSelectOption>
            {ENQUIRY_STATUSES.map((status) => (
              <NativeSelectOption key={status} value={status}>
                {t(`enquiries.status.${status}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Field className="sm:w-56">
          <FieldLabel htmlFor={typeId}>{t('enquiries.type')}</FieldLabel>
          <NativeSelect
            id={typeId}
            className="w-full"
            value={filters.type}
            onChange={(event) =>
              setFilters({ ...filters, type: event.target.value as EnquiryType | '', page: 1 })
            }
          >
            <NativeSelectOption value="">{t('enquiries.anyType')}</NativeSelectOption>
            {ENQUIRY_TYPES.map((type) => (
              <NativeSelectOption key={type} value={type}>
                {t(`enquiryTypes.${type}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      </div>

      <QueryState
        query={enquiries}
        loadingLabel={t('enquiries.loading')}
        errorMessage={t('enquiries.loadFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('enquiries.emptyTitle'),
          description:
            filters.status || filters.type ? t('enquiries.noMatch') : t('enquiries.empty'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('users.columns.name')}</TableHead>
                  <TableHead>{t('enquiries.type')}</TableHead>
                  <TableHead>{t('users.columns.status')}</TableHead>
                  <TableHead>{t('enquiries.received')}</TableHead>
                  <TableHead>{t('users.columns.actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((enquiry) => (
                  <TableRow key={enquiry.id}>
                    <TableCell dir="auto">{enquiry.name}</TableCell>
                    <TableCell>{t(`enquiryTypes.${enquiry.type}`)}</TableCell>
                    <TableCell>
                      <StatusBadge status={enquiry.status} />
                    </TableCell>
                    <TableCell>{formatDateTime(enquiry.createdAt, i18n.language)}</TableCell>
                    <TableCell>
                      <EnquiryDialog enquiry={enquiry} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pagination
              page={data.page}
              total={data.total}
              limit={ENQUIRIES_PER_PAGE}
              onChange={(page) => setFilters({ ...filters, page })}
            />
          </div>
        )}
      </QueryState>
    </div>
  );
}
