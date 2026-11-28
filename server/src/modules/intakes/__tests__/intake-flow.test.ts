import {
  intakeResponseSchema,
  intakeSummarySchema,
  openCaseResponseSchema,
  paginatedSchema,
  type Intake,
} from '@casebridge/shared';
import type { Types } from 'mongoose';
import { beforeEach, describe, expect, it } from 'vitest';
import { data, errorCode } from '../../../test/booking.js';
import { useTestDatabase } from '../../../test/db.js';
import {
  createTestContext,
  createUser,
  signIn,
  signInAs,
  type TestAgent,
} from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/model.js';
import { ConsultationModel } from '../../bookings/model.js';
import { CaseModel } from '../../cases/model.js';
import { ClientModel } from '../../clients/model.js';
import { EnquiryModel } from '../../enquiries/model.js';
import type { UserDocument } from '../../users/model.js';
import { UserModel } from '../../users/model.js';
import { IntakeModel } from '../model.js';

useTestDatabase();

const context = createTestContext({ env: { LOGIN_RATE_LIMIT_MAX: '1000' } });
const { app, mailer, notifier } = context;

let staff: TestAgent;
let lawyer: TestAgent;
let lawyerUser: UserDocument;

beforeEach(async () => {
  mailer.sent.length = 0;
  staff = (await signInAs(app, 'staff')).agent;
  lawyerUser = await createUser({ role: 'lawyer', name: 'Zara Advocate' });
  lawyer = await signIn(app, lawyerUser);
});

const newEnquiry = () =>
  EnquiryModel.create({
    type: 'property',
    name: 'Visitor',
    email: 'visitor@example.test',
    message: 'A question about a plot.',
  });

interface Draft {
  name: string;
  aliases?: string[];
  email?: string | null;
  opposing?: { name: string; aliases?: string[] }[];
  facts?: string;
}

async function intakeBody(draft: Draft) {
  const enquiry = await newEnquiry();
  return {
    source: { type: 'enquiry', id: enquiry.id },
    client: {
      name: draft.name,
      aliases: draft.aliases ?? [],
      email:
        draft.email === undefined
          ? `${draft.name.toLowerCase().replace(/[^a-z]+/g, '.')}@example.test`
          : draft.email,
    },
    opposingParties: draft.opposing ?? [],
    caseType: 'property',
    facts: draft.facts ?? 'A dispute about a boundary wall.',
  };
}

const parse = (response: { body: unknown }) => intakeResponseSchema.parse(data(response)).intake;

async function createIntake(draft: Draft, agent = staff): Promise<Intake> {
  return parse(
    await agent
      .post('/api/v1/intakes')
      .send(await intakeBody(draft))
      .expect(201),
  );
}

const url = (intake: { id: string }, action = '') => `/api/v1/intakes/${intake.id}${action}`;

const check = async (intake: Intake, agent = staff) =>
  parse(await agent.post(url(intake, '/conflict-check')).expect(200));

const decide = (
  intake: Intake,
  decision: 'no_conflict' | 'conflict_found' = 'no_conflict',
  agent = lawyer,
) =>
  agent
    .patch(url(intake, '/decision'))
    .send({ decision, checkedAt: intake.conflictCheckedAt, note: 'Looked at every name.' });

const open = (intake: Intake, body: Record<string, unknown> = {}, agent = staff) =>
  agent
    .post(url(intake, '/open-case'))
    .send({ title: 'Boundary dispute', lawyerIds: [lawyerUser.id], ...body });

/** Checks, clears and opens: the shortest way to make an existing client with a case. */
async function openedCase(draft: Draft) {
  const checked = await check(await createIntake(draft));
  await decide(checked).expect(200);
  const response = await open(checked).expect(201);
  await notifier.idle();
  return openCaseResponseSchema.parse(data(response));
}

const warnings = (intake: Intake) => intake.hits.filter((hit) => hit.severity === 'warning');

