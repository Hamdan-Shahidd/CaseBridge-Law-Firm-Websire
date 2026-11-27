import {
  createLawyerProfileSchema,
  type AdminLawyerProfile,
  type AdminPracticeArea,
  type User,
} from '@casebridge/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState } from 'react';
import { useController, useForm, type FieldError as FormError } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { QueryState } from '@/components/data/QueryState';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { applyApiFieldErrors, hasFieldErrors, useErrorText } from '@/components/form/errors';
import { FormField } from '@/components/form/FormField';
import { TextareaField } from '@/components/form/TextareaField';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';
import { ApiError } from '@/lib/api';
import { useAdminPracticeAreas, useLawyerAccounts, useSaveLawyerProfile } from '../api/admin';

const valuesOf = (profile?: AdminLawyerProfile) => ({
  userId: profile?.userId ?? '',
  slug: profile?.slug ?? '',
  city: profile?.city ?? '',
  bio: profile?.bio ?? '',
  practiceAreaIds: profile?.practiceAreaIds ?? [],
  // One entry per line; the shared schema splits them.
  courts: (profile?.courts.join('\n') ?? '') as unknown,
  education: (profile?.education.join('\n') ?? '') as unknown,
  languages: (profile?.languages.join('\n') ?? '') as unknown,
});

/** The first message for a list field, whether it is about the list or one of its lines. */
function listError(error: unknown): FormError | undefined {
  if (Array.isArray(error)) return (error as (FormError | undefined)[]).find(Boolean);
  return error as FormError | undefined;
}

interface FormProps {
  profile?: AdminLawyerProfile;
  accounts: User[];
  areas: AdminPracticeArea[];
  onDone: () => void;
}

function ProfileForm({ profile, accounts, areas, onDone }: FormProps) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const userFieldId = useId();
  const areaId = useId();
  const save = useSaveLawyerProfile(profile?.id);
  const form = useForm({
    resolver: zodResolver(createLawyerProfileSchema),
    defaultValues: valuesOf(profile),
  });
  const { errors } = form.formState;
  const chosen = useController({ control: form.control, name: 'practiceAreaIds' }).field;
  const selected = chosen.value ?? [];
  const placedCode =
    save.error instanceof ApiError &&
    ['SLUG_TAKEN', 'PROFILE_EXISTS', 'NOT_A_LAWYER'].includes(save.error.code)
      ? save.error.code
      : null;

  const onSubmit = form.handleSubmit((values) => {
    save.mutate(values, {
      onSuccess: (saved) => {
        toast.success(t('content.saved', { name: saved.name }));
        onDone();
      },
      onError: (error) => {
        if (error instanceof ApiError && error.code === 'SLUG_TAKEN') {
          form.setError('slug', { message: t('errors.SLUG_TAKEN') });
        } else if (error instanceof ApiError && error.code === 'PROFILE_EXISTS') {
          form.setError('userId', { message: t('errors.PROFILE_EXISTS') });
        } else if (error instanceof ApiError && error.code === 'NOT_A_LAWYER') {
          form.setError('userId', { message: t('errors.NOT_A_LAWYER') });
        } else {
          applyApiFieldErrors(error, form.setError, ['userId', 'slug', 'city', 'bio']);
        }
      },
    });
  });

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate className="flex flex-col gap-4">
      <ApiErrorAlert
        error={save.error && !hasFieldErrors(save.error) && !placedCode ? save.error : null}
      />
      <FieldGroup>
        {!profile && (
          <Field data-invalid={errors.userId ? true : undefined}>
            <FieldLabel htmlFor={userFieldId}>{t('content.lawyers.account')}</FieldLabel>
            <NativeSelect
              id={userFieldId}
              className="w-full"
              aria-invalid={errors.userId ? true : undefined}
              {...form.register('userId')}
            >
              <NativeSelectOption value="">{t('public.contact.choose')}</NativeSelectOption>
              {accounts.map((user) => (
                <NativeSelectOption key={user.id} value={user.id}>
                  {user.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            {errors.userId && <FieldError>{errorText(errors.userId.message)}</FieldError>}
          </Field>
        )}
        <FormField
          label={t('lawyers.cityFilter')}
          dir="auto"
          error={errors.city}
          {...form.register('city')}
        />
        <FieldSet>
          <FieldLegend variant="label">{t('lawyers.areas')}</FieldLegend>
          {areas.map((area) => (
            <Field key={area.id} orientation="horizontal">
              <Checkbox
                id={`${areaId}-${area.id}`}
                checked={selected.includes(area.id)}
                onCheckedChange={(checked) =>
                  chosen.onChange(
                    checked === true
                      ? [...selected, area.id]
                      : selected.filter((id) => id !== area.id),
                  )
                }
              />
              <FieldLabel htmlFor={`${areaId}-${area.id}`}>{area.name.en}</FieldLabel>
            </Field>
          ))}
        </FieldSet>
        <TextareaField
          label={t('lawyers.courts')}
          description={t('content.lawyers.onePerLine')}
          rows={3}
          dir="auto"
          error={listError(errors.courts)}
          {...form.register('courts')}
        />
        <TextareaField
          label={t('lawyers.education')}
          description={t('content.lawyers.onePerLine')}
          rows={3}
          dir="auto"
          error={listError(errors.education)}
          {...form.register('education')}
        />
        <TextareaField
          label={t('lawyers.languages')}
          description={t('content.lawyers.onePerLine')}
          rows={3}
          dir="auto"
          error={listError(errors.languages)}
          {...form.register('languages')}
        />
        <TextareaField
          label={t('common.optional', { label: t('content.lawyers.bio') })}
          description={t('content.lawyers.bioHint')}
          rows={5}
          dir="auto"
          error={errors.bio}
          {...form.register('bio')}
        />
        <FormField
          label={t('common.optional', { label: t('content.slug') })}
          description={t('content.slugHint')}
          dir="ltr"
          autoCapitalize="none"
          error={errors.slug}
          {...form.register('slug')}
        />
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending && <Spinner />}
          {save.isPending ? t('common.saving') : t('common.save')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Loads the choices the form offers before showing it. */
function ProfileChoices({ profile, onDone }: Pick<FormProps, 'profile' | 'onDone'>) {
  const { t } = useTranslation();
  const accounts = useLawyerAccounts();
  const areas = useAdminPracticeAreas(1, 100);

  return (
    <QueryState
      query={accounts}
      loadingLabel={t('lawyers.loading')}
      errorMessage={t('content.lawyers.choicesFailed')}
    >
      {(users) => (
        <QueryState
          query={areas}
          loadingLabel={t('public.areas.loading')}
          errorMessage={t('public.areas.loadFailed')}
        >
          {(page) => (
            <ProfileForm
              profile={profile}
              accounts={users}
              areas={page.items.filter(
                (area) => area.isActive || profile?.practiceAreaIds.includes(area.id),
              )}
              onDone={onDone}
            />
          )}
        </QueryState>
      )}
    </QueryState>
  );
}

export function LawyerProfileDialog({ profile }: { profile?: AdminLawyerProfile }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {profile ? (
          <Button size="sm" variant="outline">
            {t('common.edit')}
          </Button>
        ) : (
          <Button>{t('content.lawyers.add')}</Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {profile
              ? t('content.lawyers.editTitle', { name: profile.name })
              : t('content.lawyers.add')}
          </DialogTitle>
          <DialogDescription>{t('content.lawyers.formDescription')}</DialogDescription>
        </DialogHeader>
        <ProfileChoices profile={profile} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
