import { VALIDATION } from '@casebridge/shared';
import { AppError } from '../middleware/errors.js';

/** "Family & Property Law" → "family-property-law". Urdu and other scripts give "". */
export function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '');
}

/** The slug the Admin typed, or one made from `source`. */
export function resolveSlug(typed: string | undefined, source: string): string {
  const slug = typed ?? slugify(source);
  if (slug) return slug;
  throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request', [
    { path: 'body.slug', message: VALIDATION.slugRequired },
  ]);
}
