/** Everyone in the demo is made up. Emails end in .test, which can never be a real address. */
const DOMAIN = 'demo.example.test';

export const demoEmail = (name: string) =>
  `${name
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z]+/g, '.')
    .replace(/^\.|\.$/g, '')}@${DOMAIN}`;

export const TEAM = {
  admin: { name: 'Nadia Qureshi', email: `admin@${DOMAIN}` },
  clerk: { name: 'Imran Siddiqui', email: `clerk@${DOMAIN}` },
  clerk2: { name: 'Sadia Farooq', email: `clerk2@${DOMAIN}` },
} as const;

/** The four sample lawyers of `seed:content`, and a fifth made here. */
export const LAWYERS = {
  ayesha: { name: 'Ayesha Sample', email: 'sample.ayesha@example.test', slug: 'ayesha-sample' },
  bilal: { name: 'Bilal Demo', email: 'sample.bilal@example.test', slug: 'bilal-demo' },
  hina: { name: 'Hina Example', email: 'sample.hina@example.test', slug: 'hina-example' },
  usman: {
    name: 'Usman Placeholder',
    email: 'sample.usman@example.test',
    slug: 'usman-placeholder',
  },
  farah: { name: 'Farah Specimen', email: `farah@${DOMAIN}`, slug: 'farah-specimen' },
} as const;
export type LawyerKey = keyof typeof LAWYERS;

export const FIFTH_LAWYER = {
  ...LAWYERS.farah,
  city: 'Lahore',
  areas: ['corporate', 'property'],
  courts: ['Lahore High Court', 'Banking Courts, Lahore'],
  languages: ['English', 'Urdu'],
};

export type CaseType = 'family' | 'property' | 'corporate';

export interface CaseSpec {
  client: string;
  kind?: 'business';
  /** Other spellings of the client's name, such as the Urdu script. */
  aliases?: string[];
  type: CaseType;
  title: string;
  court: string;
  judge: string;
  lawyer: LawyerKey;
  opposing?: string;
  status: 'open' | 'on_hold' | 'closed';
  openedDaysAgo: number;
  /** Days from today of each hearing. */
  hearings: number[];
  /** The first hearing is moved a week, for this reason. */
  moveFirst?: string;
}

export const PURPOSES: Record<CaseType, string[]> = {
  family: ['Reply and framing of issues', 'Evidence of the petitioner', 'Arguments on maintenance'],
  property: ['Written statement', 'Recording of evidence', 'Final arguments'],
  corporate: ['Reply to the application', 'Arguments', 'Evidence of the witnesses'],
};

/** Clients with no case: they booked a consultation and made a portal account. */
export const VISITORS_WITH_ACCOUNTS = [
  'Omar Farid',
  'Uzma Rehman',
  'Danish Javed',
  'Samina Yousaf',
  'Adnan Khalid',
];
export const VISITORS_WITHOUT = ['Rubina Kausar', 'Tariq Mehmood', 'Sadaf Nawaz'];
