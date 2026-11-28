/**
 * Decides whether two names may belong to the same party, and says why. It errs towards showing a
 * candidate: a Lawyer reads every hit and makes the decision.
 */
import type { MatchReason, MatchStrength } from '@casebridge/shared';
import { normaliseName, type NameForm, type Word } from './normalise.js';
import { latinSkeleton, urduSkeleton } from './sound.js';
import { COMMON } from './words.js';

export interface NamedParty {
  name: string;
  /** Other spellings, for example the same name in the other script. */
  aliases: string[];
}

export interface NameMatch {
  strength: MatchStrength;
  reasons: MatchReason[];
}

const RANK: Record<MatchStrength, number> = { exact: 3, strong: 2, possible: 1 };

type Kind = 'same' | 'typo' | 'sound' | 'initial';
const SCORE: Record<Kind, number> = { same: 4, typo: 3, sound: 2, initial: 1 };

/** Edits needed to turn one word into the other, counting two swapped neighbours as one. */
export function editDistance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  const at = (i: number, j: number) => rows[i]?.[j] ?? 0;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(at(i - 1, j) + 1, at(i, j - 1) + 1, at(i - 1, j - 1) + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, at(i - 2, j - 2) + 1);
      }
      (rows[i] as number[])[j] = best;
    }
  }
  return at(a.length, b.length);
}

const sorted = (word: string) => [...word].sort().join('');

/** A slip of the keyboard. Short words are too easily one letter from another name. */
function isTypo(a: string, b: string): boolean {
  const length = Math.min(a.length, b.length);
  if (length < 4) return false;
  const distance = editDistance(a, b);
  // Four-letter words: only swapped letters, so that Sana is not Sania.
  if (length === 4) return distance === 1 && a.length === b.length && sorted(a) === sorted(b);
  return distance <= (length >= 9 ? 2 : 1);
}

function soundsAlike(a: string, b: string): boolean {
  if (a.length < 4 || b.length < 4) return false;
  const skeleton = latinSkeleton(a);
  return skeleton.length >= 3 && skeleton === latinSkeleton(b);
}

const isInitialOf = (initial: Word, word: Word) =>
  initial.raw.length === 1 && word.raw.length > 1 && word.raw.startsWith(initial.raw);

function compareWords(a: Word, b: Word): Kind | null {
  if (a.key === b.key) return 'same';
  if (isTypo(a.key, b.key)) return 'typo';
  if (soundsAlike(a.key, b.key)) return 'sound';
  if (isInitialOf(a, b) || isInitialOf(b, a)) return 'initial';
  return null;
}

interface Pairing {
  a: Word;
  b: Word;
  kind: Kind;
}

/** Pairs words one to one, best matches first. */
function align(a: Word[], b: Word[], compare: (x: Word, y: Word) => Kind | null): Pairing[] {
  const candidates = a.flatMap((x, i) =>
    b.flatMap((y, j) => {
      const kind = compare(x, y);
      return kind ? [{ i, j, a: x, b: y, kind }] : [];
    }),
  );
  candidates.sort((x, y) => SCORE[y.kind] - SCORE[x.kind]);
  const usedA = new Set<number>();
  const usedB = new Set<number>();
  return candidates.filter(({ i, j }) => {
    if (usedA.has(i) || usedB.has(j)) return false;
    usedA.add(i);
    usedB.add(j);
    return true;
  });
}

const isMuhammad = (word: Word) => word.key === 'muhammad' || word.key === 'محمد';
/** A lone "M" stays, as an initial. */
const isWrittenOut = (word: Word) => isMuhammad(word) && word.raw.length > 1;

/** "Muhammad" is often added or left out: drops it from whichever name has it, if only one does. */
function withoutLoneMuhammad(a: Word[], b: Word[]): [Word[], Word[], boolean] {
  const inA = a.some(isMuhammad);
  const inB = b.some(isMuhammad);
  if (inA === inB) return [a, b, false];
  const having = inA ? a : b;
  const rest = having.filter((word) => !isWrittenOut(word));
  if (rest.length === 0 || rest.length === having.length) return [a, b, false];
  return inA ? [rest, b, true] : [a, rest, true];
}

