/**
 * Reduces a person's or business's name to a form that can be compared: no case, marks,
 * punctuation, titles or company endings, and one spelling for common variants. Works for Roman
 * and Urdu script. Pure functions; see match.ts for the comparison.
 */
import { fold } from './fold.js';
import { COMPOUND_HEADS, COMPOUND_PARTICLES, IGNORED, PARENT_WORDS, VARIANTS } from './words.js';

export interface Word {
  /** As written, in lower case without punctuation. */
  raw: string;
  /** The spelling used for comparing. */
  key: string;
}

export interface NameForm {
  /** Everything written, folded: equal for names that differ only in case, dots and spacing. */
  plain: string;
  words: Word[];
  /** Words after "s/o", "bint", "ولد" and the like: the father's or husband's name. */
  parent: string[];
  /** Titles and company endings that were left out. */
  ignored: string[];
  script: 'latin' | 'urdu';
}

/** Stands for "son of", "wife of" and the like while a name is being split. */
const PARENT = '§';

function split(name: string): string[] {
  return (
    fold(name)
      // "M/s" before a business name.
      .replace(/\bm\s*\/\s*s\b/g, ' ')
      // "r/o" starts an address, which is no part of the name.
      .replace(/\br\s*\/\s*o\b.*$/, ' ')
      .replace(/\b[sdw]\s*\/\s*o\b/g, ` ${PARENT} `)
      .replace(/\b(son|daughter|wife|widow) of\b/g, ` ${PARENT} `)
      .replace(/\bal[\s-]haj+\b/g, ' alhaj ')
      .replace(/&/g, ' and ')
      .replace(/[^\p{L}\p{N}§]+/gu, ' ')
      .split(' ')
      .filter(Boolean)
      // "bin" or "bint" starts the parent's name, unless the name itself begins with it.
      .map((word, index) => (index > 0 && PARENT_WORDS.has(word) ? PARENT : word))
  );
}

const canonical = (word: string): string => VARIANTS.get(word) ?? word;

/** "Abdul Rehman", "Abdur Rahman" and "Abdulrehman" are one name. */
const JOINED_ABDUL = /^(?:abdush|abdul|abdur|abdus|abdun|abdud|abdut|abduz|abdal|abdel)(.{3,})$/;

function toWords(tokens: string[]): Word[] {
  const words: Word[] = [];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index] as string;
    const next = tokens[index + 1];

    if (COMPOUND_HEADS.has(token) && next) {
      const skip = COMPOUND_PARTICLES.has(next) && tokens[index + 2] ? 1 : 0;
      const rest = tokens[index + 1 + skip] as string;
      const raw = tokens.slice(index, index + 2 + skip).join(' ');
      const urdu = token === 'عبد';
      words.push({ raw, key: urdu ? `${token}${rest}` : `abdul${canonical(rest)}` });
      index += 1 + skip;
      continue;
    }

    const joined = JOINED_ABDUL.exec(token)?.[1];
    // A lone "M" before other words is read as Muhammad, as it is usually written.
    const isM = token === 'm' && tokens.length > 1;
    words.push({
      raw: token,
      key: joined ? `abdul${canonical(joined)}` : isM ? 'muhammad' : canonical(token),
    });
  }
  return words;
}

export function normaliseName(name: string): NameForm {
  const tokens = split(name);
  const marker = tokens.indexOf(PARENT);
  let own = marker < 0 ? tokens : tokens.slice(0, marker);
  let parent = marker < 0 ? [] : tokens.slice(marker + 1).filter((t) => t !== PARENT);
  if (own.length === 0) [own, parent] = [parent, []];

  const kept = own.filter((token) => !IGNORED.has(token));
  // A name made only of such words, for example "Syed", is kept as it is.
  const ignored = kept.length === 0 ? [] : own.filter((token) => IGNORED.has(token));

  return {
    plain: tokens.join(' '),
    words: toWords(kept.length === 0 ? own : kept),
    parent: toWords(parent.filter((token) => !IGNORED.has(token))).map((word) => word.key),
    ignored,
    script: /\p{Script=Arabic}/u.test(name) ? 'urdu' : 'latin',
  };
}
