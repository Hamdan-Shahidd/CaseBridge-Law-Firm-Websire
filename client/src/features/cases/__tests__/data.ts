import type { CaseDetail, CaseDocument, CaseEvent } from '@casebridge/shared';

export const caseId = 'a'.repeat(24);

export const record: CaseDetail = {
  id: caseId,
  caseNumber: '2026-0001',
  courtCaseNumber: null,
  title: 'Tariq v Aslam',
  type: 'property',
  status: 'open',
  court: 'Civil Court, Lahore',
  clients: [{ id: 'b'.repeat(24), name: 'Sana Tariq' }],
  lawyers: [{ id: 'e'.repeat(24), name: 'Zara Advocate' }],
  openedAt: '2026-11-20T06:00:00.000Z',
  isActive: true,
  judge: null,
  opposingParties: [{ name: 'Mohd. Aslam', aliases: [] }],
  closedAt: null,
  intakeId: null,
  nextHearing: null,
};

export const plan: CaseDocument = {
  id: '1'.repeat(24),
  groupId: '2'.repeat(24),
  caseId,
  version: 2,
  folder: 'evidence',
  fileName: 'site-plan.pdf',
  mimeType: 'application/pdf',
  size: 340_000,
  visibility: 'internal',
  uploadedByName: 'Zara Advocate',
  createdAt: '2026-11-21T06:00:00.000Z',
};

export const filed: CaseEvent = {
  id: '3'.repeat(24),
  type: 'filed',
  title: 'Plaint filed',
  date: '2026-11-21T19:00:00.000Z',
  visibleToClient: false,
  createdByName: 'Zara Advocate',
  manual: true,
  hearing: null,
};

export const opened: CaseEvent = {
  id: '4'.repeat(24),
  type: 'case_opened',
  title: '',
  date: '2026-11-20T06:00:00.000Z',
  visibleToClient: true,
  createdByName: 'Zara Advocate',
  manual: false,
  hearing: null,
};
