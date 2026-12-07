/**
 * WCAG 2.x contrast for the design tokens. Used by the contrast test (which fails the build on a
 * bad token) and by /styleguide (which shows each ratio).
 */

export type Rgb = readonly [number, number, number];

export function parseHex(value: string): Rgb {
  const hex = value.trim().replace('#', '');
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
  if (!/^[0-9a-f]{6}$/i.test(full)) throw new Error(`Not a hex colour: ${value}`);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as unknown as Rgb;
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function luminance([r, g, b]: Rgb): number {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** A colour drawn at `alpha` opacity over a background, as Tailwind's `/50` modifiers do. */
export function over(color: Rgb, background: Rgb, alpha: number): Rgb {
  return color.map((c, i) =>
    Math.round(c * alpha + background[i]! * (1 - alpha)),
  ) as unknown as Rgb;
}

export interface ContrastPair {
  label: string;
  /** Token names, without `--`. */
  foreground: string;
  background: string;
  /** Opacity the foreground is drawn at, if not solid (focus ring, tinted fills). */
  foregroundAlpha?: number;
  /** Text needs 4.5:1; borders and focus indicators need 3:1 (WCAG 1.4.3 and 1.4.11). */
  minimum: 4.5 | 3;
}

const text = (label: string, foreground: string, background: string): ContrastPair => ({
  label,
  foreground,
  background,
  minimum: 4.5,
});

/** Every pairing the components actually use. Add one when a component uses a new pairing. */
export const CONTRAST_PAIRS: ContrastPair[] = [
  text('Body text on the page', 'foreground', 'background'),
  text('Body text on a card', 'card-foreground', 'card'),
  text('Supporting text on the page', 'muted-foreground', 'background'),
  text('Supporting text on a card', 'muted-foreground', 'card'),
  text('Supporting text and inactive tabs on muted', 'muted-foreground', 'muted'),
  text('Primary button', 'primary-foreground', 'primary'),
  text('Gold button', 'metal-foreground', 'metal'),
  text('Links on the page', 'primary', 'background'),
  text('Links on a card', 'primary', 'card'),
  text('Secondary button', 'secondary-foreground', 'secondary'),
  text('Hovered menu item', 'accent-foreground', 'accent'),
  text('Popover text', 'popover-foreground', 'popover'),
  text('Destructive button', 'destructive-foreground', 'destructive'),
  text('Error text on a card', 'destructive', 'card'),
  text('Error text on the page', 'destructive', 'background'),
  text('Error alert and badge', 'destructive', 'destructive-muted'),
  text('Success alert and badge', 'success', 'success-muted'),
  text('Warning alert and badge', 'warning', 'warning-muted'),
  text('Info alert and badge', 'info', 'info-muted'),
  text('Hearing change or deadline (Signal Rust)', 'signal', 'signal-muted'),
  text('Signal Rust date on a card', 'signal', 'card'),
  text('Signal Rust date on the page', 'signal', 'background'),
  text('Gold Deep or Soft Gold text on the page', 'muted-foreground', 'background'),
  {
    label: 'Soft destructive button (10% tint)',
    foreground: 'destructive',
    background: 'card',
    foregroundAlpha: -0.1,
    minimum: 4.5,
  },
  { label: 'Field border on a card', foreground: 'input', background: 'card', minimum: 3 },
  {
    label: 'Bridge line and emblem strokes',
    foreground: 'metal',
    background: 'background',
    minimum: 3,
  },
  { label: 'Field border on the page', foreground: 'input', background: 'background', minimum: 3 },
  {
    label: 'Focus ring (50%) on the page',
    foreground: 'ring',
    background: 'background',
    foregroundAlpha: 0.5,
    minimum: 3,
  },
  {
    label: 'Focus ring (50%) on a card',
    foreground: 'ring',
    background: 'card',
    foregroundAlpha: 0.5,
    minimum: 3,
  },
];

/**
 * The contrast of a pair, given token values. A negative alpha means the *background* is the
 * foreground colour tinted at that opacity over the named background (as in `bg-destructive/10`).
 */
export function pairRatio(pair: ContrastPair, tokens: Record<string, string>): number {
  const value = (name: string) => {
    const raw = tokens[name];
    if (!raw) throw new Error(`Missing token --${name}`);
    return parseHex(raw);
  };
  const fg = value(pair.foreground);
  const bg = value(pair.background);
  const alpha = pair.foregroundAlpha;
  if (alpha === undefined) return contrastRatio(fg, bg);
  if (alpha < 0) return contrastRatio(fg, over(fg, bg, -alpha));
  return contrastRatio(over(fg, bg, alpha), bg);
}
