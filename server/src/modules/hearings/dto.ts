import type { Hearing as HearingDto } from '@casebridge/shared';
import mongoose from 'mongoose';
import { userNames } from '../cases/dto.js';
import { CaseModel } from '../cases/model.js';
import type { StoredHearing } from './model.js';

/** Hearings as the firm sees them, with their cases' numbers, titles and lawyers. */
export async function toDtos(hearings: StoredHearing[]): Promise<HearingDto[]> {
  const cases = await CaseModel.find(
    { _id: mongoose.trusted({ $in: hearings.map((h) => h.caseId) }) },
    { caseNumber: 1, title: 1, lawyerIds: 1 },
  ).lean();
  const byId = new Map(cases.map((record) => [record._id.toString(), record]));
  const names = await userNames([
    ...cases.flatMap((record) => record.lawyerIds),
    ...hearings.flatMap((hearing) => hearing.history.map((change) => change.changedBy)),
  ]);

  return hearings.map((hearing) => {
    const record = byId.get(hearing.caseId.toString());
    return {
      id: hearing._id.toString(),
      caseId: hearing.caseId.toString(),
      caseNumber: record?.caseNumber ?? '',
      caseTitle: record?.title ?? '',
      date: hearing.date,
      time: hearing.time ?? null,
      court: hearing.court ?? null,
      purpose: hearing.purpose,
      status: hearing.status,
      outcome: hearing.outcome ?? null,
      cancelReason: hearing.cancelReason ?? null,
      sequence: hearing.sequence,
      lawyers: (record?.lawyerIds ?? []).map((id) => ({
        id: id.toString(),
        name: names.get(id.toString()) ?? '',
      })),
      history: hearing.history.map((change) => ({
        oldDate: change.oldDate,
        oldTime: change.oldTime ?? null,
        newDate: change.newDate,
        newTime: change.newTime ?? null,
        reason: change.reason,
        changedByName: names.get(change.changedBy.toString()) ?? null,
        changedAt: change.changedAt.toISOString(),
      })),
    };
  });
}

export async function toDto(hearing: StoredHearing): Promise<HearingDto> {
  const [dto] = await toDtos([hearing]);
  return dto as HearingDto;
}
