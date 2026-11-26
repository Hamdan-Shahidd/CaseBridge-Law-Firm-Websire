import { loginRequestSchema } from '@casebridge/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useSearchParams } from 'react-router';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { FormField } from '@/components/form/FormField';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { useLogin } from '../api/auth';
import { useAuth } from '../auth-context';
import { AuthCard } from '../components/AuthCard';
import { homePathFor, safeNextPath } from '../navigation';

export function LoginPage() {
  const { t } = useTranslation();
  const auth = useAuth();
  const [searchParams] = useSearchParams();
  const login = useLogin();
  const form = useForm({
    resolver: zodResolver(loginRequestSchema),
    defaultValues: { email: '', password: '' },
  });

  // Signed in (now or already): go back where the user was heading, or to their dashboard.
  if (auth.status === 'authenticated') {
    const next = safeNextPath(searchParams.get('next'));
    return <Navigate to={next ?? homePathFor(auth.user.role)} replace />;
  }

  const onSubmit = form.handleSubmit((values) => {
    login.mutate(values);
  });
  const { errors } = form.formState;

  return (
    <AuthCard title={t('auth.login.title')} description={t('auth.login.description')}>
      <form onSubmit={(event) => void onSubmit(event)} noValidate className="flex flex-col gap-4">
        <ApiErrorAlert error={login.error} />
        <FieldGroup>
          <FormField
            label={t('auth.email')}
            type="email"
            autoComplete="username"
            inputMode="email"
            error={errors.email}
            {...form.register('email')}
          />
          <FormField
            label={t('auth.password')}
            type="password"
            autoComplete="current-password"
            error={errors.password}
            {...form.register('password')}
          />
        </FieldGroup>
        <Button type="submit" disabled={login.isPending}>
          {login.isPending && <Spinner />}
          {login.isPending ? t('auth.login.submitting') : t('auth.login.submit')}
        </Button>
        <Link to="/forgot-password" className="text-sm underline underline-offset-4">
          {t('auth.login.forgot')}
        </Link>
      </form>
    </AuthCard>
  );
}
