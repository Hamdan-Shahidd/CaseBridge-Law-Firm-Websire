import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { PageHeader } from '@/components/content/PageHeader';
import { Pagination } from '@/components/data/Pagination';
import { QueryState } from '@/components/data/QueryState';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatDateTime } from '@/lib/dates';
import { usePageMeta } from '@/lib/seo';
import { CHATS_PER_PAGE, useChats } from '../api/chat';
import { ChatNotes } from '../components/ChatNotes';

export function ChatsPage() {
  const { t, i18n } = useTranslation();
  const [filters, setFilters] = useState({ page: 1, flagged: false });
  const chats = useChats(filters);
  const flaggedId = useId();
  usePageMeta({ title: t('chats.title'), description: t('chats.lead'), noIndex: true });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('chats.title')} lead={t('chats.lead')} />
      <div className="flex items-center gap-2">
        <Checkbox
          id={flaggedId}
          checked={filters.flagged}
          onCheckedChange={(value) => setFilters({ page: 1, flagged: value === true })}
        />
        <Label htmlFor={flaggedId}>{t('chats.flaggedOnly')}</Label>
      </div>
      <QueryState
        query={chats}
        loadingLabel={t('chats.loading')}
        errorMessage={t('chats.loadFailed')}
        empty={{
          when: (data) => data.total === 0,
          title: t('chats.emptyTitle'),
          description: t('chats.empty'),
        }}
      >
        {(data) => (
          <div className="flex flex-col gap-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('chats.started')}</TableHead>
                  <TableHead>{t('chats.first')}</TableHead>
                  <TableHead>{t('chats.count')}</TableHead>
                  <TableHead>{t('chats.notes')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((chat) => (
                  <TableRow key={chat.id}>
                    <TableCell>
                      <Link
                        to={`/app/chats/${chat.id}`}
                        className="text-primary underline underline-offset-4"
                      >
                        {formatDateTime(chat.startedAt, i18n.language)}
                      </Link>
                    </TableCell>
                    <TableCell className="max-w-xs truncate">
                      <bdi>{chat.preview}</bdi>
                    </TableCell>
                    <TableCell className="type-figures">{chat.messageCount}</TableCell>
                    <TableCell>
                      <ChatNotes chat={chat} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pagination
              page={data.page}
              total={data.total}
              limit={CHATS_PER_PAGE}
              onChange={(page) => setFilters({ ...filters, page })}
            />
          </div>
        )}
      </QueryState>
    </div>
  );
}
