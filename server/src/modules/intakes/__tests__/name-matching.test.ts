import { describe, expect, it } from 'vitest';
import { matchNames, type NamedParty } from '../matching/match.js';
import { normaliseName } from '../matching/normalise.js';

const party = (name: string, aliases: string[] = []): NamedParty => ({ name, aliases });
const match = (a: string, b: string) => matchNames(party(a), party(b));
const codes = (a: string, b: string) => match(a, b)?.reasons.map((reason) => reason.code);
const reason = (a: string, b: string, code: string) =>
  match(a, b)?.reasons.find((candidate) => candidate.code === code);
const keys = (name: string) => normaliseName(name).words.map((word) => word.key);

describe('normalising a name', () => {
  it('ignores case, dots, commas and extra spaces', () => {
    expect(keys('  MUHAMMAD.   Aslam, ')).toEqual(['muhammad', 'aslam']);
    expect(keys('M.Aslam')).toEqual(['muhammad', 'aslam']);
  });

  it('leaves out titles and says which', () => {
    const form = normaliseName('Dr. Syed Ali Raza');
    expect(form.words.map((word) => word.key)).toEqual(['ali', 'raza']);
    expect(form.ignored).toEqual(['dr', 'syed']);
  });

  it('keeps a name that is nothing but a title', () => {
    expect(keys('Syed')).toEqual(['syed']);
  });

  it('separates the father’s or husband’s name', () => {
    const form = normaliseName('Ahmed Khan s/o Bashir Khan r/o 12 Mall Road');
    expect(form.words.map((word) => word.key)).toEqual(['ahmed', 'khan']);
    expect(form.parent).toEqual(['bashir', 'khan']);
  });

  it('joins the parts of an Abdul name', () => {
    expect(keys('Abdul Rehman')).toEqual(['abdulrahman']);
    expect(keys('Abdur Rahman')).toEqual(['abdulrahman']);
    expect(keys('Abdulrehman')).toEqual(['abdulrahman']);
  });

  it('folds Urdu letter forms and marks', () => {
    expect(keys('مُحمّد علي')).toEqual(keys('محمد علی'));
  });
});

describe('exact matches', () => {
  it('recognises the same name written with other case and spacing', () => {
    expect(match('Muhammad Aslam', 'muhammad   aslam.')).toMatchObject({ strength: 'exact' });
    expect(codes('Muhammad Aslam', 'muhammad   aslam.')).toEqual(['identical']);
  });

  it.each(['Mohammad', 'Mohammed', 'Muhammed', 'Mohamed', 'Mohd', 'Mohd.', 'MUHD', 'Md.', 'M.'])(
    'treats %s as Muhammad',
    (spelling) => {
      const result = match('Muhammad Aslam', `${spelling} Aslam`);

      expect(result?.strength).toBe('exact');
      expect(result?.reasons[0]?.code).toBe('spelling');
    },
  );

  it('shows which spellings were treated as one', () => {
    expect(reason('Muhammad Aslam', 'Mohd. Aslam', 'spelling')?.pairs).toEqual([
      ['muhammad', 'mohd'],
    ]);
  });

  it('says which titles it ignored', () => {
    expect(match('Dr. Syed Ali Raza', 'Ali Raza')?.strength).toBe('exact');
    expect(reason('Dr. Syed Ali Raza', 'Ali Raza', 'ignored')?.words).toEqual(['dr', 'syed']);
  });

  it('ignores company endings', () => {
    expect(match('M/s Karachi Traders (Pvt.) Ltd.', 'Karachi Traders')?.strength).toBe('exact');
  });

  it('reports a different father’s name without hiding the match', () => {
    const result = match('Ahmed Khan s/o Bashir', 'Ahmed Khan s/o Karim');
    expect(result?.strength).toBe('exact');
    expect(result?.reasons.map((r) => r.code)).toContain('parentDiffers');
    expect(codes('Ahmed Khan s/o Bashir', 'Ahmad Khan son of Basheer')).toContain('parentSame');
  });

  it('matches Urdu written with or without marks', () => {
    expect(match('محمد اسلم', 'مُحمّد اسلم')?.strength).toBe('exact');
    expect(match('سید علي رضا', 'علی رضا')?.strength).toBe('exact');
  });
});

describe('fuzzy matches', () => {
  it.each<[string, string, string, string]>([
    ['Ahmed Qureshi', 'Qureshi Ahmed', 'strong', 'order'],
    ['Saif ur Rehman', 'Saifur Rehman', 'strong', 'spacing'],
    ['Ahmed Qureshi', 'Ahemd Qureshi', 'strong', 'typo'],
    ['Tariq Mehboob', 'Tariq Mehbob', 'strong', 'typo'],
    ['Basheer Awan', 'Bashir Awan', 'strong', 'sound'],
    ['Basheer', 'Bashir', 'possible', 'sound'],
    ['A. Akhtar', 'Akram Akhtar', 'possible', 'initial'],
    ['Muhammad Aslam', 'Aslam', 'possible', 'muhammad'],
    ['Muhammad Imran Butt', 'Imran Butt', 'strong', 'muhammad'],
    ['Ali Raza', 'Ali Raza Khan', 'possible', 'extra'],
    ['محمد اسلم', 'Muhammad Aslam', 'possible', 'script'],
    ['فاطمہ بی بی', 'Fatima Bibi', 'possible', 'script'],
    ['حسین احمد', 'Ahmed Hussain', 'possible', 'script'],
  ])('%s and %s: %s, because of %s', (a, b, strength, why) => {
    for (const result of [match(a, b), match(b, a)]) {
      expect(result?.strength).toBe(strength);
      expect(result?.reasons.map((r) => r.code)).toContain(why);
    }
  });

  it('shows the words behind a typing difference', () => {
    expect(reason('Ahmed Qureshi', 'Ahemd Qureshi', 'typo')?.pairs).toEqual([['ahmed', 'ahemd']]);
    expect(reason('Ali Raza', 'Ali Raza Khan', 'extra')?.words).toEqual(['khan']);
  });

  it('uses other spellings given for either party, and says so', () => {
    const result = matchNames(party('Zulfiqar Ali', ['Zulfi Butt']), party('Zulfi Butt'));

    expect(result?.strength).toBe('exact');
    expect(result?.reasons).toContainEqual({ code: 'alias', words: ['Zulfi Butt'] });
  });

  it('prefers the main name when both it and an alias match', () => {
    const result = matchNames(party('Ali Raza', ['A. Raza']), party('Ali Raza'));

    expect(result?.reasons.map((r) => r.code)).toEqual(['identical']);
  });
});

describe('no match', () => {
  it.each([
    ['Muhammad Aslam', 'Muhammad Akram'],
    ['Ahmed Khan', 'Ahmed Ali'],
    ['Sara Malik', 'Sana Mirza'],
    ['Bilal Hussain', 'Hina Hussain'],
    ['Ahmed', 'Ahmed Khan'],
    ['Muhammad', 'Muhammad Aslam'],
    ['Ali', 'Alia'],
    ['Sana', 'Sania'],
    ['A. K.', 'Ahmed Khan'],
    ['Dr.', 'Mr'],
    ['محمد اسلم', 'Muhammad Akram'],
    ['علی', 'Ali Raza'],
    ['Karachi Traders Ltd', 'Lahore Traders Ltd'],
    ['Ahmed Khan', ''],
  ])('%s and %s are different people', (a, b) => {
    expect(match(a, b)).toBeNull();
    expect(match(b, a)).toBeNull();
  });
});
