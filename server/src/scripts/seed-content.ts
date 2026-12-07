/**
 * Sample public-site content: 3 practice areas, 4 lawyers with working hours, 3 articles and 3
 * chat questions. Everything is made up and labelled as sample data. Safe to run again: it only adds what is missing and never changes
 * anything an Admin has edited.
 */
import type { Types } from 'mongoose';
import { ArticleModel } from '../modules/articles/model.js';
import { AvailabilityModel } from '../modules/availability/model.js';
import { FaqModel } from '../modules/faqs/model.js';
import { LawyerProfileModel } from '../modules/lawyers/model.js';
import { PracticeAreaModel } from '../modules/practice-areas/model.js';
import { UserModel } from '../modules/users/model.js';

/** Made-up answers for the website assistant. An Admin replaces them with the firm's own. */
const FAQS = [
  {
    question: 'How much is a consultation fee?',
    answer: 'Sample answer: a 30 minute consultation costs Rs 5,000, paid at the office.',
  },
  {
    question: 'What are your office hours?',
    answer: 'Sample answer: the office is open Monday to Friday, 09:00 to 17:00.',
  },
  {
    question: 'What documents should I bring to a consultation?',
    answer:
      'Sample answer: bring your CNIC and any papers, notices or court orders about the matter.',
  },
];

const AREAS = [
  {
    slug: 'family',
    order: 1,
    name: { en: 'Family law', ur: null },
    description: [
      'Family matters are heard in the Family Courts. Typical subjects include marriage and its dissolution, maintenance, dower, and the guardianship and custody of children.',
      'At a consultation, bring any marriage certificate, court papers and notices you have already received.',
    ].join('\n\n'),
  },
  {
    slug: 'property',
    order: 2,
    name: { en: 'Property law', ur: null },
    description: [
      'Property matters include sale and purchase, tenancy, possession, partition of jointly owned property and title disputes before the civil courts and revenue authorities.',
      'At a consultation, bring title documents, any agreement, and the record of rights if you have it.',
    ].join('\n\n'),
  },
  {
    slug: 'corporate',
    order: 3,
    name: { en: 'Corporate law', ur: null },
    description: [
      'Corporate matters include company registration, business agreements, partnership documents and regulatory filings.',
      'At a consultation, bring the incorporation documents and any agreement that the question is about.',
    ].join('\n\n'),
  },
];

const SAMPLE_BIO =
  'This is a sample profile used to demonstrate the website. It does not describe a real person.';

const LAWYERS = [
  {
    email: 'sample.ayesha@example.test',
    name: 'Ayesha Sample',
    slug: 'ayesha-sample',
    city: 'Lahore',
    areas: ['family'],
    courts: ['Family Courts, Lahore', 'Lahore High Court'],
    languages: ['English', 'Urdu', 'Punjabi'],
  },
  {
    email: 'sample.bilal@example.test',
    name: 'Bilal Demo',
    slug: 'bilal-demo',
    city: 'Lahore',
    areas: ['property'],
    courts: ['Civil Courts, Lahore', 'Lahore High Court'],
    languages: ['English', 'Urdu'],
  },
  {
    email: 'sample.hina@example.test',
    name: 'Hina Example',
    slug: 'hina-example',
    city: 'Islamabad',
    areas: ['corporate'],
    courts: ['Islamabad High Court'],
    languages: ['English', 'Urdu'],
  },
  {
    email: 'sample.usman@example.test',
    name: 'Usman Placeholder',
    slug: 'usman-placeholder',
    city: 'Lahore',
    areas: ['property', 'family'],
    courts: ['Civil Courts, Lahore', 'Family Courts, Lahore'],
    languages: ['Urdu', 'Punjabi'],
  },
];

