import {
  MANUAL_EVENT_TYPES,
  type CaseDetail,
  type CaseEvent as CaseEventDto,
  type CaseNote as CaseNoteDto,
  type CaseSummary,
} from '@casebridge/shared';
import mongoose, { type Types } from 'mongoose';
import { ClientModel } from '../clients/model.js';
import { upcomingHearings } from '../hearings/queries.js';
import { UserModel } from '../users/model.js';
import type { CaseActor, StoredCase } from './access.js';
import type { CaseEvent } from './events.model.js';
import type { CaseNote } from './notes.model.js';

type Names = Map<string, string>;

export async function userNames(ids: unknown[]): Promise<Names> {
  const users = await UserModel.find(
    { _id: mongoose.trusted({ $in: ids.filter(Boolean) }) },
    { name: 1 },
  ).lean();
  return new Map(users.map((user) => [user._id.toString(), user.name]));
}

export async function clientNames(ids: unknown[]): Promise<Names> {
  const clients = await ClientModel.find(
    { _id: mongoose.trusted({ $in: ids.filter(Boolean) }) },
    { name: 1 },
  ).lean();
  return new Map(clients.map((client) => [client._id.toString(), client.name]));
}

export const peopleOf = (names: Names, ids: Types.ObjectId[]) =>
  ids.map((id) => ({ id: id.toString(), name: names.get(id.toString()) ?? '' }));

export async function namesForCases(records: StoredCase[]) {
  const [clients, lawyers] = await Promise.all([
    clientNames(records.flatMap((record) => record.clientIds)),
    userNames(records.flatMap((record) => record.lawyerIds)),
  ]);
  return { clients, lawyers };
}

export function toSummary(
  record: StoredCase,
  names: { clients: Names; lawyers: Names },
): CaseSummary {
  return {
    id: record._id.toString(),
    caseNumber: record.caseNumber,
    courtCaseNumber: record.courtCaseNumber ?? null,
    title: record.title,
    type: record.type,
    status: record.status,
    court: record.court ?? null,
    clients: peopleOf(names.clients, record.clientIds),
    lawyers: peopleOf(names.lawyers, record.lawyerIds),
    openedAt: record.openedAt.toISOString(),
    isActive: record.isActive !== false,
  };
}

export async function toDetail(record: StoredCase): Promise<CaseDetail> {
  const [next] = await upcomingHearings(record._id, 1);
  return {
    nextHearing: next
      ? { date: next.date, time: next.time ?? null, court: next.court ?? null }
      : null,
    ...toSummary(record, await namesForCases([record])),
    judge: record.judge ?? null,
    opposingParties: record.opposingParties.map((p) => ({ name: p.name, aliases: [...p.aliases] })),
    closedAt: record.closedAt?.toISOString() ?? null,
    intakeId: record.intakeId?.toString() ?? null,
  };
}

export function toEventHearing(about: CaseEvent['hearing']): CaseEventDto['hearing'] {
  if (!about) return null;
  return {
    date: about.date,
    time: about.time ?? null,
    court: about.court ?? null,
    previousDate: about.previousDate ?? null,
    previousTime: about.previousTime ?? null,
  };
}

export function toEventDto(event: CaseEvent & { _id: Types.ObjectId }, names: Names): CaseEventDto {
  return {
    id: event._id.toString(),
    type: event.type,
    title: event.title,
    date: event.date.toISOString(),
    visibleToClient: event.visibleToClient,
    createdByName: names.get(String(event.createdBy)) ?? null,
    manual: (MANUAL_EVENT_TYPES as readonly string[]).includes(event.type),
    hearing: toEventHearing(event.hearing),
  };
}

export function toNoteDto(
  note: CaseNote & { _id: Types.ObjectId; createdAt: Date },
  names: Names,
  actor: CaseActor,
): CaseNoteDto {
  return {
    id: note._id.toString(),
    body: note.body,
    authorName: names.get(note.authorId.toString()) ?? null,
    createdAt: note.createdAt.toISOString(),
    mayHide: actor.role === 'admin' || note.authorId.toString() === actor.id,
  };
}
