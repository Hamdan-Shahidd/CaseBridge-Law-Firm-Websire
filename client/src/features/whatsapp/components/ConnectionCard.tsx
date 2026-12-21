import { can, whatsappConnectionOf, type WhatsappStatusView } from '@casebridge/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useApiErrorMessage } from '@/components/form/errors';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/features/auth/auth-context';
import {
  useConnectWhatsapp,
  useDisconnectWhatsapp,
  useRestartWhatsapp,
  useWhatsappQr,
  useWhatsappStatus,
} from '../api/whatsapp';

const BADGE = { connected: 'success', connecting: 'warning', disconnected: 'outline' } as const;

function Qr() {
  const { t } = useTranslation();
  const qr = useWhatsappQr(true);
  if (qr.isPending) return <Skeleton className="size-56" />;
  if (qr.isError) return <p className="text-sm text-muted-foreground">{t('whatsapp.qrWaiting')}</p>;
  return (
    <div className="flex flex-col items-start gap-3">
      {/* A QR code must stay dark on light to scan, in either theme. */}
      <img
        src={`data:${qr.data.mimetype};base64,${qr.data.data}`}
        alt={t('whatsapp.qrAlt')}
        className="size-56 rounded-md border bg-white p-2"
      />
      <p className="max-w-prose text-sm text-muted-foreground">{t('whatsapp.qrSteps')}</p>
    </div>
  );
}

export function ConnectionCard() {
  const { t } = useTranslation();
  const auth = useAuth();
  const errorMessage = useApiErrorMessage();
  const status = useWhatsappStatus();
  const connect = useConnectWhatsapp();
  const restart = useRestartWhatsapp();
  const disconnect = useDisconnectWhatsapp();
  const [confirming, setConfirming] = useState(false);
  const mayManage = auth.status === 'authenticated' && can(auth.user.role, 'whatsapp.manage');

  const run = (action: typeof connect, done?: string) =>
    action.mutate(undefined, {
      onSuccess: () => done && toast.success(done),
      onError: (error) => toast.error(errorMessage(error)),
    });

  const view: WhatsappStatusView | undefined = status.data;
  const connection = view ? whatsappConnectionOf(view.status) : null;
  const busy = connect.isPending || restart.isPending || disconnect.isPending;

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle>{t('whatsapp.connection')}</CardTitle>
        {connection && view && (
          <Badge variant={BADGE[connection]}>{t(`whatsapp.state.${connection}`)}</Badge>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {status.isPending && <Skeleton className="h-6 w-2/3" />}
        {status.isError && (
          <p role="alert" className="text-sm text-destructive">
            {t('whatsapp.statusFailed')}
          </p>
        )}
        {view && (
          <>
            <p role="status">
              {view.status === 'WORKING' && view.phone
                ? t('whatsapp.detail.WORKING', { phone: view.phone })
                : t(`whatsapp.detail.${view.status}`)}
              {view.status === 'UNREACHABLE' && view.error && (
                <span className="mt-1 block text-sm text-muted-foreground" dir="auto">
                  {view.error}
                </span>
              )}
            </p>
            {view.status === 'SCAN_QR_CODE' && mayManage && <Qr />}
            {view.status === 'SCAN_QR_CODE' && !mayManage && (
              <p className="text-sm text-muted-foreground">{t('whatsapp.adminScans')}</p>
            )}
            {mayManage && view.status !== 'NOT_CONFIGURED' ? (
              <div className="flex flex-wrap gap-2">
                {(view.status === 'NOT_CREATED' ||
                  view.status === 'STOPPED' ||
                  view.status === 'FAILED') && (
                  <Button disabled={busy} onClick={() => run(connect)}>
                    {connect.isPending && <Spinner />}
                    {view.status === 'FAILED' || view.status === 'STOPPED'
                      ? t('whatsapp.reconnect')
                      : t('whatsapp.connect')}
                  </Button>
                )}
                {view.status !== 'NOT_CREATED' && view.status !== 'UNREACHABLE' && (
                  <Button variant="outline" disabled={busy} onClick={() => run(restart)}>
                    {restart.isPending && <Spinner />}
                    {t('whatsapp.restart')}
                  </Button>
                )}
                {view.status !== 'NOT_CREATED' &&
                  view.status !== 'STOPPED' &&
                  view.status !== 'UNREACHABLE' && (
                    <Button variant="outline" disabled={busy} onClick={() => setConfirming(true)}>
                      {t('whatsapp.disconnect')}
                    </Button>
                  )}
              </div>
            ) : (
              view.status !== 'NOT_CONFIGURED' && (
                <p className="text-sm text-muted-foreground">{t('whatsapp.adminOnly')}</p>
              )
            )}
          </>
        )}
      </CardContent>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('whatsapp.disconnectTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('whatsapp.disconnectBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={() => run(disconnect, t('whatsapp.disconnected'))}>
              {t('whatsapp.disconnect')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
