/**
 * The conflict check: every name in an intake against every client, every opposing party in a case
 * and every person in another intake. All names are compared in memory, so no spelling can be
 * missed by a database filter; a firm of this size has a few thousand at most.
 */
import type { ConflictHit, MatchStrength } from '@casebridge/shared';
import mongoose, { type Types } from 'mongoose';
import { CaseModel } from '../cases/model.js';
import { ClientModel } from '../clients/model.js';
import { UserModel } from '../users/model.js';
import { matchPrepared, prepare, type NamedParty, type PreparedParty } from './matching/match.js';
import { IntakeModel, type StoredHit } from './model.js';

export interface CheckedIntake {
  _id: Types.ObjectId;
  client: NamedParty;
  opposingParties: NamedParty[];
}

interface Candidate {
  id: string;
  name: string;
  prepared: PreparedParty;
  role: ConflictHit['match']['role'];
  source: ConflictHit['match']['source'];
  caseNumbers: string[];
  /** Ids of the people in the firm who know the record. */
  contactIds: string[];
}

const RANK: Record<MatchStrength, number> = { exact: 0, strong: 1, possible: 2 };

const plain = (party: NamedParty): NamedParty => ({
  name: party.name,
  aliases: [...party.aliases],
});

async function candidates(excludeIntake: Types.ObjectId): Promise<Candidate[]> {
  const [clients, cases, intakes] = await Promise.all([
    ClientModel.find({}, { name: 1, aliases: 1 }).lean(),
    CaseModel.find({}, { caseNumber: 1, clientIds: 1, lawyerIds: 1, opposingParties: 1 }).lean(),
    // An intake with a case is already covered by the case and its client.
    IntakeModel.find(
      { _id: mongoose.trusted({ $ne: excludeIntake }), caseId: null },
      { client: 1, opposingParties: 1, createdBy: 1 },
    ).lean(),
  ]);

  const candidate = (
    id: unknown,
    party: NamedParty,
    rest: Pick<Candidate, 'role' | 'source' | 'caseNumbers' | 'contactIds'>,
  ): Candidate => ({ id: String(id), name: party.name, prepared: prepare(plain(party)), ...rest });

  return [
    ...clients.map((client) => {
      const theirs = cases.filter((c) => c.clientIds.some((id) => id.equals(client._id)));
      return candidate(client._id, client, {
        role: 'client',
        source: 'client',
        caseNumbers: theirs.map((c) => c.caseNumber),
        contactIds: theirs.flatMap((c) => c.lawyerIds.map(String)),
      });
    }),
    ...cases.flatMap((record) =>
      record.opposingParties.map((party) =>
        candidate(record._id, party, {
          role: 'opposing',
          source: 'case',
          caseNumbers: [record.caseNumber],
          contactIds: record.lawyerIds.map(String),
        }),
      ),
    ),
    ...intakes.flatMap((record) => {
      const from = {
        source: 'intake' as const,
        caseNumbers: [],
        contactIds: [String(record.createdBy)],
      };
      return [
        ...(record.client
          ? [candidate(record._id, record.client, { ...from, role: 'prospective' })]
          : []),
        ...record.opposingParties.map((party) =>
          candidate(record._id, party, { ...from, role: 'opposing' }),
        ),
      ];
    }),
  ];
}

/** The two are on opposite sides: acting for one would mean acting against the other. */
function isOpposed(subject: ConflictHit['subject']['role'], match: Candidate['role']): boolean {
  return subject === 'opposing' ? match !== 'opposing' : match === 'opposing';
}

export async function runConflictCheck(intake: CheckedIntake): Promise<StoredHit[]> {
  const records = await candidates(intake._id);
  const subjects = [
    { role: 'client' as const, party: plain(intake.client) },
    ...intake.opposingParties.map((party) => ({ role: 'opposing' as const, party: plain(party) })),
  ];

  const found = subjects.flatMap(({ role, party }) => {
    const prepared = prepare(party);
    return records.flatMap((record) => {
      const match = matchPrepared(prepared, record.prepared);
      return match ? [{ role, party, prepared, record, match }] : [];
    });
  });

  const contactIds = [...new Set(found.flatMap((hit) => hit.record.contactIds))];
  const users = await UserModel.find(
    { _id: mongoose.trusted({ $in: contactIds }) },
    { name: 1 },
  ).lean();
  const names = new Map(users.map((user) => [user._id.toString(), user.name]));

  const hits = found.map(({ role, party, prepared, record, match }): StoredHit => {
    const written = (p: PreparedParty) => p.spellings[0]?.form.plain ?? '';
    return {
      key: [
        role,
        written(prepared),
        record.source,
        record.id,
        record.role,
        written(record.prepared),
      ].join('|'),
      subject: { role, name: party.name },
      match: {
        name: record.name,
        role: record.role,
        source: record.source,
        caseNumbers: record.caseNumbers,
        contacts: [...new Set(record.contactIds)].flatMap((id) => names.get(id) ?? []),
      },
      strength: match.strength,
      severity: isOpposed(role, record.role) ? 'warning' : 'info',
      reasons: match.reasons,
    };
  });

  // Warnings first, then the closest matches.
  return hits.sort(
    (a, b) =>
      Number(a.severity === 'info') - Number(b.severity === 'info') ||
      RANK[a.strength] - RANK[b.strength] ||
      a.match.name.localeCompare(b.match.name, 'en'),
  );
}
