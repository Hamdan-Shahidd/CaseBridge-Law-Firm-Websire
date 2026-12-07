import type { CaseDetail } from '@casebridge/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useAddHearing } from '../api/hearings';
import { DetailsForm } from './DetailsForm';

function AddForm({ record, done }: { record: CaseDetail; done: () => void }) {
  const { t } = useTranslation();
  const add = useAddHearing(record.id);

  return (
    <DetailsForm
      withDate
      initial={{ date: '', time: '', purpose: '', court: record.court ?? '' }}
      submit={t('hearings.saveNew')}
      pending={add.isPending}
      error={add.error}
      onSubmit={(values) =>
        add.mutate(values, {
          onSuccess: () => {
            toast.success(t('hearings.added'));
            done();
          },
        })
      }
    />
  );
}

export function AddHearingDialog({ record }: { record: CaseDetail }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="self-start">{t('hearings.add')}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('hearings.add')}</DialogTitle>
          <DialogDescription>{t('hearings.addHint')}</DialogDescription>
        </DialogHeader>
        <AddForm record={record} done={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
