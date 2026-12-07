/**
 * A lived-in demo firm: a team, five lawyers, twenty clients, fifteen cases with hearings over the
 * next six weeks, checklists, messages, bookings and enquiries. All of it is made up.
 */
import mongoose from 'mongoose';
import type { Env } from '../../config/env.js';
import { karachiDate } from '../../lib/time.js';
import { hashPassword } from '../../modules/auth/passwords.js';
import { AvailabilityModel } from '../../modules/availability/model.js';
import { LawyerProfileModel } from '../../modules/lawyers/model.js';
import { PracticeAreaModel } from '../../modules/practice-areas/model.js';
import { UserModel } from '../../modules/users/model.js';
import { seedContent } from '../seed-content.js';
import { billing } from './billing-steps.js';
import { startApp } from './client.js';
import { openCases } from './cases-steps.js';
import { CASES } from './cases.js';
import type { Context } from './context.js';
import { clientActivity, consultations, enquiries, firmDetails } from './extras-steps.js';
import {
  demoEmail,
  FIFTH_LAWYER,
  LAWYERS,
  TEAM,
  VISITORS_WITH_ACCOUNTS,
  VISITORS_WITHOUT,
  type LawyerKey,
} from './people.js';

export const DEFAULT_PASSWORD = 'CaseBridge-demo-2026';

/** Every request comes from this one process, so the usual per-address limits would get in the way. */
export const SEED_LIMITS = {
  RATE_LIMIT_MAX: '1000000',
  LOGIN_RATE_LIMIT_MAX: '1000000',
  BOOKING_RATE_LIMIT_MAX: '1000000',
  ENQUIRY_RATE_LIMIT_MAX: '1000000',
  MESSAGE_RATE_LIMIT_MAX: '1000000',
};

export interface DemoSummary {
  alreadySeeded: boolean;
  counts: Record<string, number>;
}

/** The fifth lawyer, made the way `seed:content` makes the first four. */
async function addFifthLawyer(passwordHash: string) {
  const user = await UserModel.create({
    name: FIFTH_LAWYER.name,
    email: FIFTH_LAWYER.email,
    role: 'lawyer',
    passwordHash,
  });
  const areas = await PracticeAreaModel.find(
    { slug: mongoose.trusted({ $in: FIFTH_LAWYER.areas }) },
    { _id: 1 },
  ).lean();
  await LawyerProfileModel.create({
    userId: user._id,
    slug: FIFTH_LAWYER.slug,
    bio: 'This is a sample profile used to demonstrate the website. It does not describe a real person.',
    practiceAreaIds: areas.map((area) => area._id),
    city: FIFTH_LAWYER.city,
    cityKey: FIFTH_LAWYER.city.toLowerCase(),
    courts: FIFTH_LAWYER.courts,
    education: ['LL.B. (sample entry)'],
    languages: FIFTH_LAWYER.languages,
    isPublished: true,
  });
  const weekdays = [1, 2, 3, 4, 5];
  await AvailabilityModel.create({
    lawyerId: user._id,
    slotMinutes: 30,
    weeklyHours: weekdays.map((day) => ({ day, start: '10:00', end: '18:00' })),
    breaks: weekdays.map((day) => ({ day, start: '13:30', end: '14:30' })),
    daysOff: [],
    modes: ['in_person', 'online'],
    meetingUrl: 'https://meet.example.test/farah-room',
  });
}

const trusted = (emails: string[]) => ({ email: mongoose.trusted({ $in: emails }) });

async function counts(): Promise<Record<string, number>> {
  const count = (name: string) => mongoose.model(name).countDocuments();
  return {
    users: await UserModel.countDocuments(),
    clients: await count('Client'),
    cases: await count('Case'),
    hearings: await count('Hearing'),
    tasks: await count('Task'),
    documents: await count('CaseDocument'),
    messages: await count('Message'),
    consultations: await count('Consultation'),
    invoices: await count('Invoice'),
    enquiries: await count('Enquiry'),
  };
}

export async function seedDemo(options: {
  env: Env;
  password?: string;
  say?: (message: string) => void;
}): Promise<DemoSummary> {
  const { env, password = DEFAULT_PASSWORD, say = () => {} } = options;
  // The first account made is the marker: if it is there, a run has already started.
  if (await UserModel.exists({ email: TEAM.clerk.email })) {
    return { alreadySeeded: true, counts: await counts() };
  }

  await seedContent();
  const passwordHash = await hashPassword(password, env.BCRYPT_ROUNDS);
  await UserModel.create({ ...TEAM.clerk, role: 'staff', passwordHash });
  await UserModel.create({ ...TEAM.clerk2, role: 'staff', passwordHash });
  await UserModel.create({ ...TEAM.admin, role: 'admin', passwordHash });
  await addFifthLawyer(passwordHash);
  // The sample lawyers of seed:content have no password until now.
  await UserModel.updateMany(trusted(Object.values(LAWYERS).map((l) => l.email)), { passwordHash });
  say('team and lawyers ready');

  const app = await startApp(env);
  try {
    const keys = Object.keys(LAWYERS) as LawyerKey[];
    const signIn = (email: string) => app.signIn(email, password);
    const lawyers = Object.fromEntries(
      await Promise.all(keys.map(async (key) => [key, await signIn(LAWYERS[key].email)] as const)),
    ) as Context['lawyers'];
    const [admin, clerk, clerk2] = await Promise.all([
      signIn(TEAM.admin.email),
      signIn(TEAM.clerk.email),
      signIn(TEAM.clerk2.email),
    ]);
    const idOf = async (session: typeof admin) =>
      (await session.get<{ user: { id: string } }>('/api/v1/auth/me')).user.id;
    const lawyerIds = await Promise.all(
      keys.map(async (key) => [key, await idOf(lawyers[key])] as const),
    );
    const ids = {
      clerk: await idOf(clerk),
      clerk2: await idOf(clerk2),
      ...Object.fromEntries(lawyerIds),
    } as Context['ids'];
    const ctx: Context = {
      app,
      today: karachiDate(new Date()),
      admin,
      clerk,
      clerk2,
      lawyers,
      ids,
      password,
      passwordHash,
      say,
    };

    await firmDetails(ctx);
    const opened = await openCases(ctx);
    // The clients can now sign in, as they would after following their invite.
    await UserModel.updateMany(trusted(CASES.map((spec) => demoEmail(spec.client))), {
      passwordHash,
    });
    await clientActivity(ctx, opened);
    say('checklists and messages done');

    await consultations(ctx, VISITORS_WITH_ACCOUNTS, true, 0);
    await consultations(ctx, VISITORS_WITHOUT, false, 2);
    await UserModel.updateMany(trusted(VISITORS_WITH_ACCOUNTS.map(demoEmail)), { passwordHash });
    await enquiries(ctx);
    say('bookings and enquiries done');
    // Last: once a fee is set, the bookings above could no longer be made for free.
    await billing(ctx, opened);
  } finally {
    await app.close();
  }
  return { alreadySeeded: false, counts: await counts() };
}
