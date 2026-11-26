import bcrypt from 'bcryptjs';

export function hashPassword(password: string, rounds: number): Promise<string> {
  return bcrypt.hash(password, rounds);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

const dummyHashes = new Map<number, Promise<string>>();

/**
 * Checks a password against a throwaway hash, so a login for an unknown or invited account takes
 * as long as one for a real account and does not reveal which emails exist.
 */
export async function spendPasswordCheckTime(password: string, rounds: number): Promise<void> {
  let dummy = dummyHashes.get(rounds);
  if (!dummy) {
    dummy = hashPassword('placeholder password for timing', rounds);
    dummyHashes.set(rounds, dummy);
  }
  await verifyPassword(password, await dummy);
}

/** A password must not simply be the account's email address. */
export function passwordMatchesEmail(password: string, email: string): boolean {
  return password.trim().toLowerCase() === email.toLowerCase();
}
