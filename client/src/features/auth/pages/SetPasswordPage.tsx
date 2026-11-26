import { passwordSchema, type SetPasswordRequest, type User } from '@casebridge/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import type { UseMutationResult } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, Navigate } from 'react-router';
import { z } from 'zod';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { applyApiFieldErrors, hasFieldErrors } from '@/components/form/errors';
import { FormField } from '@/components/form/FormField';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { ApiError } from '@/lib/api';
import { useAcceptInvite, useResetPassword } from '../api/auth';
import { useAuth } from '../auth-context';
import { AuthCard } from '../components/AuthCard';
import { homePathFor } from '../navigation';
import { useLinkToken } from '../useLinkToken';

const formSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((values) => values.password === values.confirm, {
    path: ['confirm'],
    message: 'validation.passwordsDontMatch',
  });

type Kind = 'invite' | 'reset';

function SetPasswordForm({
  kind,
  mutation,
}: {
  kind: Kind;
  mutation: UseMutationResult<User, Error, SetPasswordRequest>;
}) {
  const { t } = useTranslation();
  const auth = useAuth();
  const token = useLinkToken();
  const form = useForm({
    resolver: zodResolver(formSchema),
    defaultValues: { password: '', confirm: '' },
  });

  // Saving the password signs the user in.
  if (mutation.isSuccess && auth.status === 'authenticated') {
    return <Navigate to={homePathFor(auth.user.role)} replace />;
  }

  const linkFailed = mutation.error instanceof ApiError && mutation.error.code === 'INVALID_LINK';

  if (!token || linkFailed) {
    return (
      <div className="flex flex-col gap-4">
        <Alert variant="destructive" role="alert">
          <AlertDescription>
            {linkFailed ? t('errors.INVALID_LINK') : t('auth.setPassword.noToken')}
            {kind === 'invite' && ` ${t('auth.invite.expired')}`}
          </AlertDescription>
        </Alert>
        {kind === 'reset' && (
          <Link to="/forgot-password" className="text-sm underline underline-offset-4">
            {t('auth.setPassword.requestNew')}
          </Link>
        )}
      </div>
    );
  }

  const onSubmit = form.handleSubmit(({ password }) => {
    mutation.mutate(
      { token, password },
      { onError: (error) => applyApiFieldErrors(error, form.setError, ['password']) },
    );
  });
  const { errors } = form.formState;
  const showAlert = mutation.error && !hasFieldErrors(mutation.error);

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate className="flex flex-col gap-4">
      <ApiErrorAlert error={showAlert ? mutation.error : null} />
      <FieldGroup>
        <FormField
          label={t('auth.setPassword.newPassword')}
          description={t('auth.setPassword.hint')}
          type="password"
          autoComplete="new-password"
          error={errors.password}
          {...form.register('password')}
        />
        <FormField
          label={t('auth.setPassword.confirm')}
          type="password"
          autoComplete="new-password"
          error={errors.confirm}
          {...form.register('confirm')}
        />
      </FieldGroup>
      <Button type="submit" disabled={mutation.isPending}>
        {mutation.isPending && <Spinner />}
        {mutation.isPending ? t('auth.setPassword.submitting') : t(`auth.${kind}.submit`)}
      </Button>
    </form>
  );
}

export function AcceptInvitePage() {
  const { t } = useTranslation();
  const mutation = useAcceptInvite();
  return (
    <AuthCard title={t('auth.invite.title')} description={t('auth.invite.description')}>
      <SetPasswordForm kind="invite" mutation={mutation} />
    </AuthCard>
  );
}

export function ResetPasswordPage() {
  const { t } = useTranslation();
  const mutation = useResetPassword();
  return (
    <AuthCard title={t('auth.reset.title')} description={t('auth.reset.description')}>
      <SetPasswordForm kind="reset" mutation={mutation} />
    </AuthCard>
  );
}
