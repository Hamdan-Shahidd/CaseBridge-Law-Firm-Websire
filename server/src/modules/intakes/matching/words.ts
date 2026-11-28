/**
 * The word lists behind name matching. Add a spelling here when the check misses a pair that a
 * person would call the same name. Urdu entries are written as typed; the lists fold them.
 */
import { fold } from './fold.js';

/** Honorifics that are often added or left out. */
const TITLES = [
  'mr',
  'mrs',
  'ms',
  'miss',
  'mst',
  'mstt',
  'mussammat',
  'musammat',
  'dr',
  'prof',
  'engr',
  'advocate',
  'adv',
  'haji',
  'hajji',
  'alhaj',
  'syed',
  'sayed',
  'sayyed',
  'syeda',
  'sayyeda',
  'chaudhry',
  'chaudhary',
  'chaudhri',
  'choudhry',
  'choudhary',
  'chowdhury',
  'ch',
  'janab',
  'mohtarma',
  'sahib',
  'sahiba',
  'سید',
  'سیدہ',
  'چوہدری',
  'چودھری',
  'حاجی',
  'مسماۃ',
  'مسمات',
  'جناب',
  'محترم',
  'محترمہ',
  'ڈاکٹر',
  'مسٹر',
  'مسز',
  'صاحب',
  'صاحبہ',
  'پروفیسر',
  'انجینئر',
  'ایڈووکیٹ',
];

/** Company endings. */
const BUSINESS = [
  'pvt',
  'private',
  'ltd',
  'limited',
  'smc',
  'llp',
  'inc',
  'corp',
  'corporation',
  'company',
  'co',
  'plc',
  'پرائیویٹ',
  'لمیٹڈ',
  'کمپنی',
];

/** Each line is one name; the first spelling stands for the rest. */
const SPELLINGS = [
  'muhammad mohammad mohammed muhammed mohamed mohamad muhamad muhamed mohmmad mahomed mohd muhd mhd md',
  'ahmed ahmad',
  'hussain husain hussein husein hussayn hussian',
  'hassan hasan',
  'usman osman uthman',
  'umar omar umer omer',
  'rahman rehman rahmaan',
  'aisha ayesha ayisha aysha aesha ayeshah',
  'fatima fatimah fatema',
  'yusuf yousuf yousaf yusaf yousif yusof',
  'siddiqui siddiqi siddique siddiquee sidiqui',
  'qureshi quraishi qureishi koreshi',
  'sheikh shaikh shaykh',
  'javed javaid jawed jawaid',
  'iqbal ikbal',
  'khalid khaled',
  'noor nur',
  'zubair zubayr',
  'waseem wasim',
  'naeem naim',
  'nasreen nasrin',
  'parveen parvin perveen',
  'mehmood mahmood mahmud mehmud',
  'maryam mariam',
  'zainab zaynab zeinab',
  'sara sarah',
  'khadija khadijah',
];

export const IGNORED: ReadonlySet<string> = new Set([...TITLES, ...BUSINESS].map(fold));

export const VARIANTS: ReadonlyMap<string, string> = new Map(
  SPELLINGS.flatMap((line) => {
    const [first = '', ...others] = line.split(' ');
    return others.map((other) => [other, first] as const);
  }),
);

export const PARENT_WORDS: ReadonlySet<string> = new Set(
  ['bin', 'binte', 'bint', 'ibn', 'ولد', 'بنت', 'زوجہ', 'دختر', 'بیوہ', 'پسر', 'بن'].map(fold),
);

export const COMPOUND_HEADS: ReadonlySet<string> = new Set(
  [
    'abd',
    'abdu',
    'abdul',
    'abdur',
    'abdus',
    'abdun',
    'abdud',
    'abdut',
    'abduz',
    'abdush',
    'abdal',
    'abdel',
    'عبد',
  ].map(fold),
);

export const COMPOUND_PARTICLES: ReadonlySet<string> = new Set([
  'ul',
  'ur',
  'us',
  'un',
  'ud',
  'ut',
  'uz',
  'al',
  'el',
]);

/**
 * Names so frequent that sharing one says little. A single such word never matches a longer name.
 */
export const COMMON: ReadonlySet<string> = new Set(
  [
    'muhammad',
    'ahmed',
    'ali',
    'hussain',
    'hassan',
    'khan',
    'bibi',
    'malik',
    'shah',
    'begum',
    'abdul',
    'محمد',
    'احمد',
    'علی',
    'حسین',
    'حسن',
    'خان',
    'بی',
    'ملک',
    'شاہ',
    'بیگم',
    'عبد',
  ].map(fold),
);
