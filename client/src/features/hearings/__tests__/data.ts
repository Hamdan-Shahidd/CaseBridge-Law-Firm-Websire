import type { Hearing } from '@casebridge/shared';
import { caseId } from '@/features/cases/__tests__/data';

export const hearing: Hearing = {
  id: '7'.repeat(24),
  caseId,
  caseNumber: '2026-0001',
  caseTitle: 'Tariq v Aslam',
  date: '2099-12-01',
  time: '09:00',
  court: 'Civil Court, Lahore',
  purpose: 'Arguments',
  status: 'scheduled',
  outcome: null,
  cancelReason: null,
  sequence: 2,
  lawyers: [{ id: 'e'.repeat(24), name: 'Zara Advocate' }],
  history: [
    {
      oldDate: '2099-11-20',
      oldTime: null,
      newDate: '2099-12-01',
      newTime: '09:00',
      reason: 'The judge was on leave',
      changedByName: 'Zara Advocate',
      changedAt: '2026-11-20T06:00:00.000Z',
    },
  ],
};
