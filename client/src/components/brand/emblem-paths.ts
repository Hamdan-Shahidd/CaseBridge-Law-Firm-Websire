/**
 * The Bridge-Shield's drawing (brand section 01), in a 40 × 47 box: shield, deck and piers,
 * arch and water as strokes, and the keystone as a filled diamond. Shared by the SVG emblem and
 * by drawings made in a canvas, such as the case file in the home page's story.
 */
export const EMBLEM_STROKES = [
  // Shield
  'M3 3H37V24C37 34 29.5 40.5 20 44C10.5 40.5 3 34 3 24Z',
  // Deck and piers
  'M9 14H31',
  'M11.5 14V27',
  'M28.5 14V27',
  // Arch, from pier to pier
  'M11.5 27C11.5 21.5 15.2 18.6 20 18.6C24.8 18.6 28.5 21.5 28.5 27',
  // Water below
  'M15 32.5H18.4',
  'M21.6 32.5H25',
];

export const EMBLEM_KEYSTONE = 'M20 14.9L21.7 17.1L20 19.3L18.3 17.1Z';
