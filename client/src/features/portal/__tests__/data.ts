import type { Message, PortalCaseDetail, PortalDocumentRequest } from '@casebridge/shared';

export const caseId = 'a'.repeat(24);

export const detail: PortalCaseDetail = {
  case: {
    id: caseId,
    caseNumber: '2026-0001',
    courtCaseNumber: null,
    title: 'Rent dispute over shop 14',
    type: 'property',
    status: 'open',
    court: 'Civil Court, Lahore',
    lawyers: ['Zara Advocate'],
    openedAt: '2026-11-20T06:00:00.000Z',
  },
  checklist: { total: 3, needed: 2, inReview: 1, accepted: 0 },
  unreadMessages: 1,
  hearings: [
    {
      id: 'b'.repeat(24),
      date: '2099-01-02',
      time: '10:30',
      court: 'Civil Court, Lahore',
      purpose: 'Evidence',
    },
    { id: 'c'.repeat(24), date: '2099-02-03', time: null, court: null, purpose: 'Arguments' },
  ],
  events: Array.from({ length: 7 }, (_, index) => ({
    type: 'filed' as const,
    title: `Entry ${index + 1}`,
    date: '2026-11-21T06:00:00.000Z',
    hearing: null,
  })),
  documents: [
    {
      id: 'd'.repeat(24),
      fileName: 'order.pdf',
      folder: 'orders',
      version: 1,
      size: 120_000,
      createdAt: '2026-11-22T06:00:00.000Z',
    },
  ],
};

const item = (id: string, label: string) => ({
  id: id.repeat(24),
  label,
  status: 'requested' as const,
  rejectReason: null,
  file: null,
  submittedAt: null,
});

export const checklist: PortalDocumentRequest = {
  id: 'e'.repeat(24),
  dueDate: '2099-01-01',
  createdAt: '2026-11-22T06:00:00.000Z',
  items: [
    item('1', 'CNIC copy'),
    {
      ...item('2', 'Property papers'),
      status: 'rejected',
      rejectReason: 'The second page is cut off.',
      file: { fileName: 'papers.pdf', size: 90_000 },
      submittedAt: '2026-11-23T06:00:00.000Z',
    },
    {
      ...item('3', 'Rent agreement'),
      status: 'accepted',
      file: { fileName: 'rent.pdf', size: 80_000 },
      submittedAt: '2026-11-23T06:00:00.000Z',
    },
  ],
};

export const message = (id: string, body: string, more: Partial<Message> = {}): Message => ({
  id: id.repeat(24),
  body,
  senderName: 'Zara Advocate',
  from: 'firm',
  mine: false,
  unread: false,
  attachments: [],
  createdAt: '2026-11-24T06:00:00.000Z',
  ...more,
});
