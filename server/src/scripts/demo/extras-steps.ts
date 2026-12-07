/** What a client and the firm have done together: checklists and messages, bookings, enquiries. */
import type { Session } from './client.js';
import { samplePdf } from './pdf.js';
import type { OpenedCase } from './cases-steps.js';
import { onDay, pdfForm, textForm, type Context } from './context.js';
import { demoEmail, LAWYERS, type LawyerKey } from './people.js';

type Verdict = 'accept' | 'reject' | null;

interface Request {
  id: string;
  items: { id: string; file: { documentId: string } | null }[];
}

/** The firm asks for documents, the client sends some, and the firm answers some of them. */
async function checklist(
  ctx: Context,
  one: OpenedCase,
  client: Session,
  labels: string[],
  sent: number[],
  verdicts: Verdict[],
) {
  const lawyer = ctx.lawyers[one.spec.lawyer];
  const record = await lawyer.get<{ case: { clients: { id: string }[] } }>(
    `/api/v1/cases/${one.id}`,
  );
  const created = await lawyer.post<{ request: Request }>(
    `/api/v1/cases/${one.id}/document-requests`,
    {
      clientId: record.case.clients[0]?.id,
      items: labels.map((label) => ({ label })),
      dueDate: onDay(ctx.today, 6),
    },
  );
  const { id, items } = created.request;
  for (const at of sent) {
    await client.post(
      `/api/v1/portal/document-requests/${id}/items/${items[at]?.id}/file`,
      pdfForm(
        samplePdf(labels[at] ?? 'Document', ['Made-up content for the CaseBridge demo.']),
        `${labels[at]}.pdf`,
      ),
    );
  }
  const seen = await lawyer.get<{ items: Request[] }>(`/api/v1/cases/${one.id}/document-requests`);
  const now = seen.items.find((request) => request.id === id)?.items ?? [];
  for (const [at, verdict] of verdicts.entries()) {
    const documentId = now[at]?.file?.documentId;
    if (!verdict || !documentId) continue;
    await lawyer.patch(`/api/v1/document-requests/${id}/items/${items[at]?.id}`, {
      action: verdict,
      documentId,
      ...(verdict === 'reject' && {
        reason: 'The second page is cut off. Please send every page.',
      }),
    });
  }
}

async function say(session: Session, caseId: string, body: string, attach = false) {
  const form = textForm(body);
  if (attach) {
    form.append(
      'files',
      new Blob([new Uint8Array(samplePdf('Receipt'))], { type: 'application/pdf' }),
      'Receipt.pdf',
    );
  }
  await session.post(`/api/v1/cases/${caseId}/messages`, form);
}

/** Documents requested and messages sent on three cases, with a client signed in on each. */
export async function clientActivity(ctx: Context, opened: OpenedCase[]) {
  const first = opened[0] as OpenedCase;
  const second = opened[1] as OpenedCase;
  const third = opened[3] as OpenedCase;
  const signIn = (one: OpenedCase) => ctx.app.signIn(one.email, ctx.password);
  const [a, b, c] = await Promise.all([signIn(first), signIn(second), signIn(third)]);

  await checklist(
    ctx,
    first,
    a,
    ['CNIC copy', 'Property papers', 'Rent agreement'],
    [0, 1],
    ['accept', 'reject'],
  );
  await checklist(ctx, second, b, ['CNIC copy', 'Marriage certificate'], [0, 1], [null, null]);
  await checklist(ctx, third, c, ['CNIC copy', 'Nikah nama'], [0, 1], ['accept', 'accept']);

  const lawyer = (one: OpenedCase) => ctx.lawyers[one.spec.lawyer];
  await say(
    lawyer(first),
    first.id,
    'Assalam o alaikum. Please send clear copies of the property papers.',
  );
  await say(
    a,
    first.id,
    'Walaikum assalam. I will send them tomorrow. Here is the fee receipt.',
    true,
  );
  await say(
    lawyer(first),
    first.id,
    'Thank you. Please also bring the originals on the hearing date.',
  );
  await say(b, second.id, 'Madam, the next hearing is on Monday. Do I need to bring the children?');
  await say(
    lawyer(third),
    third.id,
    'The court has set the next date. Please check the portal for the time.',
  );
}

const LAWYER_KEYS = Object.keys(LAWYERS) as LawyerKey[];

/** Consultations booked through the public page. Some visitors also make a portal account. */
export async function consultations(
  ctx: Context,
  names: string[],
  createAccount: boolean,
  from: number,
) {
  for (const [n, name] of names.entries()) {
    const key = LAWYER_KEYS[(from + n) % LAWYER_KEYS.length] as LawyerKey;
    const lawyer = LAWYERS[key];
    const open = await ctx.app.visitor.get<{
      modes: ('in_person' | 'online')[];
      days: { date: string; slots: { start: string }[] }[];
    }>(`/api/v1/public/lawyers/${lawyer.slug}/slots?from=${onDay(ctx.today, 1)}&days=21`);
    const day = open.days[(from + n * 2) % Math.max(1, open.days.length)];
    const slot = day?.slots[(n * 3) % Math.max(1, day.slots.length)];
    if (!slot) continue;
    const held = await ctx.app.visitor.post<{ booking: { id: string }; holdToken: string }>(
      '/api/v1/public/bookings/hold',
      { lawyerSlug: lawyer.slug, start: slot.start, mode: open.modes[n % open.modes.length] },
    );
    await ctx.app.visitor.post(`/api/v1/public/bookings/${held.booking.id}/confirm`, {
      holdToken: held.holdToken,
      name,
      email: demoEmail(name),
      phone: `+92 321 555${String(200 + from + n)}`,
      summary: 'A made-up question that the visitor wants to talk through with a lawyer.',
      createAccount,
    });
  }
}

