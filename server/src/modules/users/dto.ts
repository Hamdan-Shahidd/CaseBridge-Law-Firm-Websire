import type { User as UserDto, UserStatus } from '@casebridge/shared';
import type { Types } from 'mongoose';
import type { User } from './model.js';

type StoredUser = User & { _id: Types.ObjectId; createdAt: Date };

export function userStatus(user: Pick<User, 'isActive' | 'passwordHash'>): UserStatus {
  if (!user.isActive) return 'deactivated';
  return user.passwordHash ? 'active' : 'invited';
}

/** The only way a user leaves the API: each field is listed, so nothing private can leak. */
export function toUserDto(user: StoredUser): UserDto {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    phone: user.phone ?? null,
    language: user.language,
    status: userStatus(user),
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
  };
}
