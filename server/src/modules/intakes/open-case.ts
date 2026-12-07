/**
 * Opening a case: only from an intake a Lawyer has cleared. The check is run once more, so a
 * conflict that appeared after the decision blocks it. The client, their account, the case and the
 * intake change together or not at all; the invite is emailed afterwards.
 */
import type { OpenCase, OpenCaseResponse } from '@casebridge/shared';
import mongoose, { type ClientSession } from 'mongoose';
import type { Env } from '../../config/env.js';
import { isDuplicateKey } from '../../lib/duplicate.js';
import { karachiDate } from '../../lib/time.js';
import { AppError } from '../../middleware/errors.js';
import { audit } from '../audit/service.js';
import { ConsultationModel } from '../bookings/model.js';
import { CaseModel, nextCaseNumber } from '../cases/model.js';
import { recordEvent } from '../cases/timeline.service.js';
import { ClientModel } from '../clients/model.js';
import type { Notifier } from '../notify/notifier.js';
import { UserModel } from '../users/model.js';
import { createUserService, type Actor } from '../users/service.js';
import { runConflictCheck } from './conflicts.js';
import { toIntakeDto } from './dto.js';
import { errors } from './errors.js';
import { matchNames } from './matching/match.js';
import { IntakeModel, type Intake, type StoredHit } from './model.js';
import { recordIntake } from './service.js';

async function assertLawyers(ids: string[]): Promise<void> {
  const found = await UserModel.countDocuments({
    _id: mongoose.trusted({ $in: ids }),
    role: 'lawyer',
    isActive: true,
  });
  if (found !== ids.length) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request', [
      { path: 'body.lawyerIds', message: 'validation.required' },
    ]);
  }
}

/**
 * The account and client record for the intake's client: found by email, or made. An email held by
 * someone else is refused, because the account would see the case.
 */
async function clientFor(details: Intake['client'], email: string, session: ClientSession) {
  const existing = await UserModel.findOne({ email }).session(session);
  if (existing) {
    if (existing.role !== 'client') throw errors.emailOfTeam();
    if (!existing.isActive) throw errors.accountDeactivated();
  }
  const record = existing
    ? await ClientModel.findOne({ userId: existing._id }).session(session)
    : null;
  if (existing) {
    const known = record ?? { name: existing.name, aliases: [] };
    const match = matchNames(
      { name: details.name, aliases: [...details.aliases] },
      { name: known.name, aliases: [...known.aliases] },
    );
    // A merely possible match is not enough to hand someone access to a case.
    if (!match || match.strength === 'possible') throw errors.emailOfOtherClient();
  }

  const user =
    existing ??
    new UserModel({ name: details.name, email, role: 'client', phone: details.phone ?? null });
  if (!existing) await user.save({ session });

  const client =
    record ??
    new ClientModel({
      userId: user._id,
      kind: details.kind,
      name: details.name,
      aliases: [...details.aliases],
      email,
      phone: details.phone ?? null,
    });
  if (!record) await client.save({ session });

  return { user, client, userCreated: !existing, clientCreated: !record };
}

export function createOpenCaseService(deps: { env: Env; notifier: Notifier }) {
  const users = createUserService(deps);

  return async function openCase(
    id: string,
    input: OpenCase,
    actor: Actor,
  ): Promise<OpenCaseResponse> {
    const intake = await IntakeModel.findById(id).lean();
    if (!intake) throw errors.notFound();
    if (intake.caseId) throw errors.alreadyOpened();
    if (!intake.conflictCheckedAt) throw errors.checkRequired();
    if (intake.conflictDecision !== 'no_conflict') throw errors.notCleared();
    if (!intake.client.email) throw errors.emailRequired();
    const lawyerIds = [...new Set(input.lawyerIds)];
    await assertLawyers(lawyerIds);

    // Anything the Lawyer has not seen sends the intake back to them.
    const seen = new Set((intake.conflictHits as StoredHit[]).map((hit) => hit.key));
    const current = await runConflictCheck(intake);
    if (current.some((hit) => hit.severity === 'warning' && !seen.has(hit.key))) {
      await IntakeModel.updateOne(
        { _id: id, caseId: null },
        {
          status: 'checked',
          conflictCheckedAt: new Date(),
          conflictHits: current,
          conflictDecision: null,
          decisionNote: '',
          decidedBy: null,
          decidedAt: null,
        },
      );
      await recordIntake(actor, 'intake.conflict_check', intake._id);
      throw errors.newHits();
    }

    const result = await mongoose.connection
      .transaction(async (session) => {
        // Claiming the intake first means only one of two simultaneous requests goes on.
        const claimed = await IntakeModel.findOneAndUpdate(
          {
            _id: id,
            caseId: null,
            status: 'cleared',
            conflictCheckedAt: intake.conflictCheckedAt,
          },
          { status: 'opened' },
          { session, returnDocument: 'after' },
        ).lean();
        if (!claimed) {
          const now = await IntakeModel.findById(id, { caseId: 1 }).session(session).lean();
          throw now?.caseId ? errors.alreadyOpened() : errors.checkChanged();
        }

        // The details as claimed: an address corrected a moment ago is the one that is used.
        const { email } = claimed.client;
        if (!email) throw errors.emailRequired();
        const party = await clientFor(claimed.client, email, session);
        const now = new Date();
        const [opened] = await CaseModel.create(
          [
            {
              caseNumber: await nextCaseNumber(karachiDate(now).slice(0, 4), session),
              title: input.title,
              court: input.court,
              type: claimed.caseType,
              clientIds: [party.client._id],
              lawyerIds,
              opposingParties: claimed.opposingParties.map((p) => ({
                name: p.name,
                aliases: [...p.aliases],
              })),
              intakeId: claimed._id,
              openedAt: now,
            },
          ],
          { session },
        );
        const created = opened as NonNullable<typeof opened>;
        await recordEvent(session, {
          caseId: created._id,
          type: 'case_opened',
          date: now,
          visibleToClient: true,
          createdBy: actor.id,
        });
        await IntakeModel.updateOne(
          { _id: id },
          { caseId: created._id, clientId: party.client._id },
          { session },
        );
        if (claimed.source.type === 'consultation') {
          await ConsultationModel.updateOne(
            { _id: claimed.source.id },
            { clientId: party.client._id },
            { session },
          );
        }
        return { ...party, caseId: created._id };
      })
      .catch((error: unknown) => {
        // Someone created the account between the check and the write.
        if (isDuplicateKey(error, 'email')) throw errors.checkChanged();
        throw error;
      });

    const record = (action: string, entity: string, entityId: unknown) =>
      audit({ action, entity, entityId: entityId as string, userId: actor.id, ip: actor.ip });
    if (result.userCreated) await record('user.create', 'user', result.user._id);
    if (result.clientCreated) await record('client.create', 'client', result.client._id);
    await record('case.create', 'case', result.caseId);
    await recordIntake(actor, 'intake.open_case', intake._id);

    const invite = result.user.passwordHash ? 'already_active' : 'sent';
    if (invite === 'sent') await users.sendFirstInvite(result.user, actor);

    const updated = await IntakeModel.findById(id).lean();
    if (!updated) throw errors.notFound();
    return { intake: await toIntakeDto(updated), invite };
  };
}

export type OpenCaseService = ReturnType<typeof createOpenCaseService>;
