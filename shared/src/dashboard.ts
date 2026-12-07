/** What each role sees first (M11). */
import { z } from 'zod';
import { portalHearingSchema } from './portal.js';
import { taskSchema } from './tasks.js';

const caseRef = { caseId: z.string(), caseNumber: z.string(), caseTitle: z.string() };
/** The first few of a list, and how many there are in all. */
const some = <T extends z.ZodType>(item: T) =>
  z.object({ total: z.number().int(), items: z.array(item) });

/** For Lawyers and Staff. A Lawyer sees their own cases and consultations. */
export const workDashboardSchema = z.object({
  todaysHearings: some(
    z.object({
      id: z.string(),
      ...caseRef,
      time: z.string().nullable(),
      court: z.string().nullable(),
      purpose: z.string(),
    }),
  ),
  consultations: some(
    z.object({ id: z.string(), start: z.string(), name: z.string(), lawyerName: z.string() }),
  ),
  overdueTasks: some(taskSchema),
  documentsToReview: some(
    z.object({ itemId: z.string(), ...caseRef, label: z.string(), submittedAt: z.string() }),
  ),
  newEnquiries: some(
    z.object({ id: z.string(), name: z.string(), type: z.string(), createdAt: z.string() }),
  ),
});

export const adminDashboardSchema = z.object({
  openCases: z.number().int(),
  consultationsThisMonth: z.number().int(),
  newEnquiries: z.number().int(),
});

export const clientDashboardSchema = z.object({
  nextHearing: portalHearingSchema.extend(caseRef).nullable(),
  outstandingDocuments: some(z.object({ ...caseRef, needed: z.number().int() })),
  unreadMessages: some(z.object({ ...caseRef, unread: z.number().int() })),
});

export type WorkDashboard = z.infer<typeof workDashboardSchema>;
export type AdminDashboard = z.infer<typeof adminDashboardSchema>;
export type ClientDashboard = z.infer<typeof clientDashboardSchema>;
