import type { User } from '@casebridge/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiErrorMessage } from '@/components/form/errors';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useAuth } from '@/features/auth/auth-context';
import {
  PAGE_SIZE,
  useDeactivateUser,
  useReactivateUser,
  useResendInvite,
  useUsers,
} from '../api/users';
import { InviteUserDialog } from '../components/InviteUserDialog';

type Notice = { kind: 'success' | 'error'; text: string } | null;

function StatusBadge({ status }: { status: User['status'] }) {
  const { t } = useTranslation();
  const variant = status === 'active' ? 'default' : status === 'invited' ? 'secondary' : 'outline';
  return <Badge variant={variant}>{t(`users.status.${status}`)}</Badge>;
}

function UserActions({ user, onNotice }: { user: User; onNotice: (notice: Notice) => void }) {
  const { t } = useTranslation();
  const auth = useAuth();
  const errorMessage = useApiErrorMessage();
  const resend = useResendInvite();
  const deactivate = useDeactivateUser();
  const reactivate = useReactivateUser();
  const isSelf = auth.status === 'authenticated' && auth.user.id === user.id;
  const fail = (error: unknown) => onNotice({ kind: 'error', text: errorMessage(error) });

  if (user.status === 'deactivated') {
    return (
      <Button
        size="sm"
        variant="outline"
        disabled={reactivate.isPending}
        onClick={() =>
          reactivate.mutate(user, {
            onSuccess: () =>
              onNotice({ kind: 'success', text: t('users.reactivated', { name: user.name }) }),
            onError: fail,
          })
        }
      >
        {t('users.reactivate')}
      </Button>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      {user.status === 'invited' && (
        <Button
          size="sm"
          variant="outline"
          disabled={resend.isPending}
          onClick={() =>
            resend.mutate(user, {
              onSuccess: () =>
                onNotice({ kind: 'success', text: t('users.inviteResent', { email: user.email }) }),
              onError: fail,
            })
          }
        >
          {t('users.resendInvite')}
        </Button>
      )}
      {!isSelf && (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button size="sm" variant="destructive" disabled={deactivate.isPending}>
              {t('users.deactivate')}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {t('users.confirmDeactivateTitle', { name: user.name })}
              </AlertDialogTitle>
              <AlertDialogDescription>{t('users.confirmDeactivateBody')}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() =>
                  deactivate.mutate(user, {
                    onSuccess: () =>
                      onNotice({
                        kind: 'success',
                        text: t('users.deactivated', { name: user.name }),
                      }),
                    onError: fail,
                  })
                }
              >
                {t('users.deactivate')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}

export function UsersPage() {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState<Notice>(null);
  const users = useUsers(page);
  const pages = users.data ? Math.max(1, Math.ceil(users.data.total / PAGE_SIZE)) : 1;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">{t('users.title')}</h1>
          <p className="text-sm text-muted-foreground">{t('users.description')}</p>
        </div>
        <InviteUserDialog
          onInvited={(user) =>
            setNotice({ kind: 'success', text: t('users.invited', { email: user.email }) })
          }
        />
      </div>

      {notice && (
        <Alert
          variant={notice.kind === 'error' ? 'destructive' : 'default'}
          role={notice.kind === 'error' ? 'alert' : 'status'}
        >
          <AlertDescription>{notice.text}</AlertDescription>
        </Alert>
      )}

      {users.isPending ? (
        <p role="status" className="flex items-center gap-2 text-muted-foreground">
          <Spinner />
          {t('users.loading')}
        </p>
      ) : users.isError ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p>{t('users.loadFailed')}</p>
          <Button onClick={() => void users.refetch()}>{t('common.tryAgain')}</Button>
        </div>
      ) : users.data.items.length === 0 ? (
        <p className="text-muted-foreground">{t('users.empty')}</p>
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('users.columns.name')}</TableHead>
                <TableHead>{t('users.columns.email')}</TableHead>
                <TableHead>{t('users.columns.role')}</TableHead>
                <TableHead>{t('users.columns.status')}</TableHead>
                <TableHead>{t('users.columns.actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.data.items.map((user) => (
                <TableRow key={user.id}>
                  <TableCell dir="auto">{user.name}</TableCell>
                  <TableCell>{user.email}</TableCell>
                  <TableCell>{t(`roles.${user.role}`)}</TableCell>
                  <TableCell>
                    <StatusBadge status={user.status} />
                  </TableCell>
                  <TableCell>
                    <UserActions user={user} onNotice={setNotice} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {pages > 1 && (
            <div className="flex items-center gap-3 text-sm">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((current) => current - 1)}
              >
                {t('common.previous')}
              </Button>
              <span>{t('common.pageOf', { page, pages })}</span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= pages}
                onClick={() => setPage((current) => current + 1)}
              >
                {t('common.next')}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
