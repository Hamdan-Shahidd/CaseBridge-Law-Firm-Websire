/** True when MongoDB refused a write because a unique index already holds the value. */
export function isDuplicateKey(error: unknown, field?: string): boolean {
  const { code, keyPattern } = error as { code?: number; keyPattern?: Record<string, unknown> };
  return code === 11000 && (!field || keyPattern?.[field] !== undefined);
}
