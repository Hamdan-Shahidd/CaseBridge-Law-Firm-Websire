/**
 * Money is whole paisa everywhere (100 paisa is one rupee), so no sum is ever rounded by a
 * floating point number. People type and read rupees.
 */
import { z } from 'zod';
import { VALIDATION } from './common.js';

export const CURRENCY = 'PKR';
/** One hundred million rupees: far above any fee, and well inside exact integers. */
export const MAX_AMOUNT = 10_000_000_000;

export const amountSchema = z
  .number()
  .int({ message: VALIDATION.amount })
  .min(0, { message: VALIDATION.amount })
  .max(MAX_AMOUNT, { message: VALIDATION.amount });

export const positiveAmountSchema = amountSchema.min(100, { message: VALIDATION.amount });

/** Such as "Rs 5,000" or "Rs 5,000.50". */
export function formatRupees(paisa: number): string {
  const sign = paisa < 0 ? '-' : '';
  const absolute = Math.abs(paisa);
  const rupees = Math.floor(absolute / 100).toLocaleString('en-US');
  const rest = absolute % 100;
  return `${sign}Rs ${rupees}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
}

/** What someone typed, such as "5,000" or "99.5", in paisa. Null if it is not an amount. */
export function parseRupees(text: string): number | null {
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(text.replace(/[,\s]/g, ''));
  if (!match) return null;
  const paisa = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return paisa <= MAX_AMOUNT ? paisa : null;
}
