import { forgotPasswordRequestSchema } from '@casebridge/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { FormField } from '@/components/form/FormField';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useForgotPassword } from '../api/auth';
import { AuthCard } from '../components/AuthCard';

export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const forgot = useForgotPassword();
  const form = useForm({
    resolver: zodResolver(forgotPasswordRequestSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = form.handleSubmit((values) => {
    forgot.mutate(values);
  });

  return (
    <AuthCard title={t('auth.forgot.title')} description={t('auth.forgot.description')}>
      <div className="flex flex-col gap-4">
        {forgot.isSuccess ? (
          // The same message whether or not the account exists.
          <Alert role="status">
            <AlertDescription>
              {t('auth.forgot.sent', { email: forgot.variables.email })}
            </AlertDescription>
          </Alert>
        ) : (
          <form
            onSubmit={(event) => void onSubmit(event)}
            noValidate
            className="flex flex-col gap-4"
          >
            <ApiErrorAlert error={forgot.error} />
            <FormField
              label={t('auth.email')}
              type="email"
              autoComplete="email"
              inputMode="email"
              error={form.formState.errors.email}
              {...form.register('email')}
            />
            <Button type="submit" disabled={forgot.isPending}>
              {forgot.isPending && <Spinner />}
              {forgot.isPending ? t('auth.forgot.submitting') : t('auth.forgot.submit')}
            </Button>
          </form>
        )}
        <Link to="/login" className="text-sm underline underline-offset-4">
          {t('auth.forgot.back')}
        </Link>
      </div>
    </AuthCard>
  );
}