describe('creating an intake', () => {
  it('records the client, the other side, the case type and the facts', async () => {
    const intake = await createIntake({ name: 'Sana Tariq', opposing: [{ name: 'Bilal Butt' }] });

    expect(intake).toMatchObject({
      status: 'draft',
      caseType: 'property',
      client: { name: 'Sana Tariq', kind: 'person' },
      opposingParties: [{ name: 'Bilal Butt', aliases: [] }],
      hits: [],
      decision: null,
      case: null,
    });
    expect(await AuditLogModel.countDocuments({ action: 'intake.create' })).toBe(1);
  });

  it('returns the existing intake when the source already has one', async () => {
    const body = await intakeBody({ name: 'Sana Tariq' });
    const first = parse(await staff.post('/api/v1/intakes').send(body).expect(201));

    const again = parse(await staff.post('/api/v1/intakes').send(body).expect(200));

    expect(again.id).toBe(first.id);
    expect(await IntakeModel.countDocuments()).toBe(1);
  });

  it('can start from a consultation, a lawyer only from their own', async () => {
    const other = await createUser({ role: 'lawyer' });
    const consultation = async (lawyerId: Types.ObjectId) => {
      const start = new Date('2026-12-01T04:00:00Z');
      const record = await ConsultationModel.create({
        lawyerId,
        start,
        end: new Date(start.getTime() + 30 * 60_000),
        units: [Math.floor(Math.random() * 1_000_000)],
        mode: 'in_person',
        status: 'confirmed',
        visitor: { name: 'Sana Tariq', email: 'sana@example.test', phone: '+92 300 1234567' },
      });
      return record.id;
    };
    const body = async (lawyerId: Types.ObjectId) => ({
      ...(await intakeBody({ name: 'Sana Tariq' })),
      source: { type: 'consultation', id: await consultation(lawyerId) },
    });

    await lawyer
      .post('/api/v1/intakes')
      .send(await body(other._id))
      .expect(403);
    await lawyer
      .post('/api/v1/intakes')
      .send(await body(lawyerUser._id))
      .expect(201);
  });

  it('needs a real source and valid names', async () => {
    const body = await intakeBody({ name: 'Sana Tariq' });

    await staff
      .post('/api/v1/intakes')
      .send({ ...body, source: { type: 'enquiry', id: '000000000000000000000001' } })
      .expect(404);
    await staff
      .post('/api/v1/intakes')
      .send({ ...body, client: { name: '' } })
      .expect(400);
    await staff
      .post('/api/v1/intakes')
      .send({ ...body, opposingParties: [{ name: ' ' }] })
      .expect(400);
  });

  it('lists intakes newest first and shows one, recording the view', async () => {
    const first = await createIntake({ name: 'First Person' });
    await createIntake({ name: 'Second Person' });

    const list = await lawyer.get('/api/v1/intakes').expect(200);
    const checkedOnly = await lawyer.get('/api/v1/intakes?status=checked').expect(200);

    const page = paginatedSchema(intakeSummarySchema).parse(data(list));
    expect(page.items.map((item) => item.clientName)).toEqual(['Second Person', 'First Person']);
    expect(paginatedSchema(intakeSummarySchema).parse(data(checkedOnly)).total).toBe(0);
    await staff.get(url(first)).expect(200);
    expect(await AuditLogModel.countDocuments({ action: 'intake.view' })).toBe(1);
  });
});

