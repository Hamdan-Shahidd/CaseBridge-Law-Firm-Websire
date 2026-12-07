/** Opens the fifteen cases and fills each with its hearings, history, tasks, notes and files. */
import { CaseModel } from '../../modules/cases/model.js';
import { CaseEventModel } from '../../modules/cases/events.model.js';
import { samplePdf } from './pdf.js';
import { CASES } from './cases.js';
import { onDay, pdfForm, type Context } from './context.js';
import { demoEmail, PURPOSES, type CaseSpec } from './people.js';

export interface OpenedCase {
  spec: CaseSpec;
  id: string;
  number: string;
  email: string;
}

const QUESTIONS = {
  family: 'A made-up question about maintenance and the care of children.',
  property: 'A made-up question about a rented shop and a boundary.',
  corporate: 'A made-up question about a supply agreement and company papers.',
};
const TIMES = ['09:30', '10:00', '11:00', '12:30', null, '10:30'] as const;

interface Intake {
  id: string;
  conflictCheckedAt: string;
}

async function open(ctx: Context, spec: CaseSpec, index: number): Promise<OpenedCase> {
  const email = demoEmail(spec.client);
  const phone = `+92 300 555${String(index + 100)}`;
  await ctx.app.visitor.post('/api/v1/public/enquiries', {
    type: spec.type,
    name: spec.client,
    email,
    phone,
    message: QUESTIONS[spec.type],
  });
  const enquiries = await ctx.clerk.get<{ items: { id: string; email: string }[] }>(
    '/api/v1/enquiries?limit=100',
  );
  const enquiry = enquiries.items.find((item) => item.email === email);
  const created = await ctx.clerk.post<{ intake: Intake }>('/api/v1/intakes', {
    source: { type: 'enquiry', id: enquiry?.id },
    client: {
      kind: spec.kind ?? 'person',
      name: spec.client,
      aliases: spec.aliases ?? [],
      email,
      phone,
    },
    opposingParties: spec.opposing ? [{ name: spec.opposing }] : [],
    caseType: spec.type,
    facts: `${QUESTIONS[spec.type]} Notes taken at the first meeting.`,
  });
  const checked = await ctx.clerk.post<{ intake: Intake }>(
    `/api/v1/intakes/${created.intake.id}/conflict-check`,
  );
  await ctx.lawyers[spec.lawyer].patch(`/api/v1/intakes/${created.intake.id}/decision`, {
    decision: 'no_conflict',
    note: 'Checked every name against our clients and parties.',
    checkedAt: checked.intake.conflictCheckedAt,
  });
  const opened = await ctx.clerk.post<{ intake: { case: { id: string; caseNumber: string } } }>(
    `/api/v1/intakes/${created.intake.id}/open-case`,
    { title: spec.title, court: spec.court, lawyerIds: [ctx.ids[spec.lawyer]] },
  );
  const { id, caseNumber } = opened.intake.case;
  // The record says it was opened days ago, as a real firm's would.
  const openedAt = new Date(`${onDay(ctx.today, -spec.openedDaysAgo)}T05:00:00Z`);
  // The enquiry that led here is dealt with.
  await ctx.clerk.patch(`/api/v1/enquiries/${enquiry?.id}`, { status: 'closed' });
  await CaseModel.updateOne({ _id: id }, { openedAt });
  await CaseEventModel.updateOne({ caseId: id, type: 'case_opened' }, { date: openedAt });
  await ctx.lawyers[spec.lawyer].patch(`/api/v1/cases/${id}`, { judge: spec.judge });
  return { spec, id, number: caseNumber, email };
}

async function hearings(ctx: Context, one: OpenedCase, index: number) {
  const { spec } = one;
  const lawyer = ctx.lawyers[spec.lawyer];
  for (const [position, days] of spec.hearings.entries()) {
    const time = TIMES[(index + position) % TIMES.length] ?? null;
    const made = await lawyer.post<{ hearing: { id: string; sequence: number } }>(
      `/api/v1/cases/${one.id}/hearings`,
      {
        date: onDay(ctx.today, days, true),
        time,
        purpose: PURPOSES[spec.type][position % 3],
      },
    );
    if (position === 0 && spec.moveFirst) {
      await lawyer.post(`/api/v1/hearings/${made.hearing.id}/reschedule`, {
        date: onDay(ctx.today, days + 7, true),
        time,
        reason: spec.moveFirst,
        sequence: made.hearing.sequence,
      });
    }
  }
}

