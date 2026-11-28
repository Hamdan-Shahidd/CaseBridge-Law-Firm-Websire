import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { PageHeader } from '@/components/content/PageHeader';
import { QueryState } from '@/components/data/QueryState';
import { Button } from '@/components/ui/button';
import { useConsultation } from '@/features/booking/api/team';
import { useEnquiry } from '@/features/enquiries/api/enquiries';
import { usePageMeta } from '@/lib/seo';
import { useCreateIntake } from '../api/intakes';
import { IntakeForm } from '../components/IntakeForm';
import type { IntakeValues } from '../values';

function Create({ defaultValues }: { defaultValues: IntakeValues }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const create = useCreateIntake();

  return (
    <IntakeForm
      defaultValues={defaultValues}
      submitLabel={t('intakes.create')}
      saving={create.isPending}
      error={create.error}
      onSave={(values, onError) =>
        create.mutate(values, {
          onSuccess: (intake) => {
            toast.success(t('intakes.saved'));
            void navigate(`/app/intakes/${intake.id}`, { replace: true });
          },
          onError,
        })
      }
    />
  );
}

const blank = (
  source: IntakeValues['source'],
  client: { name: string; email: string; phone: string | null },
  facts: string,
  caseType: string,
): IntakeValues => ({
  source,
  client: {
    kind: 'person',
    name: client.name,
    aliases: '',
    email: client.email,
    phone: client.phone ?? '',
  },
  opposingParties: [{ name: '', aliases: '' }],
  caseType: caseType as IntakeValues['caseType'],
  facts,
});

function FromEnquiry({ id }: { id: string }) {
  const { t } = useTranslation();
  const enquiry = useEnquiry(id);
  return (
    <QueryState
      query={enquiry}
      loadingLabel={t('enquiries.loading')}
      errorMessage={t('enquiries.loadFailed')}
    >
      {(data) => (
        <Create defaultValues={blank({ type: 'enquiry', id }, data, data.message, data.type)} />
      )}
    </QueryState>
  );
}

function FromConsultation({ id }: { id: string }) {
  const { t } = useTranslation();
  const consultation = useConsultation(id);
  return (
    <QueryState
      query={consultation}
      loadingLabel={t('consultations.loading')}
      errorMessage={t('consultations.loadFailed')}
    >
      {(data) => (
        <Create
          defaultValues={blank({ type: 'consultation', id }, data.visitor, data.summary, '')}
        />
      )}
    </QueryState>
  );
}

/** A new intake, filled in from the consultation or enquiry it starts from. */
export function NewIntakePage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const enquiry = params.get('enquiry');
  const consultation = params.get('consultation');
  usePageMeta({ title: t('intakes.new'), description: t('intakes.lead'), noIndex: true });

  return (
    <div className="flex max-w-prose flex-col gap-6">
      <PageHeader title={t('intakes.new')} lead={t('intakes.newLead')} />
      {enquiry ? (
        <FromEnquiry id={enquiry} />
      ) : consultation ? (
        <FromConsultation id={consultation} />
      ) : (
        <div className="flex flex-col items-start gap-3">
          <p>{t('intakes.needsSource')}</p>
          <div className="flex flex-wrap gap-3">
            <Button asChild variant="outline">
              <Link to="/app/consultations">{t('nav.consultations')}</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/app/enquiries">{t('nav.enquiries')}</Link>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