const keys = (words: Word[]) => words.map((word) => word.key);

function pairsOf(pairings: Pairing[], kind: Kind): [string, string][] {
  return pairings
    .filter((p) => p.kind === kind && (kind !== 'same' || p.a.raw !== p.b.raw))
    .map((p) => [p.a.raw, p.b.raw]);
}

/** The reasons that apply however the words matched. */
function sharedReasons(a: NameForm, b: NameForm, droppedMuhammad: boolean): MatchReason[] {
  const reasons: MatchReason[] = [];
  const ignored = [
    ...a.ignored.filter((word) => !b.ignored.includes(word)),
    ...b.ignored.filter((word) => !a.ignored.includes(word)),
  ];
  if (ignored.length > 0) reasons.push({ code: 'ignored', words: ignored });
  if (droppedMuhammad) reasons.push({ code: 'muhammad' });
  if (a.parent.length > 0 && b.parent.length > 0) {
    const asWords = (names: string[]) => names.map((name) => ({ raw: name, key: name }));
    const matched = align(asWords(a.parent), asWords(b.parent), compareWords);
    const same = matched.length === Math.min(a.parent.length, b.parent.length);
    reasons.push({ code: same ? 'parentSame' : 'parentDiffers' });
  }
  return reasons;
}

function compareSameScript(a: NameForm, b: NameForm): NameMatch | null {
  if (a.plain === b.plain) return { strength: 'exact', reasons: [{ code: 'identical' }] };

  const [wordsA, wordsB, dropped] = withoutLoneMuhammad(a.words, b.words);
  const shared = sharedReasons(a, b, dropped);
  const keysA = keys(wordsA);
  const keysB = keys(wordsB);
  const spelled = (pairings: Pairing[]): MatchReason[] => {
    const pairs = pairsOf(pairings, 'same');
    return pairs.length > 0 ? [{ code: 'spelling', pairs }] : [];
  };
  // Leaving "Muhammad" out makes even equal words less than the same name.
  const reduced = (strength: MatchStrength): MatchStrength =>
    !dropped ? strength : Math.min(wordsA.length, wordsB.length) > 1 ? 'strong' : 'possible';

  const sameWords = [...keysA].sort().join(' ') === [...keysB].sort().join(' ');
  if (sameWords) {
    const pairings = align(wordsA, wordsB, (x, y) => (x.key === y.key ? 'same' : null));
    const inOrder = keysA.join(' ') === keysB.join(' ');
    return {
      strength: reduced(inOrder ? 'exact' : 'strong'),
      reasons: [...spelled(pairings), ...(inOrder ? [] : [{ code: 'order' as const }]), ...shared],
    };
  }
  if (keysA.join('') === keysB.join('')) {
    return { strength: reduced('strong'), reasons: [{ code: 'spacing' }, ...shared] };
  }

  const pairings = align(wordsA, wordsB, compareWords);
  const shorter = Math.min(wordsA.length, wordsB.length);

  if (pairings.length < shorter) {
    // Words run together or split apart, with a slip besides.
    const joinedA = keysA.join('');
    const joinedB = keysB.join('');
    if (
      wordsA.length !== wordsB.length &&
      Math.min(joinedA.length, joinedB.length) >= 8 &&
      editDistance(joinedA, joinedB) <= 1
    ) {
      const pair: [string, string] = [
        wordsA.map((w) => w.raw).join(' '),
        wordsB.map((w) => w.raw).join(' '),
      ];
      return { strength: 'possible', reasons: [{ code: 'typo', pairs: [pair] }, ...shared] };
    }
    return null;
  }
  // Initials alone identify nobody.
  if (pairings.every((pairing) => pairing.kind === 'initial')) return null;

  const matchedA = new Set(pairings.map((p) => p.a));
  const matchedB = new Set(pairings.map((p) => p.b));
  const extra = [
    ...wordsA.filter((word) => !matchedA.has(word)),
    ...wordsB.filter((word) => !matchedB.has(word)),
  ];
  // One name inside a longer one counts only if the shared part is distinctive.
  if (extra.length > 0 && shorter === 1) {
    const only = pairings[0] as Pairing;
    if (only.kind !== 'same' || only.a.key.length < 3 || COMMON.has(only.a.key)) return null;
  }

  const reasons: MatchReason[] = spelled(pairings);
  for (const code of ['typo', 'sound', 'initial'] as const) {
    const pairs = pairsOf(pairings, code);
    if (pairs.length > 0) reasons.push({ code, pairs });
  }
  if (extra.length > 0) reasons.push({ code: 'extra', words: extra.map((word) => word.raw) });

  const differences = pairings.filter((p) => p.kind === 'typo' || p.kind === 'sound').length;
  const close =
    extra.length === 0 &&
    shorter > 1 &&
    differences <= 1 &&
    pairings.every((p) => p.kind !== 'initial');
  return { strength: close ? 'strong' : 'possible', reasons: [...reasons, ...shared] };
}

