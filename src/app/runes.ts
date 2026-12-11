/**
 * Twelve made-up runes, drawn as strokes in a 6 x 10 box, so they need no font.
 * Used by the Arcane Lock puzzles, the rune ring effect and the editor.
 */
export const RUNES = [
  'M1 0V10M1 2L5 0M1 5L5 3',
  'M1 10V0L5 4V10',
  'M1 0V10M1 3L5 5L1 7',
  'M3 0V10M3 3L0 0M3 3L6 0',
  'M0 0L6 10M6 0L0 10',
  'M3 0V10M0 4L3 2L6 4',
  'M1 0V10M5 0V10M1 5L5 3',
  'M3 0L6 5L3 10L0 5Z',
  'M1 0V10M1 0L5 3L1 6L5 10',
  'M3 0V10M0 3H6M0 7H6',
  'M0 10L3 0L6 10M1 6H5',
  'M1 0V10M1 5H5V10',
];

/** Rune names, for the GM and for screen readers. */
export const RUNE_NAMES = ['Fehu', 'Ur', 'Thorn', 'Elk', 'Gift', 'Arrow', 'Hail', 'Ing', 'Rider', 'Need', 'Spear', 'Gate'];

/** The eight ring symbols are the first eight runes. */
export const RING_SYMBOL_NAMES = RUNE_NAMES.slice(0, 8);

export const ELEMENT_COLOR: Record<string, string> = {
  fire: '#d9622b',
  water: '#4f86a8',
  earth: '#8a6a3c',
  air: '#b9c4c9',
  light: '#e8d27a',
  shadow: '#4b3f5e',
  blood: '#9e1f1f',
  salt: '#e6e1d3',
};
