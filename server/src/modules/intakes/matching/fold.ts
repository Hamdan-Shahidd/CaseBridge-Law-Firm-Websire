/** Arabic keyboard letters, and variants of Urdu letters, to one Urdu form. */
const LETTERS: Record<string, string> = {
  ي: 'ی',
  ى: 'ی',
  ك: 'ک',
  ه: 'ہ',
  ھ: 'ہ',
  ة: 'ہ',
  ۃ: 'ہ',
};

/** Lower case, with accents, Urdu vowel marks, joiners and letter variants removed. */
export function fold(text: string): string {
  return (
    text
      .normalize('NFKC')
      // Decomposing separates marks (and the hamza on ئ or ؤ) from their letters.
      .normalize('NFD')
      .replace(/\p{Mn}/gu, '')
      .normalize('NFC')
      // Zero-width and direction characters, and the Arabic stretching line.
      .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u0640]/g, '')
      .replace(/[يىكهھةۃ]/g, (letter) => LETTERS[letter] ?? letter)
      .replace(/['’`]/g, '')
      .toLowerCase()
  );
}
