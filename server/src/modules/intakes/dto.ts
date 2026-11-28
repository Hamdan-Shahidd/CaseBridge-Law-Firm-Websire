import type { Intake as IntakeDto, IntakeSummary } from '@casebridge/shared';
import mongoose, { type Types } from 'mongoose';
import { CaseModel } from '../cases/model.js';
import { UserModel } from '../users/model.js';
import type { Intake, StoredHit } from './model.js';

export type StoredIntake = Intake & { _id: Types.ObjectId; createdAt: Date };

export async function userNames(ids: unknown[]): Promise<Map<string, string>> {
  const users = await UserModel.find(
    { _id: mongoose.trusted({ $in: ids.filter(Boolean) }) },
    { name: 1 },
  ).lean();
  return new Map(users.map((user) => [user._id.toString(), user.name]));
}

export function toSummary(intake: StoredIntake, names: Map<string, string>): IntakeSummary {
  return {
    id: intake._id.toString(),
    clientName: intake.client.name,
    caseType: intake.caseType,
    status: intake.status,
    createdByName: names.get(String(intake.createdBy)) ?? null,
    createdAt: intake.createdAt.toISOString(),
  };
}

const party = (p: { name: string; aliases: string[] }) => ({
  name: p.name,
  aliases: [...p.aliases],
});

export async function toIntakeDto(intake: StoredIntake): Promise<IntakeDto> {
  const [names, opened] = await Promise.all([
    userNames([intake.createdBy, intake.decidedBy]),
    intake.caseId
      ? CaseModel.findById(intake.caseId, { caseNumber: 1, title: 1 }).lean()
      : Promise.resolve(null),
  ]);
  return {
    id: intake._id.toString(),
    source: { type: intake.source.type, id: intake.source.id.toString() },
    client: {
      ...party(intake.client),
      kind: intake.client.kind,
      email: intake.client.email ?? null,
      phone: intake.client.phone ?? null,
    },
    opposingParties: intake.opposingParties.map(party),
    caseType: intake.caseType,
    facts: intake.facts,
    status: intake.status,
    conflictCheckedAt: intake.conflictCheckedAt?.toISOString() ?? null,
    // The key is internal.
    hits: (intake.conflictHits as StoredHit[]).map(
      ({ subject, match, strength, severity, reasons }) => ({
        subject,
        match,
        strength,
        severity,
        reasons,
      }),
    ),
    decision: intake.conflictDecision ?? null,
    decisionNote: intake.decisionNote,
    decidedByName: names.get(String(intake.decidedBy)) ?? null,
    decidedAt: intake.decidedAt?.toISOString() ?? null,
    case: opened
      ? { id: opened._id.toString(), caseNumber: opened.caseNumber, title: opened.title }
      : null,
    createdByName: names.get(String(intake.createdBy)) ?? null,
    createdAt: intake.createdAt.toISOString(),
  };
}
