import type { Vec3 } from './ball';

/** Table dimensions in metres. The origin is the centre of the table, on the floor; the player is at +z. */
export const TABLE = {
  length: 2.74,
  width: 1.525,
  height: 0.76,
  netHeight: 0.1525,
} as const;

/** Where the player can stand, in metres: their side of the table and a little on each side of it. */
export const PLAYER_AREA = { minX: -1.4, maxX: 1.4, minZ: 1.7, maxZ: 3 } as const;

/** Height of the first surface straight below a point: the table top, or the floor. */
export function surfaceBelow(point: Vec3): number {
  const aboveTable =
    Math.abs(point.x) <= TABLE.width / 2 &&
    Math.abs(point.z) <= TABLE.length / 2 &&
    point.y >= TABLE.height;
  return aboveTable ? TABLE.height : 0;
}
