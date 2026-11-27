import { createPracticeAreaSchema, type AdminPracticeArea } from '@casebridge/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, type FieldError } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ApiErrorAlert } from '@/components/form/ApiErrorAlert';
import { applyApiFieldErrors, hasFieldErrors } from '@/components/form/errors';
import { FormField } from '@/components/form/FormField';
import { TextareaField } from '@/components/form/TextareaField';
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
import { FieldGroup } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { ApiError } from '@/lib/api';
import { useSavePracticeArea } from '../api/admin';

const valuesOf = (area?: AdminPracticeArea) => ({
  name: { en: area?.name.en ?? '', ur: area?.name.ur ?? '' },
  slug: area?.slug ?? '',
  description: area?.description ?? '',
  order: area?.order ?? 0,
});

function PracticeAreaForm({ area, onDone }: { area?: AdminPracticeArea; onDone: () => void }) {
  const { t } = useTranslation();
  const save = useSavePracticeArea(area?.id);
  const form = useForm({
    resolver: zodResolver(createPracticeAreaSchema),
    defaultValues: valuesOf(area),
  });
  const { errors } = form.formState;
  const slugTaken = save.error instanceof ApiError && save.error.code === 'SLUG_TAKEN';

  const onSubmit = form.handleSubmit((values) => {
    save.mutate(values, {
      onSuccess: (saved) => {
        toast.success(t('content.saved', { name: saved.name.en }));
        onDone();
      },
      onError: (error) => {
        if (error instanceof ApiError && error.code === 'SLUG_TAKEN') {
          form.setError('slug', { message: t('errors.SLUG_TAKEN') });
        } else {
          applyApiFieldErrors(error, form.setError, [
            'name.en',
            'name.ur',
            'slug',
            'description',
            'order',
          ]);
        }
      },
    });
  });

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate className="flex flex-col gap-4">
      <ApiErrorAlert
        error={save.error && !hasFieldErrors(save.error) && !slugTaken ? save.error : null}
      />
      <FieldGroup>
        <FormField
          label={t('content.areas.nameEn')}
          error={errors.name?.en}
          {...form.register('name.en')}
        />
        <FormField
          label={t('common.optional', { label: t('content.areas.nameUr') })}
          lang="ur"
          dir="rtl"
          error={errors.name?.ur}
          {...form.register('name.ur')}
        />
        <TextareaField
          label={t('content.areas.description')}
          description={t('content.textHint')}
          rows={8}
          dir="auto"
          error={errors.description}
          {...form.register('description')}
        />
        <FormField
          label={t('common.optional', { label: t('content.slug') })}
          description={t('content.slugHint')}
          dir="ltr"
          autoCapitalize="none"
          error={errors.slug}
          {...form.register('slug')}
        />
        <FormField
          label={t('content.areas.order')}
          description={t('content.areas.orderHint')}
          type="number"
          min={0}
          inputMode="numeric"
          error={errors.order as FieldError | undefined}
          {...form.register('order')}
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

/** Adds a practice area, or edits the one given. The form starts fresh each time it opens. */
export function PracticeAreaDialog({ area }: { area?: AdminPracticeArea }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {area ? (
          <Button size="sm" variant="outline">
            {t('common.edit')}
          </Button>
        ) : (
          <Button>{t('content.areas.add')}</Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{area ? t('content.areas.editTitle') : t('content.areas.add')}</DialogTitle>
          <DialogDescription>{t('content.publicWarning')}</DialogDescription>
        </DialogHeader>
        <PracticeAreaForm area={area} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