interface Pending {
  name: string;
  type: 'family' | 'property' | 'corporate' | 'criminal' | 'other';
  message: string;
}

const ENQUIRIES: Pending[] = [
  {
    name: 'Zainab Rafiq',
    type: 'family',
    message: 'I would like to ask about custody of my two children after a separation.',
  },
  {
    name: 'Hamza Saeed',
    type: 'corporate',
    message: 'We need help with a dispute over a supply contract with a former partner.',
  },
  {
    name: 'Maryam Siddique',
    type: 'property',
    message: 'My neighbour has built over the boundary of my plot. What are my options?',
  },
  {
    name: 'Usama Tahir',
    type: 'criminal',
    message: 'A family member has received a summons and we want to understand the process.',
  },
  {
    name: 'Nida Hashmi',
    type: 'other',
    message: 'I have a question about the formalities for a power of attorney.',
  },
  {
    name: 'Faizan Ali',
    type: 'property',
    message: 'I want to buy a plot and would like the papers checked before I pay.',
  },
  {
    name: 'Lubna Haq',
    type: 'family',
    message: 'I would like to know how a claim for maintenance is started.',
  },
];

/**
 * Seven enquiries, and three of them taken further, to show the intake at each stage: just
 * started, a possible conflict waiting for a Lawyer, and a conflict a Lawyer has found.
 */
export async function enquiries(ctx: Context) {
  for (const enquiry of ENQUIRIES) {
    await ctx.app.visitor.post('/api/v1/public/enquiries', {
      type: enquiry.type,
      name: enquiry.name,
      email: demoEmail(enquiry.name),
      phone: '',
      message: enquiry.message,
    });
  }
  const listed = await ctx.clerk.get<{ items: { id: string; email: string }[] }>(
    '/api/v1/enquiries?limit=100',
  );
  const idOf = (name: string) => listed.items.find((item) => item.email === demoEmail(name))?.id;
  const start = (name: string, opposing: string | null) =>
    ctx.clerk.post<{ intake: { id: string; conflictCheckedAt: string } }>('/api/v1/intakes', {
      source: { type: 'enquiry', id: idOf(name) },
      client: { name, email: demoEmail(name), phone: '' },
      opposingParties: opposing ? [{ name: opposing }] : [],
      caseType: ENQUIRIES.find((e) => e.name === name)?.type ?? 'other',
      facts: 'Details taken from the enquiry. To be confirmed at the first meeting.',
    });

  await start('Zainab Rafiq', 'Kamran Rafiq');
  // "Mohd Aslam" is a spelling of an existing client, so the check flags a possible conflict.
  const flagged = await start('Hamza Saeed', 'Mohd Aslam');
  await ctx.clerk.post(`/api/v1/intakes/${flagged.intake.id}/conflict-check`);
  const found = await start('Maryam Siddique', 'Bilal Ahmed Butt');
  const checked = await ctx.clerk.post<{ intake: { conflictCheckedAt: string } }>(
    `/api/v1/intakes/${found.intake.id}/conflict-check`,
  );
  await ctx.lawyers.bilal.patch(`/api/v1/intakes/${found.intake.id}/decision`, {
    decision: 'conflict_found',
    note: 'The other side is already our client in a boundary matter. We cannot act.',
    checkedAt: checked.intake.conflictCheckedAt,
  });
  // Those with an intake are being worked on; one enquiry was answered by phone.
  for (const name of ['Zainab Rafiq', 'Hamza Saeed', 'Maryam Siddique']) {
    await ctx.clerk.patch(`/api/v1/enquiries/${idOf(name)}`, { status: 'in_progress' });
  }
  await ctx.clerk.patch(`/api/v1/enquiries/${idOf('Nida Hashmi')}`, { status: 'closed' });
}

/** The firm's own details, as an Admin would enter them. */
export async function firmDetails(ctx: Context) {
  const day = (number: number, open: string, close: string) => ({ day: number, open, close });
  await ctx.admin.put('/api/v1/admin/settings', {
    name: 'CaseBridge Demo Chambers',
    city: 'Lahore',
    email: 'office@demo.example.test',
    phone: '+92 42 3555 0100',
    address: '12 Example Road, Gulberg, Lahore (a made-up address)',
    officeHours: [1, 2, 3, 4, 5]
      .map((n) => day(n, '09:00', '17:00'))
      .concat(day(6, '10:00', '13:00')),
  });
}
