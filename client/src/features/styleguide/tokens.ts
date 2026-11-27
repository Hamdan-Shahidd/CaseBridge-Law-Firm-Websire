/** Token groups shown on /styleguide. Names match the custom properties in index.css. */
export const TOKEN_GROUPS: { title: string; note: string; tokens: string[] }[] = [
  {
    title: 'Surfaces and text',
    note: 'The page is marble; cards and the header are white, so content sits slightly forward.',
    tokens: ['background', 'card', 'muted', 'foreground', 'muted-foreground', 'border'],
  },
  {
    title: 'Brand and interaction',
    note: 'Indus indigo for actions and links. The focus ring is a deeper indigo, drawn at 50%.',
    tokens: ['primary', 'secondary', 'accent', 'input', 'ring', 'stamp'],
  },
  {
    title: 'Status',
    note: 'Always paired with words: a badge says "Rejected", never just shows red.',
    tokens: [
      'destructive',
      'destructive-muted',
      'success',
      'success-muted',
      'warning',
      'warning-muted',
      'info',
      'info-muted',
    ],
  },
];

export const ALL_TOKENS = [
  ...new Set([
    ...TOKEN_GROUPS.flatMap((group) => group.tokens),
    'card-foreground',
    'popover',
    'popover-foreground',
    'primary-foreground',
    'secondary-foreground',
    'accent-foreground',
    'destructive-foreground',
  ]),
];

/** Current token values, read from the page, so they follow the light/dark switch. */
export function readTokens(): Record<string, string> {
  const style = getComputedStyle(document.documentElement);
  return Object.fromEntries(
    ALL_TOKENS.map((name) => [name, style.getPropertyValue(`--${name}`).trim()]),
  );
}