/** Roman against Urdu script: only the sound can be compared, so it is never more than possible. */
function compareScripts(a: NameForm, b: NameForm): NameMatch | null {
  const [wordsA, wordsB, dropped] = withoutLoneMuhammad(a.words, b.words);
  const sounded = (form: NameForm, words: Word[]): Word[] =>
    words.map((word) => ({
      raw: word.raw,
      key: form.script === 'urdu' ? urduSkeleton(word.key) : latinSkeleton(word.key),
    }));
  const soundA = sounded(a, wordsA);
  const soundB = sounded(b, wordsB);
  const result = (extra: MatchReason[]): NameMatch => ({
    strength: 'possible',
    reasons: [{ code: 'script' }, ...extra, ...sharedReasons(a, b, dropped)],
  });

  // All the sounds together, so that words split differently still match.
  const joined = keys(soundA).join('');
  if (joined.length >= 3 && joined === keys(soundB).join('')) return result([]);

  const pairings = align(soundA, soundB, (x, y) =>
    x.key !== '' && x.key === y.key ? 'sound' : null,
  );
  const shorter = Math.min(soundA.length, soundB.length);
  if (shorter < 2 || pairings.length < shorter) return null;
  const matched = new Set(pairings.flatMap((p) => [p.a, p.b]));
  const extra = [
    ...wordsA.filter((_, index) => !matched.has(soundA[index] as Word)),
    ...wordsB.filter((_, index) => !matched.has(soundB[index] as Word)),
  ].map((word) => word.raw);
  return result(extra.length > 0 ? [{ code: 'extra', words: extra }] : []);
}

function compare(a: NameForm, b: NameForm): NameMatch | null {
  if (a.words.length === 0 || b.words.length === 0) return null;
  return a.script === b.script ? compareSameScript(a, b) : compareScripts(a, b);
}

/** A party with its spellings prepared once, for comparing against many others. */
export interface PreparedParty {
  spellings: { text: string; alias: boolean; form: NameForm }[];
}

export function prepare(party: NamedParty): PreparedParty {
  return {
    spellings: [party.name, ...party.aliases].map((text, index) => ({
      text,
      alias: index > 0,
      form: normaliseName(text),
    })),
  };
}

/** The best match between any spelling of one party and any spelling of the other. */
export function matchPrepared(a: PreparedParty, b: PreparedParty): NameMatch | null {
  let best: NameMatch | null = null;
  // Main names come first, so an alias is mentioned only when it does better.
  for (const x of a.spellings) {
    for (const y of b.spellings) {
      const found = compare(x.form, y.form);
      if (!found || (best && RANK[found.strength] <= RANK[best.strength])) continue;
      const aliases = [x, y].filter((spelling) => spelling.alias).map((s) => s.text);
      best =
        aliases.length > 0
          ? { ...found, reasons: [...found.reasons, { code: 'alias', words: aliases }] }
          : found;
    }
  }
  return best;
}

export const matchNames = (a: NamedParty, b: NamedParty): NameMatch | null =>
  matchPrepared(prepare(a), prepare(b));
