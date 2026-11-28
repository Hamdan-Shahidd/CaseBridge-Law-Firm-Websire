import type {
  CreateUserRequest,
  ListUsersQuery,
  Paginated,
  UpdateUserRequest,
  User as UserDto,
} from '@casebridge/shared';
import mongoose, { type Types } from 'mongoose';
import type { Env } from '../../config/env.js';
import { AppError } from '../../middleware/errors.js';
import { audit } from '../audit/service.js';
import { INVITE_TTL_MS, issueLinkToken } from '../auth/links.js';
import { revokeAllSessions } from '../auth/sessions.js';
import type { Notifier } from '../notify/notifier.js';
import { toUserDto } from './dto.js';
import { UserModel, type UserDocument } from './model.js';

/** Who is acting. Empty for the seed script. */
export interface Actor {
  id?: string;
  ip?: string | undefined;
}

const notFound = () => new AppError(404, 'NOT_FOUND', 'User not found.');

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function statusFilter(status: ListUsersQuery['status']) {
  switch (status) {
    case 'invited':
      return { isActive: true, passwordHash: null };
    case 'active':
      return { isActive: true, passwordHash: mongoose.trusted({ $ne: null }) };
    case 'deactivated':
      return { isActive: false };
    default:
      return {};
  }
}

export function createUserService(deps: { env: Env; notifier: Notifier }) {
  const { env, notifier } = deps;

  async function findOr404(id: string): Promise<UserDocument> {
    const user = await UserModel.findById(id);
    if (!user) throw notFound();
    return user;
  }

  async function sendInvite(user: UserDocument, actor: Actor): Promise<string> {
    const token = await issueLinkToken({
      userId: user._id,
      purpose: 'invite',
      ttlMs: INVITE_TTL_MS,
      createdBy: actor.id,
    });
    const link = `${env.APP_URL}/accept-invite#token=${token}`;
    await notifier.notify({
      to: user.email,
      userId: user._id,
      templateKey: 'invite',
      data: { name: user.name, link },
      language: user.language,
    });
    return link;
  }

  /** Throws if the change would leave the firm with no active Admin. */
  async function assertAnotherAdmin(user: UserDocument): Promise<void> {
    if (user.role !== 'admin' || !user.isActive) return;
    const others = await UserModel.countDocuments({
      role: 'admin',
      isActive: true,
      _id: mongoose.trusted({ $ne: user._id }),
    });
    if (others === 0) {
      throw new AppError(409, 'LAST_ADMIN', 'The firm must keep at least one active Admin.');
    }
  }

  async function endSessions(user: UserDocument): Promise<void> {
    user.sessionVersion += 1;
    await user.save();
    await revokeAllSessions(user._id);
  }

  function record(actor: Actor, action: string, user: { _id: Types.ObjectId }, meta?: object) {
    return audit({
      action,
      entity: 'user',
      userId: actor.id,
      entityId: user._id,
      ip: actor.ip,
      meta: meta as Record<string, unknown> | undefined,
    });
  }

  return {
    /** Creates an invited user and emails them a link to choose a password. */
    async createUser(
      input: CreateUserRequest,
      actor: Actor,
    ): Promise<{ user: UserDto; inviteLink: string }> {
      if (await UserModel.exists({ email: input.email })) {
        throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');
      }

      let user: UserDocument;
      try {
        user = await UserModel.create({
          name: input.name,
          email: input.email,
          role: input.role,
          phone: input.phone ?? null,
          language: input.language ?? 'en',
          invitedBy: actor.id ?? null,
        });
      } catch (error) {
        // Two requests for the same email at once: the unique index stops the second.
        if ((error as { code?: number }).code === 11000) {
          throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');
        }
        throw error;
      }

      const inviteLink = await sendInvite(user, actor);
      await record(actor, 'user.create', user, { role: user.role });
      return { user: toUserDto(user), inviteLink };
    },

    /** Emails the first sign-in link to an account another module has just made or found. */
    async sendFirstInvite(user: UserDocument, actor: Actor): Promise<void> {
      await sendInvite(user, actor);
      await record(actor, 'user.invite', user);
    },

    async resendInvite(id: string, actor: Actor): Promise<void> {
      const user = await findOr404(id);
      if (!user.isActive) {
        throw new AppError(409, 'USER_DEACTIVATED', 'Reactivate this user before inviting them.');
      }
      if (user.passwordHash) {
        throw new AppError(409, 'ALREADY_ACTIVE', 'This user has already set a password.');
      }
      await sendInvite(user, actor);
      await record(actor, 'user.invite.resent', user);
    },

    async listUsers(query: ListUsersQuery): Promise<Paginated<UserDto>> {
      const filter = {
        ...(query.role && { role: query.role }),
        ...statusFilter(query.status),
        // The search text is escaped, so it always matches literally.
        ...(query.q && {
          $or: [
            { name: mongoose.trusted({ $regex: escapeRegex(query.q), $options: 'i' }) },
            { email: mongoose.trusted({ $regex: escapeRegex(query.q), $options: 'i' }) },
          ],
        }),
      };
      const [items, total] = await Promise.all([
        UserModel.find(filter)
          .sort({ createdAt: -1, _id: -1 })
          .skip((query.page - 1) * query.limit)
          .limit(query.limit)
          .lean(),
        UserModel.countDocuments(filter),
      ]);
      return { items: items.map(toUserDto), page: query.page, limit: query.limit, total };
    },

    async getUser(id: string, actor: Actor): Promise<UserDto> {
      const user = await findOr404(id);
      await record(actor, 'user.view', user);
      return toUserDto(user);
    },

    async updateUser(id: string, changes: UpdateUserRequest, actor: Actor): Promise<UserDto> {
      const user = await findOr404(id);
      const roleChanged = changes.role !== undefined && changes.role !== user.role;
      if (roleChanged) await assertAnotherAdmin(user);

      if (changes.name !== undefined) user.name = changes.name;
      if (changes.phone !== undefined) user.phone = changes.phone;
      if (changes.language !== undefined) user.language = changes.language;
      if (changes.role !== undefined) user.role = changes.role;
      await user.save();

      // A new role must not ride on an old session.
      if (roleChanged) await endSessions(user);
      await record(actor, 'user.update', user, { fields: Object.keys(changes) });
      return toUserDto(user);
    },

    async deactivateUser(id: string, actor: Actor): Promise<UserDto> {
      if (id === actor.id) {
        throw new AppError(
          409,
          'CANNOT_DEACTIVATE_SELF',
          'You cannot deactivate your own account.',
        );
      }
      const user = await findOr404(id);
      await assertAnotherAdmin(user);
      user.isActive = false;
      await endSessions(user);
      await record(actor, 'user.deactivate', user);
      return toUserDto(user);
    },

    async reactivateUser(id: string, actor: Actor): Promise<UserDto> {
      const user = await findOr404(id);
      user.isActive = true;
      user.failedLogins = 0;
      user.lockUntil = null;
      await user.save();
      await record(actor, 'user.reactivate', user);
      return toUserDto(user);
    },
  };
}

export type UserService = ReturnType<typeof createUserService>;