describe('the conflict check', () => {
  it('warns when an opposing party is already a client, and says why', async () => {
    const existing = await openedCase({ name: 'Muhammad Aslam' });
    const intake = await createIntake({
      name: 'Sana Tariq',
      opposing: [{ name: 'Mohd. Aslam' }],
    });

    const checked = await check(intake);

    expect(checked.status).toBe('checked');
    expect(warnings(checked)).toHaveLength(1);
    expect(warnings(checked)[0]).toMatchObject({
      subject: { role: 'opposing', name: 'Mohd. Aslam' },
      match: {
        name: 'Muhammad Aslam',
        role: 'client',
        source: 'client',
        caseNumbers: [existing.intake.case?.caseNumber],
        contacts: ['Zara Advocate'],
      },
      strength: 'exact',
      reasons: [{ code: 'spelling', pairs: [['mohd', 'muhammad']] }],
    });
    // The check names the other record but gives nothing about its matter.
    expect(JSON.stringify(checked.hits)).not.toContain('boundary wall');
  });

  it('warns when the new client was on the other side of a case', async () => {
    await openedCase({ name: 'Sana Tariq', opposing: [{ name: 'Basheer Awan' }] });

    const checked = await check(await createIntake({ name: 'Bashir Awan' }));

    expect(warnings(checked)).toEqual([
      expect.objectContaining({
        match: expect.objectContaining({ role: 'opposing', source: 'case' }) as unknown,
        strength: 'strong',
      }),
    ]);
  });

  it('searches people from other intakes, with their other spellings', async () => {
    await createIntake({ name: 'Zulfiqar Ali', aliases: ['ذوالفقار علی'] });

    const checked = await check(
      await createIntake({ name: 'Sana Tariq', opposing: [{ name: 'ذوالفقار علی' }] }),
    );

    expect(warnings(checked)[0]).toMatchObject({
      match: { role: 'prospective', source: 'intake', caseNumbers: [] },
      reasons: expect.arrayContaining([expect.objectContaining({ code: 'alias' })]) as unknown,
    });
  });

  it('shows a returning client as information, not a warning', async () => {
    await openedCase({ name: 'Sana Tariq' });

    const checked = await check(await createIntake({ name: 'Sana Tariq' }));

    expect(warnings(checked)).toEqual([]);
    expect(checked.hits).toEqual([
      expect.objectContaining({ severity: 'info', strength: 'exact' }),
    ]);
  });

  it('finds nothing when no name is alike', async () => {
    await openedCase({ name: 'Muhammad Aslam', opposing: [{ name: 'Hina Mirza' }] });

    const checked = await check(
      await createIntake({ name: 'Sana Tariq', opposing: [{ name: 'Muhammad Akram' }] }),
    );

    expect(checked).toMatchObject({ status: 'checked', hits: [] });
    expect(checked.conflictCheckedAt).not.toBeNull();
  });

  it('records that it was run', async () => {
    await check(await createIntake({ name: 'Sana Tariq' }), lawyer);

    expect(await AuditLogModel.countDocuments({ action: 'intake.conflict_check' })).toBe(1);
  });
});

describe('the Lawyer’s decision', () => {
  it('is for Lawyers only', async () => {
    const checked = await check(await createIntake({ name: 'Sana Tariq' }));
    const admin = (await signInAs(app, 'admin')).agent;

    await decide(checked, 'no_conflict', staff).expect(403);
    await decide(checked, 'no_conflict', admin).expect(403);
    const decided = parse(await decide(checked).expect(200));

    expect(decided).toMatchObject({
      status: 'cleared',
      decision: 'no_conflict',
      decidedByName: 'Zara Advocate',
      decisionNote: 'Looked at every name.',
    });
    expect(await AuditLogModel.countDocuments({ action: 'intake.cleared' })).toBe(1);
  });

  it('needs a check first', async () => {
    const intake = await createIntake({ name: 'Sana Tariq' });

    const response = await lawyer
      .patch(url(intake, '/decision'))
      .send({ decision: 'no_conflict', checkedAt: new Date().toISOString() })
      .expect(409);

    expect(errorCode(response)).toBe('CHECK_REQUIRED');
  });

  it('is refused for a check that has since been replaced', async () => {
    const seen = await check(await createIntake({ name: 'Sana Tariq' }));
    await new Promise((resolve) => setTimeout(resolve, 5));
    await check(seen);

    const response = await decide(seen).expect(409);

    expect(errorCode(response)).toBe('CHECK_CHANGED');
  });

  it('is cleared when a name changes, but not when only the facts do', async () => {
    const checked = await check(await createIntake({ name: 'Sana Tariq' }));
    await decide(checked).expect(200);

    const sameNames = parse(
      await staff.patch(url(checked)).send({ facts: 'More detail.' }).expect(200),
    );
    expect(sameNames).toMatchObject({ status: 'cleared', decision: 'no_conflict' });

    const newName = parse(
      await staff
        .patch(url(checked))
        .send({ opposingParties: [{ name: 'Someone New' }] })
        .expect(200),
    );
    expect(newName).toMatchObject({
      status: 'draft',
      decision: null,
      conflictCheckedAt: null,
      hits: [],
    });
  });
});

