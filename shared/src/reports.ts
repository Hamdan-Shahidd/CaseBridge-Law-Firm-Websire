/** The firm's reports (G6). Counts and money only: no names of clients. */
import { z } from 'zod';
import { CASE_STATUSES } from './intakes.js';

const count = z.number().int().min(0);

export const reportsSchema = z.object({
  casesByStatus: z.array(z.object({ status: z.enum(CASE_STATUSES), count })),
  /** Weeks start on Monday in Pakistan. Cancelled hearings are left out. */
  hearingsByWeek: z.array(z.object({ weekStart: z.string(), count })),
  workload: z.array(
    z.object({
      lawyerId: z.string(),
      name: z.string(),
      openCases: count,
      /** In the next 14 days. */
      upcomingHearings: count,
      openTasks: count,
      overdueTasks: count,
      /** Logged in the last 30 days. */
      minutes: count,
    }),
  ),
  /** In paisa, by the month the money moved. Demo payments are counted and also shown alone. */
  revenueByMonth: z.array(
    z.object({ month: z.string(), received: count, refunded: count, demo: count }),
  ),
  /** Consultations held in the last 12 months, and how many led to a case. */
  conversion: z.object({ consultations: count, becameCases: count }),
});

export const reportsResponseSchema = z.object({ reports: reportsSchema });

export type Reports = z.infer<typeof reportsSchema>;
