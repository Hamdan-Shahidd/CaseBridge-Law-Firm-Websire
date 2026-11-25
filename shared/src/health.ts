import { z } from 'zod';

export const healthSchema = z.object({
  status: z.literal('ok'),
  service: z.string(),
  uptimeSeconds: z.number().nonnegative(),
  database: z.literal('up'),
});

export type Health = z.infer<typeof healthSchema>;
