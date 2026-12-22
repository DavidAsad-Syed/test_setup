import type { Side, Vec3 } from './ball';

/** Table dimensions in metres. The origin is the centre of the table, on the floor; the player is at +z. */
export const TABLE = {
  length: 2.74,
  width: 1.525,
  height: 0.76,
  netHeight: 0.1525,
} as const;

/**
 * The same point, speed or spin as `side` sees it: every side sees itself at +z, playing towards -z.
 * It is a half turn around the centre of the table, so it also turns what a side sees back into the
 * coordinates of the table.
 */
export function seenFrom(side: Side, { x, y, z }: Vec3): Vec3 {
  // Not `-x`, which turns 0 into -0.
  return side === 'player' ? { x, y, z } : { x: 0 - x, y, z: 0 - z };
}

/**
 * Where a side can stand, in metres and as it sees itself: its end of the table and a little on each
 * side of it.
 */
export const PLAYER_AREA = { minX: -1.4, maxX: 1.4, minZ: 1.45, maxZ: 2.4 } as const;

/** Where the feet of a side are at the start of a match, as it sees itself. */
export const START_POSITION: Vec3 = { x: 0, y: 0, z: 2 };

/** Whether a point is over or under the table top, its edges included. */
export function withinTableEdges({ x, z }: { x: number; z: number }): boolean {
  return Math.abs(x) <= TABLE.width / 2 && Math.abs(z) <= TABLE.length / 2;
}

/** Height of the first surface straight below a point: the table top, or the floor. */
export function surfaceBelow(point: Vec3): number {
  return withinTableEdges(point) && point.y >= TABLE.height ? TABLE.height : 0;
}
