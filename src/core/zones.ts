import { TABLE } from './table';

/** From -x to +x. */
const SIDES = ['left', 'centre', 'right'] as const;
/** From the net to the far end. */
const DEPTHS = ['short', 'middle', 'long'] as const;

/** One of the 9 targets on the opponent's half of the table, as the side that aims sees it (R10). */
export interface Zone {
  side: (typeof SIDES)[number];
  depth: (typeof DEPTHS)[number];
}

export const ZONE_SIZE = {
  width: TABLE.width / SIDES.length,
  length: TABLE.length / 2 / DEPTHS.length,
} as const;

/** The zone of a stroke when none was chosen (R10). */
export const CENTRE: Zone = { side: 'centre', depth: 'middle' };

export const ZONES = SIDES.flatMap((side) => DEPTHS.map((depth): Zone => ({ side, depth })));

export function zoneCentre({ side, depth }: Zone): { x: number; z: number } {
  return {
    x: (SIDES.indexOf(side) + 0.5) * ZONE_SIZE.width - TABLE.width / 2,
    z: -(DEPTHS.indexOf(depth) + 0.5) * ZONE_SIZE.length,
  };
}