const ARTICLES = [
  {
    slug: 'what-to-bring-to-a-consultation',
    title: 'What to bring to a first consultation',
    publishedAt: new Date('2026-11-03T05:00:00Z'),
    body: [
      'A first meeting is easier when the facts are in front of both people. This is general information, not advice about any particular case.',
      '## Documents',
      'Bring copies of any court papers, notices, agreements, title documents or receipts connected with the question. Bring your CNIC.',
      '## A short timeline',
      'Write down the main events with their dates, in order. A few lines are enough.',
      '## Your questions',
      'List the questions you want to ask, so that none are forgotten.',
    ].join('\n\n'),
  },
  {
    slug: 'stages-of-a-civil-case',
    title: 'The usual stages of a civil case',
    publishedAt: new Date('2026-11-10T05:00:00Z'),
    body: [
      'A civil case usually moves through a series of stages. This is a general outline; the order and timing differ from one case to another.',
      '## Filing and notice',
      'The case is started by filing a plaint, and the court sends notice to the other side.',
      '## Written statement and issues',
      'The other side files a written reply. The court then frames the questions it needs to decide.',
      '## Evidence and arguments',
      'Witnesses and documents are presented, and both sides make their arguments.',
      '## Judgment',
      'The court gives its decision. There may be time limits for an appeal, so speak to a lawyer promptly after a decision.',
    ].join('\n\n'),
  },
  {
    slug: 'what-is-a-wakalatnama',
    title: 'What is a wakalatnama?',
    publishedAt: new Date('2026-11-17T05:00:00Z'),
    body: [
      'A wakalatnama is the document by which a person authorises a lawyer to represent them before a court.',
      'It is signed by the client and the lawyer and filed with the court. This is general information; ask a lawyer about the form needed for a particular court.',
    ].join('\n\n'),
  },
];

const WEEKDAYS = [1, 2, 3, 4, 5];

/** Sample working hours: Monday to Friday, 09:00 to 17:00 with a lunch break. */
async function addSampleHours(lawyerId: Types.ObjectId, position: number) {
  await AvailabilityModel.updateOne(
    { lawyerId },
    {
      $setOnInsert: {
        lawyerId,
        slotMinutes: position === 2 ? 60 : 30,
        weeklyHours: WEEKDAYS.map((day) => ({ day, start: '09:00', end: '17:00' })),
        breaks: WEEKDAYS.map((day) => ({ day, start: '13:00', end: '14:00' })),
        daysOff: [],
        modes: ['in_person', 'online'],
        meetingUrl: position === 0 ? 'https://meet.example.test/sample-room' : null,
      },
    },
    { upsert: true },
  );
}

export async function seedContent(): Promise<{
  areas: number;
  lawyers: number;
  articles: number;
  faqs: number;
}> {
  const added = { areas: 0, lawyers: 0, articles: 0, faqs: 0 };

  for (const area of AREAS) {
    if (await PracticeAreaModel.exists({ slug: area.slug })) continue;
    await PracticeAreaModel.create(area);
    added.areas += 1;
  }
  const areaIds = new Map(
    (await PracticeAreaModel.find({}, { slug: 1 }).lean()).map((a) => [a.slug, a._id]),
  );

  for (const lawyer of LAWYERS) {
    if (await LawyerProfileModel.exists({ slug: lawyer.slug })) continue;
    // No password and no invite email: these accounts exist only so the profiles have owners.
    const user =
      (await UserModel.findOne({ email: lawyer.email })) ??
      (await UserModel.create({ name: lawyer.name, email: lawyer.email, role: 'lawyer' }));
    if (await LawyerProfileModel.exists({ userId: user._id })) continue;
    await LawyerProfileModel.create({
      userId: user._id,
      slug: lawyer.slug,
      bio: SAMPLE_BIO,
      practiceAreaIds: lawyer.areas.flatMap((slug) => areaIds.get(slug) ?? []),
      city: lawyer.city,
      cityKey: lawyer.city.toLowerCase(),
      courts: lawyer.courts,
      education: ['LL.B. (sample entry)'],
      languages: lawyer.languages,
      isPublished: true,
    });
    added.lawyers += 1;
  }

  for (const [position, lawyer] of LAWYERS.entries()) {
    const profile = await LawyerProfileModel.findOne({ slug: lawyer.slug }, { userId: 1 }).lean();
    if (profile) await addSampleHours(profile.userId, position);
  }

  for (const article of ARTICLES) {
    if (await ArticleModel.exists({ slug: article.slug })) continue;
    await ArticleModel.create({ ...article, status: 'published' });
    added.articles += 1;
  }

  for (const [position, faq] of FAQS.entries()) {
    if (await FaqModel.exists({ question: faq.question })) continue;
    await FaqModel.create({ ...faq, order: position + 1 });
    added.faqs += 1;
  }

  return added;
}
