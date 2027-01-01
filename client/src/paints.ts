/** Player colours, in the order they are handed out. The first two stay distinct for colour-blind players. */
export const PAINTS = [
  '#2f55f2', // cobalt
  '#ffb60a', // marigold
  '#f0402f', // tomato
  '#1aa152', // leaf
  '#8e3df0', // violet
  '#ff74b8', // pink
  '#12b9c4', // turquoise
  '#8a4b22', // umber
] as const;

export const FLOOR = '#f7f9fc';
/** What lies beyond the edge of the floor */
export const PRIMER = '#c3cddd';
export const INK = '#1b2150';
export const DANGER = '#e0240f';

/** The colour of a floor tile: 0 is bare, otherwise player colour + 1 */
export const tileColor = (tile: number): string => (tile === 0 ? FLOOR : PAINTS[tile - 1]!);