describe('opening a case', () => {
  it('is blocked until a Lawyer clears an opposing party who is a client', async () => {
    await openedCase({ name: 'Muhammad Aslam' });
    const intake = await createIntake({
      name: 'Sana Tariq',
      opposing: [{ name: 'Mohammad Aslam' }],
    });
    const casesBefore = await CaseModel.countDocuments();

    expect(errorCode(await open(intake).expect(409))).toBe('CHECK_REQUIRED');
    const checked = await check(intake);
    expect(warnings(checked)).toHaveLength(1);
    expect(errorCode(await open(checked).expect(409))).toBe('CONFLICT_NOT_CLEARED');
    await decide(checked, 'conflict_found').expect(200);
    expect(errorCode(await open(checked).expect(409))).toBe('CONFLICT_NOT_CLEARED');
    expect(await CaseModel.countDocuments()).toBe(casesBefore);
    expect(await UserModel.countDocuments({ email: checked.client.email })).toBe(0);

    await decide(checked, 'no_conflict').expect(200);
    await open(checked).expect(201);
    expect(await CaseModel.countDocuments()).toBe(casesBefore + 1);
  });

  it('creates the case, the client and the invite, once', async () => {
    const checked = await check(
      await createIntake({ name: 'Sana Tariq', opposing: [{ name: 'Bilal Butt' }] }),
    );
    await decide(checked).expect(200);

    const response = await open(checked, { court: 'Civil Court, Lahore' }).expect(201);
    await notifier.idle();

    const result = openCaseResponseSchema.parse(data(response));
    expect(result.invite).toBe('sent');
    expect(result.intake).toMatchObject({
      status: 'opened',
      case: { title: 'Boundary dispute' },
    });
    expect(result.intake.case?.caseNumber).toMatch(/^\d{4}-0001$/);
    const account = await UserModel.findOne({ email: 'sana.tariq@example.test' }).lean();
    expect(account).toMatchObject({ role: 'client', passwordHash: null, isActive: true });
    const client = await ClientModel.findOne({ userId: account?._id }).lean();
    expect(client).toMatchObject({ name: 'Sana Tariq' });
    const opened = await CaseModel.findOne().lean();
    expect(opened).toMatchObject({
      type: 'property',
      status: 'open',
      court: 'Civil Court, Lahore',
      opposingParties: [expect.objectContaining({ name: 'Bilal Butt' })],
    });
    expect(opened?.clientIds.map(String)).toEqual([String(client?._id)]);
    expect(opened?.lawyerIds.map(String)).toEqual([lawyerUser.id]);
    const invites = mailer.sent.filter((mail) => mail.to === 'sana.tariq@example.test');
    expect(invites).toHaveLength(1);
    expect(invites[0]?.text).toContain('/accept-invite#token=');
    expect(await AuditLogModel.countDocuments({ action: 'case.create' })).toBe(1);
  });

  it('links the consultation to the new client', async () => {
    const start = new Date('2026-12-01T04:00:00Z');
    const consultation = await ConsultationModel.create({
      lawyerId: lawyerUser._id,
      start,
      end: new Date(start.getTime() + 30 * 60_000),
      units: [1],
      mode: 'in_person',
      status: 'confirmed',
      visitor: { name: 'Sana Tariq', email: 'sana@example.test', phone: '+92 300 1234567' },
    });
    const body = {
      ...(await intakeBody({ name: 'Sana Tariq' })),
      source: { type: 'consultation', id: consultation.id },
    };
    const checked = await check(parse(await staff.post('/api/v1/intakes').send(body).expect(201)));
    await decide(checked).expect(200);

    await open(checked).expect(201);

    const client = await ClientModel.findOne().lean();
    const linked = await ConsultationModel.findById(consultation._id).lean();
    expect(String(linked?.clientId)).toBe(String(client?._id));
  });

  it('numbers cases in order', async () => {
    const first = await openedCase({ name: 'First Person' });
    const second = await openedCase({ name: 'Second Person' });

    expect(second.intake.case?.caseNumber.slice(-4)).toBe('0002');
    expect(first.intake.case?.caseNumber).not.toBe(second.intake.case?.caseNumber);
  });

  it('gives a returning client the new case without a second invite or record', async () => {
    await openedCase({ name: 'Sana Tariq' });
    await UserModel.updateOne({ email: 'sana.tariq@example.test' }, { passwordHash: 'set' });
    mailer.sent.length = 0;

    const second = await openedCase({ name: 'Sana Tariq' });

    expect(second.invite).toBe('already_active');
    expect(mailer.sent).toHaveLength(0);
    expect(await ClientModel.countDocuments()).toBe(1);
    expect(await UserModel.countDocuments({ email: 'sana.tariq@example.test' })).toBe(1);
    expect(await CaseModel.countDocuments()).toBe(2);
  });

  it.each<[string, () => Promise<unknown>, string]>([
    [
      'a member of the firm',
      () => createUser({ role: 'staff', email: 'shared@example.test', name: 'Sana Tariq' }),
      'EMAIL_BELONGS_TO_TEAM',
    ],
    [
      'a differently named client',
      () => createUser({ role: 'client', email: 'shared@example.test', name: 'Hina Mirza' }),
      'EMAIL_BELONGS_TO_OTHER_CLIENT',
    ],
    [
      'a deactivated account',
      () =>
        createUser({
          role: 'client',
          email: 'shared@example.test',
          name: 'Sana Tariq',
          isActive: false,
        }),
      'CLIENT_ACCOUNT_DEACTIVATED',
    ],
  ])('refuses an email that belongs to %s, and changes nothing', async (_who, arrange, code) => {
    await arrange();
    const checked = await check(
      await createIntake({ name: 'Sana Tariq', email: 'shared@example.test' }),
    );
    await decide(checked).expect(200);

    expect(errorCode(await open(checked).expect(409))).toBe(code);
    expect(await CaseModel.countDocuments()).toBe(0);
    expect(await ClientModel.countDocuments()).toBe(0);
    expect((await IntakeModel.findById(checked.id).lean())?.status).toBe('cleared');
  });

  it('needs an email for the invite', async () => {
    const checked = await check(await createIntake({ name: 'Sana Tariq', email: null }));
    await decide(checked).expect(200);

    expect(errorCode(await open(checked).expect(409))).toBe('CLIENT_EMAIL_REQUIRED');
  });

  it('needs a title and an active Lawyer', async () => {
    const checked = await check(await createIntake({ name: 'Sana Tariq' }));
    await decide(checked).expect(200);
    const clerk = await createUser({ role: 'staff' });

    await open(checked, { title: ' ' }).expect(400);
    await open(checked, { lawyerIds: [] }).expect(400);
    await open(checked, { lawyerIds: [clerk.id] }).expect(400);
    expect(await CaseModel.countDocuments()).toBe(0);
  });

  it('asks for a new decision when a conflicting record appeared since', async () => {
    const checked = await check(
      await createIntake({ name: 'Sana Tariq', opposing: [{ name: 'Muhammad Aslam' }] }),
    );
    await decide(checked).expect(200);
    await openedCase({ name: 'Muhammad Aslam' });
    const casesBefore = await CaseModel.countDocuments();

    expect(errorCode(await open(checked).expect(409))).toBe('NEW_CONFLICT_HITS');

    expect(await CaseModel.countDocuments()).toBe(casesBefore);
    const again = parse(await staff.get(url(checked)).expect(200));
    expect(again).toMatchObject({ status: 'checked', decision: null });
    expect(warnings(again).length).toBeGreaterThan(0);
  });

  it('opens one case however many times it is asked at once', async () => {
    const checked = await check(await createIntake({ name: 'Sana Tariq' }));
    await decide(checked).expect(200);

    const responses = await Promise.all([open(checked), open(checked), open(checked)]);

    expect(responses.map((response) => response.status).sort()).toEqual([201, 409, 409]);
    expect(await CaseModel.countDocuments()).toBe(1);
    expect(await ClientModel.countDocuments()).toBe(1);
  });

  it('closes the intake to further changes', async () => {
    const { intake } = await openedCase({ name: 'Sana Tariq' });

    for (const response of [
      await staff.patch(url(intake)).send({ facts: 'x' }),
      await staff.post(url(intake, '/conflict-check')),
      await decide(intake, 'conflict_found'),
      await open(intake),
    ]) {
      expect(response.status).toBe(409);
      expect(errorCode(response)).toBe('CASE_ALREADY_OPENED');
    }
  });

  it('lists active lawyers to choose from', async () => {
    await createUser({ role: 'lawyer', name: 'Gone', isActive: false });

    const response = await staff.get('/api/v1/intakes/lawyers').expect(200);

    expect(data(response).lawyers).toEqual([{ id: lawyerUser.id, name: 'Zara Advocate' }]);
  });
});
