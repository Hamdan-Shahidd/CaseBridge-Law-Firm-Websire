import { createEnquirySchema, ENQUIRY_TYPES, type EnquiryType } from '@casebridge/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useId } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { applyApiFieldErrors, hasFieldErrors, useErrorText } from '@/components/form/errors';
import { FormField } from '@/components/form/FormField';
import { TextareaField } from '@/components/form/TextareaField';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';
import { FIRM } from '@/config/firm';
import { legalServiceData, useJsonLd, usePageMeta } from '@/lib/seo';
import { useLawyer, useSendEnquiry } from '../api/content';
import { PageHeader } from '@/components/content/PageHeader';

const FIELDS = ['type', 'name', 'email', 'phone', 'message'] as const;

function EnquiryForm({ type, message }: { type: EnquiryType | ''; message: string }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const send = useSendEnquiry();
  const typeId = useId();
  const form = useForm({
    resolver: zodResolver(createEnquirySchema),
    defaultValues: { type: type as EnquiryType, name: '', email: '', phone: '', message },
  });
  const { errors } = form.formState;

  if (send.isSuccess) {
    return (
      <div className="flex max-w-prose flex-col items-start gap-3">
        <Alert variant="success" role="status">
          <AlertTitle>{t('public.contact.sentTitle')}</AlertTitle>
          <AlertDescription>{t('public.contact.sentBody')}</AlertDescription>
        </Alert>
        <Button
          variant="outline"
          onClick={() => {
            send.reset();
            form.reset({ type: '' as EnquiryType, name: '', email: '', phone: '', message: '' });
          }}
        >
          {t('public.contact.another')}
        </Button>
      </div>
    );
  }

  const onSubmit = form.handleSubmit((values) => {
    send.mutate(values, {
      onError: (error) => applyApiFieldErrors(error, form.setError, FIELDS),
    });
  });

  return (
    <form
      onSubmit={(event) => void onSubmit(event)}
      noValidate
      className="flex max-w-prose flex-col gap-5"
    >
      <ApiErrorAlert error={send.error && !hasFieldErrors(send.error) ? send.error : null} />
      <FieldGroup>
        <Field data-invalid={errors.type ? true : undefined}>
          <FieldLabel htmlFor={typeId}>{t('public.contact.type')}</FieldLabel>
          <NativeSelect
            id={typeId}
            className="w-full"
            aria-invalid={errors.type ? true : undefined}
            aria-describedby={errors.type ? `${typeId}-error` : undefined}
            {...form.register('type')}
          >
            <NativeSelectOption value="">{t('public.contact.choose')}</NativeSelectOption>
            {ENQUIRY_TYPES.map((value) => (
              <NativeSelectOption key={value} value={value}>
                {t(`enquiryTypes.${value}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {errors.type && (
            <FieldError id={`${typeId}-error`}>{errorText(errors.type.message)}</FieldError>
          )}
        </Field>
        <FormField
          label={t('public.contact.name')}
          autoComplete="name"
          dir="auto"
          error={errors.name}
          {...form.register('name')}
        />
        <FormField
          label={t('public.contact.email')}
          type="email"
          autoComplete="email"
          inputMode="email"
          error={errors.email}
          {...form.register('email')}
        />
        <FormField
          label={t('common.optional', { label: t('public.contact.phone') })}
          type="tel"
          autoComplete="tel"
          error={errors.phone}
          {...form.register('phone')}
        />
        <TextareaField
          label={t('public.contact.message')}
          description={t('public.contact.messageHint')}
          rows={6}
          dir="auto"
          error={errors.message}
          {...form.register('message')}
        />
      </FieldGroup>
      <p className="type-small text-muted-foreground">
        {t('public.contact.consent')}{' '}
        <Link to="/privacy" className="text-primary underline underline-offset-4">
          {t('public.privacy.title')}
        </Link>
      </p>
      <Button type="submit" size="lg" disabled={send.isPending} className="self-start">
        {send.isPending && <Spinner />}
        {send.isPending ? t('public.contact.sending') : t('public.contact.send')}
      </Button>
    </form>
  );
}

export function ContactPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const lawyerSlug = params.get('lawyer') ?? '';
  const requested = params.get('type') ?? '';
  const type = (ENQUIRY_TYPES as readonly string[]).includes(requested)
    ? (requested as EnquiryType)
    : '';
  const lawyer = useLawyer(lawyerSlug, lawyerSlug !== '');

  usePageMeta({
    title: t('public.contact.title'),
    description: t('public.contact.metaDescription', { firm: FIRM.name, city: FIRM.city }),
  });
  useJsonLd(legalServiceData([]));

  // The form starts with the lawyer's name filled in, so wait for it if one was asked for.
  const ready = lawyerSlug === '' || !lawyer.isPending;
  const message = lawyer.data ? t('public.contact.bookingMessage', { name: lawyer.data.name }) : '';

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t('public.contact.title')} lead={t('public.contact.lead')}>
        <p className="type-body">
          {t('public.contact.officeLine', { city: FIRM.city })}{' '}
          <a href={`mailto:${FIRM.email}`} className="text-primary underline underline-offset-4">
            <bdi>{FIRM.email}</bdi>
          </a>
        </p>
      </PageHeader>
      {lawyerSlug && (
        <Alert variant="info" className="max-w-prose">
          <AlertDescription>{t('public.contact.bookingNote')}</AlertDescription>
        </Alert>
      )}
      {ready ? (
        <EnquiryForm type={type} message={message} />
      ) : (
        <p role="status" className="flex items-center gap-2 text-muted-foreground">
          <Spinner />
          {t('public.contact.preparing')}
        </p>
      )}
    </div>
  );
}
