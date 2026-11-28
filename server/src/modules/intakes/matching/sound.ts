/**
 * A rough consonant skeleton of how a name sounds. Romanised Urdu names differ mostly in their
 * vowels (Basheer, Bashir), and Urdu script mostly leaves vowels out, so the same skeleton serves
 * to compare spellings within Roman script and between the two scripts.
 */
export function latinSkeleton(word: string): string {
  const spelled = word
    .replace(/ph/g, 'f')
    .replace(/ck/g, 'k')
    .replace(/q/g, 'k')
    .replace(/w/g, 'v')
    .replace(/x/g, 'ks')
    .replace(/([a-z])\1+/g, '$1')
    // The silent final h of "Fatimah" or "Shah".
    .replace(/([aeiouy])h$/, '$1');
  const first = spelled.slice(0, 1);
  return (/[aeiouy]/.test(first) ? 'a' : first) + spelled.slice(1).replace(/[aeiouy]/g, '');
}

/** Urdu letters to the consonants Roman spellings use. Letters not listed are vowels or silent. */
const CONSONANTS: Record<string, string> = {
  ب: 'b',
  پ: 'p',
  ت: 't',
  ٹ: 't',
  ث: 's',
  ج: 'j',
  چ: 'ch',
  ح: 'h',
  خ: 'kh',
  د: 'd',
  ڈ: 'd',
  ذ: 'z',
  ر: 'r',
  ڑ: 'r',
  ز: 'z',
  ژ: 'zh',
  س: 's',
  ش: 'sh',
  ص: 's',
  ض: 'z',
  ط: 't',
  ظ: 'z',
  غ: 'gh',
  ف: 'f',
  ق: 'k',
  ک: 'k',
  گ: 'g',
  ل: 'l',
  م: 'm',
  ن: 'n',
  ں: 'n',
  ہ: 'h',
};

/** Expects a word already folded by `fold`. */
export function urduSkeleton(word: string): string {
  const letters = [...word];
  // A final he is usually silent, as in Fatima.
  if (letters.length > 1 && letters.at(-1) === 'ہ') letters.pop();
  return letters
    .map((letter, index) => {
      if (index === 0 && 'اعی'.includes(letter)) return 'a';
      if (index === 0 && letter === 'و') return 'v';
      return CONSONANTS[letter] ?? '';
    })
    .join('');
}
