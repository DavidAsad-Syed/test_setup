import { TABLE } from './table';

/** From -x to +x. */
export const SIDES = ['left', 'centre', 'right'] as const;
/** From the net to the far end. */
export const DEPTHS = ['short', 'middle', 'long'] as const;

/** One of the 9 targets on the far side of the table (R10). */
export interface Zone {
  side: (typeof SIDES)[number];
  depth: (typeof DEPTHS)[number];
}

export const ZONE_SIZE = {
  width: TABLE.width / SIDES.length,
  length: TABLE.length / 2 / DEPTHS.length,
} as const;

export function zoneCentre({ side, depth }: Zone): { x: number; z: number } {
  return {
    x: (SIDES.indexOf(side) + 0.5) * ZONE_SIZE.width - TABLE.width / 2,
    z: -(DEPTHS.indexOf(depth) + 0.5) * ZONE_SIZE.length,
  };
}