const EVENTS: { type: string; title: string; visible: boolean }[] = [
  { type: 'filed', title: 'Petition filed in court', visible: true },
  { type: 'order_passed', title: 'Notice issued to the other side', visible: true },
  {
    type: 'document_received',
    title: 'Certified copy of the earlier order received',
    visible: false,
  },
  { type: 'other', title: 'Written reply received from the other side', visible: true },
];

async function history(ctx: Context, one: OpenedCase) {
  const lawyer = ctx.lawyers[one.spec.lawyer];
  const span = one.spec.openedDaysAgo;
  for (const [n, event] of EVENTS.entries()) {
    const ago = Math.max(1, Math.round(span * (0.9 - n * 0.22)));
    await lawyer.post(`/api/v1/cases/${one.id}/events`, {
      type: event.type,
      title: event.title,
      date: onDay(ctx.today, -ago),
      visibleToClient: event.visible,
    });
  }
}

const NOTES = [
  'The client prefers calls after 5 pm. Original papers are with the client; copies are on file.',
  'Opposing counsel is likely to ask for time at the next date. Keep the written statement ready.',
  'Fee discussed and agreed at the first meeting. Reminder to send a receipt.',
];

async function tasks(ctx: Context, one: OpenedCase, index: number) {
  const lawyer = ctx.lawyers[one.spec.lawyer];
  const lawyerId = ctx.ids[one.spec.lawyer];
  // A spread of due dates, so the lists show overdue, this week and later.
  const due = [-9, 0, 3, 12][index % 4] as number;
  const first = await ctx.clerk.post<{ task: { id: string } }>(`/api/v1/cases/${one.id}/tasks`, {
    title: [
      'Draft the written statement',
      'Prepare the list of documents',
      'Arrange witness affidavits',
      'Review the other side’s reply',
    ][index % 4],
    assigneeId: index % 2 === 0 ? lawyerId : ctx.ids.clerk,
    dueDate: onDay(ctx.today, due),
    priority: due < 0 ? 'high' : 'normal',
  });
  await ctx.clerk.post(`/api/v1/cases/${one.id}/tasks`, {
    title: 'Collect the certified copy of the order',
    assigneeId: ctx.ids.clerk2,
    dueDate: onDay(ctx.today, 5),
    priority: 'normal',
  });
  const finished = await lawyer.post<{ task: { id: string } }>(`/api/v1/cases/${one.id}/tasks`, {
    title: 'Pay the court fee',
    assigneeId: ctx.ids.clerk,
    dueDate: onDay(ctx.today, -2),
    priority: 'low',
  });
  await ctx.clerk.patch(`/api/v1/tasks/${finished.task.id}`, { status: 'done' });
  if (index % 3 === 0)
    await ctx.clerk.patch(`/api/v1/tasks/${first.task.id}`, { status: 'in_progress' });
}

async function files(ctx: Context, one: OpenedCase, index: number) {
  const lawyer = ctx.lawyers[one.spec.lawyer];
  const line = [
    `Case ${one.number}: ${one.spec.title}`,
    'Made-up content for the CaseBridge demo.',
  ];
  const upload = (name: string, folder: string, visibility: 'client' | 'internal', title = name) =>
    lawyer.post<{ document: { id: string } }>(
      `/api/v1/cases/${one.id}/documents`,
      pdfForm(samplePdf(title, line), name, { folder, visibility }),
    );
  const plaint = await upload('Plaint.pdf', 'pleadings', 'internal');
  await upload('Order sheet.pdf', 'orders', 'client');
  if (index % 3 === 0) {
    await lawyer.post(
      `/api/v1/documents/${plaint.document.id}/versions`,
      pdfForm(samplePdf('Plaint, amended', line), 'Plaint.pdf'),
    );
  }
  if (index % 2 === 0) await upload('Written statement.pdf', 'pleadings', 'internal');
}

/** Everything that fills a case out, once it is open. */
export async function openCases(ctx: Context): Promise<OpenedCase[]> {
  const opened: OpenedCase[] = [];
  for (const [index, spec] of CASES.entries()) {
    const one = await open(ctx, spec, index);
    opened.push(one);
    if (spec.status !== 'closed') {
      await hearings(ctx, one, index);
      await tasks(ctx, one, index);
    }
    await history(ctx, one);
    if (index % 3 === 1) {
      await ctx.lawyers[spec.lawyer].post(`/api/v1/cases/${one.id}/notes`, {
        body: NOTES[index % NOTES.length],
      });
    }
    await files(ctx, one, index);
    if (spec.status !== 'open') {
      await ctx.lawyers[spec.lawyer].patch(`/api/v1/cases/${one.id}`, { status: spec.status });
    }
    ctx.say(`case ${one.number}: ${spec.title}`);
  }
  return opened;
}
