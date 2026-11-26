import mongoose, { type Types } from 'mongoose';
import { LinkTokenModel, type LinkPurpose } from './link.model.js';
import { hashToken, randomToken } from './tokens.js';

export const INVITE_TTL_MS = 7 * 24 * 60 * 60_000;
export const RESET_TTL_MS = 30 * 60_000;

/** Creates a one-time link token and cancels any earlier unused one for the same purpose. */
export async function issueLinkToken(options: {
  userId: Types.ObjectId;
  purpose: LinkPurpose;
  ttlMs: number;
  createdBy?: Types.ObjectId | string | undefined;
}): Promise<string> {
  const now = new Date();
  await LinkTokenModel.updateMany(
    { userId: options.userId, purpose: options.purpose, usedAt: null, revokedAt: null },
    { revokedAt: now },
  );

  const token = randomToken();
  await LinkTokenModel.create({
    userId: options.userId,
    purpose: options.purpose,
    tokenHash: hashToken(token),
    expiresAt: new Date(now.getTime() + options.ttlMs),
    createdBy: options.createdBy ?? null,
  });
  return token;
}

/** The token's record if it is unused, not cancelled, not expired and for this purpose. */
export function findUsableLinkToken(token: string, purpose: LinkPurpose) {
  return LinkTokenModel.findOne({
    tokenHash: hashToken(token),
    purpose,
    usedAt: null,
    revokedAt: null,
    expiresAt: mongoose.trusted({ $gt: new Date() }),
  }).lean();
}

/** Marks a token used. Returns false if another request used it first. */
export async function consumeLinkToken(id: Types.ObjectId): Promise<boolean> {
  const result = await LinkTokenModel.updateOne(
    { _id: id, usedAt: null, revokedAt: null },
    { usedAt: new Date() },
  );
  return result.modifiedCount === 1;
}
