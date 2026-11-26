import { createUserRequestSchema, LANGUAGES, ROLES, type User } from '@casebridge/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { applyApiFieldErrors, hasFieldErrors, useErrorText } from '@/components/form/errors';
import { FormField } from '@/components/form/FormField';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';
import { ApiError } from '@/lib/api';
import { useCreateUser } from '../api/users';

const EMPTY = { name: '', email: '', role: 'staff' as const, phone: '', language: 'en' as const };

export function InviteUserDialog({ onInvited }: { onInvited: (user: User) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const create = useCreateUser();
  const errorText = useErrorText();
  const roleId = useId();
  const languageId = useId();
  const form = useForm({ resolver: zodResolver(createUserRequestSchema), defaultValues: EMPTY });
  const { errors } = form.formState;

  const close = (next: boolean) => {
    setOpen(next);
    if (!next) {
      form.reset(EMPTY);
      create.reset();
    }
  };

  const onSubmit = form.handleSubmit((values) => {
    create.mutate(values, {
      onSuccess: (user) => {
        close(false);
        onInvited(user);
      },
      onError: (error) => {
        if (error instanceof ApiError && error.code === 'EMAIL_TAKEN') {
          form.setError('email', { message: t('errors.EMAIL_TAKEN') });
        } else {
          applyApiFieldErrors(error, form.setError, ['name', 'email', 'role', 'phone', 'language']);
        }
      },
    });
  });

  const generalError =
    create.error &&
    !hasFieldErrors(create.error) &&
    !(create.error instanceof ApiError && create.error.code === 'EMAIL_TAKEN')
      ? create.error
      : null;

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogTrigger asChild>
        <Button>{t('users.invite')}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('users.form.title')}</DialogTitle>
          <DialogDescription>{t('users.form.description')}</DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void onSubmit(event)} noValidate className="flex flex-col gap-4">
          <ApiErrorAlert error={generalError} />
          <FieldGroup>
            <FormField
              label={t('users.form.name')}
              autoComplete="off"
              dir="auto"
              error={errors.name}
              {...form.register('name')}
            />
            <FormField
              label={t('users.form.email')}
              type="email"
              autoComplete="off"
              error={errors.email}
              {...form.register('email')}
            />
            <Field data-invalid={errors.role ? true : undefined}>
              <FieldLabel htmlFor={roleId}>{t('users.form.role')}</FieldLabel>
              <NativeSelect id={roleId} {...form.register('role')}>
                {ROLES.map((role) => (
                  <NativeSelectOption key={role} value={role}>
                    {t(`roles.${role}`)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              {errors.role && <FieldError>{errorText(errors.role.message)}</FieldError>}
            </Field>
            <FormField
              label={t('common.optional', { label: t('users.form.phone') })}
              type="tel"
              autoComplete="off"
              error={errors.phone}
              {...form.register('phone')}
            />
            <Field>
              <FieldLabel htmlFor={languageId}>{t('users.form.language')}</FieldLabel>
              <NativeSelect id={languageId} {...form.register('language')}>
                {LANGUAGES.map((language) => (
                  <NativeSelectOption key={language} value={language}>
                    {t(`languages.${language}`)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => close(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending && <Spinner />}
              {create.isPending ? t('users.form.submitting') : t('users.form.submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
