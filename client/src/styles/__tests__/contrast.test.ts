import { describe, expect, it } from 'vitest';
import css from '../../index.css?raw';
import { CONTRAST_PAIRS, contrastRatio, pairRatio, parseHex } from '../contrast';

/** The custom properties declared directly in one rule block, such as `:root` or `.dark`. */
function tokensOf(selector: string): Record<string, string> {
  const start = css.search(new RegExp(`^${selector.replace('.', '\\.')}\\s*\\{`, 'm'));
  if (start < 0) throw new Error(`No ${selector} block in index.css`);
  const body = css.slice(start, css.indexOf('}', start));
  const tokens: Record<string, string> = {};
  for (const [, name, value] of body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{3,6})\s*;/gi)) {
    if (name && value) tokens[name] = value;
  }
  return tokens;
}

describe('contrast helpers', () => {
  it('match the WCAG reference values', () => {
    expect(contrastRatio(parseHex('#000'), parseHex('#fff'))).toBeCloseTo(21, 5);
    expect(contrastRatio(parseHex('#777777'), parseHex('#ffffff'))).toBeCloseTo(4.48, 2);
  });
});

describe.each([
  ['light', ':root'],
  ['dark', '.dark'],
])('%s theme', (_theme, selector) => {
  const tokens = tokensOf(selector);

  it.each(CONTRAST_PAIRS.map((pair) => [pair.label, pair] as const))(
    '%s meets WCAG 2.2 AA',
    (_label, pair) => {
      expect(pairRatio(pair, tokens)).toBeGreaterThanOrEqual(pair.minimum);
    },
  );
});
