/**
 * The invoice as a PDF. Latin text uses the PDF's own Helvetica; a line holding Urdu script is
 * set in Gulzar, which ships with the app, so a name in Urdu prints as written.
 */
import { createRequire } from 'node:module';
import { formatRupees, type Invoice, type Settings } from '@casebridge/shared';
import PDFDocument from 'pdfkit';
import { formatCalendarDay, karachiDate } from '../../lib/time.js';

const require = createRequire(import.meta.url);
const URDU_FONT = require.resolve('@fontsource/gulzar/files/gulzar-arabic-400-normal.woff');
const ARABIC = /\p{Script=Arabic}/u;

const MARGIN = 50;
const WIDTH = 595.28 - MARGIN * 2;
const COLUMNS = { description: MARGIN, time: MARGIN + 300, amount: MARGIN + 380 };

/** The PDF library places words from the left, so a run of Urdu words is handed over reversed. */
const visualOrder = (text: string) =>
  ARABIC.test(text) ? text.split(' ').reverse().join(' ') : text;

type Doc = InstanceType<typeof PDFDocument>;

function write(
  doc: Doc,
  text: string,
  options: {
    size?: number;
    bold?: boolean;
    x?: number;
    y?: number;
    width?: number;
    right?: boolean;
  } = {},
) {
  const urdu = ARABIC.test(text);
  doc
    .font(urdu ? 'urdu' : options.bold ? 'Helvetica-Bold' : 'Helvetica')
    .fontSize(options.size ?? 10)
    .text(visualOrder(text), options.x ?? MARGIN, options.y ?? doc.y, {
      width: options.width ?? WIDTH,
      align: options.right ? 'right' : 'left',
    });
}

const day = (iso: string) => formatCalendarDay(karachiDate(new Date(iso)));

const duration = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')} h`;

function status(invoice: Invoice): string {
  if (invoice.status === 'paid' && invoice.paidAt) return `Paid on ${day(invoice.paidAt)}`;
  if (invoice.status === 'refunded') return 'Refunded';
  if (invoice.status === 'void') return 'Void';
  if (invoice.status === 'draft') return 'Draft, not issued';
  return 'Waiting to be paid';
}

export function invoicePdf(invoice: Invoice, firm: Settings): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: MARGIN,
    info: { Title: invoice.number ?? 'Draft invoice', Author: firm.name },
  });
  doc.registerFont('urdu', URDU_FONT);
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  write(doc, firm.name, { size: 18, bold: true });
  for (const line of [firm.address, firm.city, firm.email, firm.phone]) {
    if (line) write(doc, line);
  }
  doc.moveDown(1.5);
  write(doc, invoice.number ? `Invoice ${invoice.number}` : 'Draft invoice', {
    size: 14,
    bold: true,
  });
  if (invoice.issuedAt) write(doc, `Issued: ${day(invoice.issuedAt)}`);
  write(doc, `Due: ${formatCalendarDay(invoice.dueDate)}`);
  write(doc, `Status: ${status(invoice)}`);
  doc.moveDown();
  write(doc, 'To', { bold: true });
  write(doc, invoice.clientName);
  doc.moveDown(0.5);
  write(doc, `Case ${invoice.caseNumber}`, { bold: true });
  write(doc, invoice.caseTitle);
  doc.moveDown();

  const row = (description: string, time: string, amount: string, bold = false) => {
    if (doc.y > 740) doc.addPage();
    const y = doc.y;
    write(doc, time, { x: COLUMNS.time, y, width: 70, bold });
    write(doc, amount, { x: COLUMNS.amount, y, width: WIDTH - 380, bold, right: true });
    write(doc, description, { y, width: 290, bold });
    doc.moveDown(0.4);
  };
  const rule = () => {
    doc
      .moveTo(MARGIN, doc.y)
      .lineTo(MARGIN + WIDTH, doc.y)
      .strokeColor('#999999')
      .stroke();
    doc.moveDown(0.4);
  };

  row('Description', 'Time', 'Amount', true);
  rule();
  for (const line of invoice.lines) {
    row(line.description, line.minutes ? duration(line.minutes) : '', formatRupees(line.amount));
  }
  rule();
  row('Total', '', formatRupees(invoice.total), true);

  if (invoice.notes) {
    doc.moveDown();
    write(doc, invoice.notes);
  }
  doc.moveDown();
  write(doc, 'Amounts are in Pakistani rupees.', { size: 8 });
  doc.end();
  return done;
}
