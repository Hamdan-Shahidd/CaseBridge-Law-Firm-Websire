import { can, type Consultation } from '@casebridge/shared';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { PageHeader } from '@/components/content/PageHeader';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { useApiErrorMessage } from '@/components/form/errors';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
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
import { formatDateTime, todayInPakistan } from '@/lib/dates';
import { usePageMeta } from '@/lib/seo';
import {
  CONSULTATIONS_PER_PAGE,
  useCancelConsultation,
  useConsultation,
  useConsultations,
  type ConsultationFilters,
} from '../api/team';
import { BookingSummary } from '../components/BookingSummary';
import { ConsultationStatusBadge } from '../components/ConsultationStatusBadge';

function Detail({ consultation }: { consultation: Consultation }) {
  const { t } = useTranslation();
  const auth = useAuth();
  const errorMessage = useApiErrorMessage();
  const cancel = useCancelConsultation(consultation.id);
  const [openedAt] = useState(() => Date.now());
  const mayTakeIn = auth.status === 'authenticated' && can(auth.user.role, 'intakes.manage');
  const mayCancel =
    auth.status === 'authenticated' &&
    can(auth.user.role, 'consultations.manage') &&
    consultation.status === 'confirmed' &&
    Date.parse(consultation.start) > openedAt;

  return (
    <div className="flex flex-col gap-4">
      <p className="flex items-center gap-2">
        <ConsultationStatusBadge consultation={consultation} />
      </p>
      <BookingSummary
        lawyerName={consultation.lawyerName}
        start={consultation.start}
        end={consultation.end}
        mode={consultation.mode}
        visitor={{ ...consultation.visitor, summary: consultation.summary }}
      />
      {mayTakeIn && (
        <Button asChild variant="outline" className="self-start">
          <Link to={`/app/intakes/new?consultation=${consultation.id}`}>{t('intakes.start')}</Link>
        </Button>
      )}
      {mayCancel && (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="destructive-soft" disabled={cancel.isPending} className="self-start">
              {t('consultations.cancel')}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {t('consultations.cancelTitle', { name: consultation.visitor.name })}
              </AlertDialogTitle>
              <AlertDialogDescription>{t('consultations.cancelBody')}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t('booking.manage.keep')}</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() =>
                  cancel.mutate(undefined, {
                    onSuccess: () => toast.success(t('consultations.cancelled')),
                    onError: (error) => toast.error(errorMessage(error)),
                  })
                }
              >
                {t('consultations.cancel')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}

/** Loads the consultation only once its dialog is open, so only opened ones are recorded. */
function LoadedDetail({ id }: { id: string }) {
  const { t } = useTranslation();
  const consultation = useConsultation(id);
  return (
    <QueryState
      query={consultation}
      loadingLabel={t('consultations.loading')}
      errorMessage={t('consultations.loadFailed')}
    >
      {(data) => <Detail consultation={data} />}
    </QueryState>
  );
}

function ConsultationDialog({ consultation }: { consultation: Consultation }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          aria-label={t('consultations.openFor', {
            name: consultation.visitor.name,
            when: formatDateTime(consultation.start, i18n.language),
          })}
        >
          {t('enquiries.open')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle dir="auto">
            {t('consultations.with', { name: consultation.visitor.name })}
          </DialogTitle>
          <DialogDescription>{t('enquiries.detailDescription')}</DialogDescription>
        </DialogHeader>
        <LoadedDetail id={consultation.id} />
      </DialogContent>
    </Dialog>
  );
}

export function ConsultationsPage() {
  const { t, i18n } = useTranslation();
  const statusId = useId();
  const whenId = useId();
  const [filters, setFilters] = useState<ConsultationFilters>(() => ({
    from: todayInPakistan(),
    status: '',
    page: 1,
  }));
  const consultations = useConsultations(filters);
  usePageMeta({
    title: t('consultations.title'),
    description: t('consultations.lead'),
    noIndex: true,
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('consultations.title')} lead={t('consultations.lead')} />

      <div className="flex flex-col gap-4 sm:flex-row">
        <Field className="sm:w-56">
          <FieldLabel htmlFor={whenId}>{t('consultations.show')}</FieldLabel>
          <NativeSelect
            id={whenId}
            className="w-full"
            value={filters.from ? 'upcoming' : 'all'}
            onChange={(event) =>
              setFilters({
                ...filters,
                from: event.target.value === 'upcoming' ? todayInPakistan() : '',
                page: 1,
              })
            }
          >
            <NativeSelectOption value="upcoming">{t('consultations.upcoming')}</NativeSelectOption>
            <NativeSelectOption value="all">{t('consultations.all')}</NativeSelectOption>
          </NativeSelect>
        </Field>
        <Field className="sm:w-56">
          <FieldLabel htmlFor={statusId}>{t('users.columns.status')}</FieldLabel>
          <NativeSelect
            id={statusId}
            className="w-full"
            value={filters.status}
            onChange={(event) =>
              setFilters({
                ...filters,
                status: event.target.value as ConsultationFilters['status'],
                page: 1,
              })
            }
          >
            <NativeSelectOption value="">{t('enquiries.anyStatus')}</NativeSelectOption>
            <NativeSelectOption value="confirmed">
              {t('consultations.status.confirmed')}
            </NativeSelectOption>
            <NativeSelectOption value="cancelled">
              {t('consultations.status.cancelled')}
            </NativeSelectOption>
          </NativeSelect>
        </Field>
      </div>

      <QueryState
        query={consultations}
        loadingLabel={t('consultations.loading')}
        errorMessage={t('consultations.loadFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('consultations.emptyTitle'),
          description: t('consultations.empty'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('consultations.when')}</TableHead>
                  <TableHead>{t('consultations.visitor')}</TableHead>
                  <TableHead>{t('booking.fields.lawyer')}</TableHead>
                  <TableHead>{t('users.columns.status')}</TableHead>
                  <TableHead>{t('users.columns.actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((consultation) => (
                  <TableRow key={consultation.id}>
                    <TableCell className="type-figures">
                      {formatDateTime(consultation.start, i18n.language)}
                    </TableCell>
                    <TableCell dir="auto">{consultation.visitor.name}</TableCell>
                    <TableCell dir="auto">{consultation.lawyerName}</TableCell>
                    <TableCell>
                      <ConsultationStatusBadge consultation={consultation} />
                    </TableCell>
                    <TableCell>
                      <ConsultationDialog consultation={consultation} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pagination
              page={data.page}
              total={data.total}
              limit={CONSULTATIONS_PER_PAGE}
              onChange={(page) => setFilters({ ...filters, page })}
            />
          </div>
        )}
      </QueryState>
    </div>
  );
}
