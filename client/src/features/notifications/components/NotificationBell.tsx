import type { BellItem } from '@casebridge/shared';
import { Bell } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Spinner } from '@/components/ui/spinner';
import { useDocumentDirection } from '@/lib/document-direction';
import { formatDateTime } from '@/lib/dates';
import { useMarkNotifications, useNotifications, useUnreadCount } from '../api/notifications';

function Item({ item, open }: { item: BellItem; open: (item: BellItem) => void }) {
  const { t, i18n } = useTranslation();
  return (
    <li>
      <button
        type="button"
        onClick={() => open(item)}
        className="flex min-h-16 w-full flex-col items-start gap-1 p-4 text-start outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <span className={item.read ? 'type-body' : 'type-body font-semibold'} dir="auto">
          {item.subject}
        </span>
        <span className="flex gap-2 type-caption text-muted-foreground">
          {!item.read && (
            <span className="font-semibold text-primary">{t('notifications.unread')}</span>
          )}
          {formatDateTime(item.createdAt, i18n.language)}
        </span>
      </button>
    </li>
  );
}

function List({ close }: { close: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const list = useNotifications(true);
  const mark = useMarkNotifications();
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];

  const open = (item: BellItem) => {
    if (!item.read) mark.one.mutate(item.id);
    if (!item.link) return;
    close();
    void navigate(item.link);
  };

  if (list.isPending) {
    return (
      <p role="status" className="flex items-center gap-2 px-4">
        <Spinner />
        {t('notifications.loading')}
      </p>
    );
  }
  if (list.isError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 px-4">
        <p>{t('notifications.loadFailed')}</p>
        <Button variant="outline" onClick={() => void list.refetch()}>
          {t('common.tryAgain')}
        </Button>
      </div>
    );
  }
  if (items.length === 0) {
    return <p className="px-4 text-muted-foreground">{t('notifications.empty')}</p>;
  }

  return (
    <div className="flex flex-col gap-3 pb-4">
      {items.some((item) => !item.read) && (
        <Button variant="outline" className="mx-4 h-11" onClick={() => mark.all.mutate()}>
          {t('notifications.markAll')}
        </Button>
      )}
      <ul className="flex flex-col divide-y border-y">
        {items.map((item) => (
          <Item key={item.id} item={item} open={open} />
        ))}
      </ul>
      {list.hasNextPage && (
        <Button variant="ghost" className="mx-4 h-11" onClick={() => void list.fetchNextPage()}>
          {t('notifications.more')}
        </Button>
      )}
    </div>
  );
}

/** The bell in the header, for anyone signed in. */
export function NotificationBell() {
  const { t } = useTranslation();
  const dir = useDocumentDirection();
  const [open, setOpen] = useState(false);
  const count = useUnreadCount().data?.unread ?? 0;
  const label = count > 0 ? t('notifications.openUnread', { count }) : t('notifications.open');

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={label}>
          <Bell aria-hidden="true" className="size-5" />
          {count > 0 && (
            <span
              aria-hidden="true"
              className="absolute -end-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 type-caption font-semibold text-destructive-foreground"
            >
              {count > 99 ? '99+' : count}
            </span>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent side={dir === 'rtl' ? 'left' : 'right'} className="overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{t('notifications.title')}</SheetTitle>
          <SheetDescription className="sr-only">{label}</SheetDescription>
        </SheetHeader>
        {open && <List close={() => setOpen(false)} />}
      </SheetContent>
    </Sheet>
  );
}
