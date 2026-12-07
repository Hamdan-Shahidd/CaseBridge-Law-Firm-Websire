import type { Invoice } from '@casebridge/shared';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { calendarDay } from './dates';
import { InvoiceStatusBadge } from './InvoiceStatusBadge';
import { Rupees } from './money';

export function InvoiceTable({ invoices, showCase }: { invoices: Invoice[]; showCase?: boolean }) {
  const { t, i18n } = useTranslation();
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t('billing.number')}</TableHead>
          <TableHead>{t('billing.client')}</TableHead>
          <TableHead>{t('billing.total')}</TableHead>
          <TableHead>{t('billing.due')}</TableHead>
          <TableHead>{t('billing.status')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {invoices.map((invoice) => (
          <TableRow key={invoice.id}>
            <TableCell>
              <Link
                to={`/app/invoices/${invoice.id}`}
                className="text-primary underline underline-offset-4"
              >
                <bdi>{invoice.number ?? t('billing.draftNumber')}</bdi>
              </Link>
              {showCase && (
                <span className="block type-caption text-muted-foreground">
                  <bdi>{invoice.caseNumber}</bdi>
                </span>
              )}
            </TableCell>
            <TableCell>
              <bdi>{invoice.clientName}</bdi>
            </TableCell>
            <TableCell>
              <Rupees paisa={invoice.total} />
            </TableCell>
            <TableCell>{calendarDay(invoice.dueDate, i18n.language)}</TableCell>
            <TableCell>
              <InvoiceStatusBadge invoice={invoice} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
