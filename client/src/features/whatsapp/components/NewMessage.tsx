import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Composer } from './Composer';

/** Message a number that has no conversation yet. */
export function NewMessage({
  disabled,
  onSent,
}: {
  disabled: boolean;
  onSent: (id: string) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState('');
  const phoneId = useId();
  const valid = /^\+?[0-9 ()-]{7,20}$/.test(phone.trim());

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button disabled={disabled}>{t('whatsapp.newMessage')}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('whatsapp.newMessage')}</DialogTitle>
          <DialogDescription>{t('whatsapp.newMessageLead')}</DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor={phoneId}>{t('whatsapp.phone')}</FieldLabel>
          <Input
            id={phoneId}
            type="tel"
            inputMode="tel"
            dir="ltr"
            autoComplete="off"
            placeholder="+92 300 1234567"
            value={phone}
            aria-invalid={phone !== '' && !valid}
            onChange={(event) => setPhone(event.target.value)}
          />
          <FieldDescription>
            {phone !== '' && !valid ? t('validation.phone') : t('whatsapp.phoneHint')}
          </FieldDescription>
        </Field>
        <Composer
          phone={phone}
          disabled={!valid}
          onSent={(id) => {
            setOpen(false);
            setPhone('');
            onSent(id);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
