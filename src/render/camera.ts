import { MathUtils, type PerspectiveCamera } from 'three';
import type { Vec3 } from '../core/ball';
import { TABLE } from '../core/table';

const HEIGHT = 3.5;
const DISTANCE_BEHIND = 3;
/**
 * How far in front of the player it looks: far enough to see the head of the bot under the line of the
 * score, near enough to see the floor under a ball in reach (R23).
 */
const LOOK_AHEAD = 2.2;
const FIELD_OF_VIEW = 36;
/** Share of the player's sideways position that the view follows: it keeps the paddle in view. */
const SIDEWAYS_FOLLOW = 0.35;
/** Narrower windows get a taller field of view, so that the table is never cut at the sides. */
const NARROWEST_ASPECT = 4 / 3;

/** Places the camera behind and above the player, with the whole table in view (R21). */
export function aimCamera(
  camera: PerspectiveCamera,
  player: Vec3,
  width: number,
  height: number,
): void {
  // A minimised window can measure 0.
  camera.aspect = Math.max(width, 1) / Math.max(height, 1);
  const halfHeight = Math.tan(MathUtils.degToRad(FIELD_OF_VIEW / 2));
  const widening = Math.max(1, NARROWEST_ASPECT / camera.aspect);
  camera.fov = MathUtils.radToDeg(2 * Math.atan(halfHeight * widening));
  camera.position.set(player.x, HEIGHT, player.z + DISTANCE_BEHIND);
  camera.lookAt(player.x * SIDEWAYS_FOLLOW, TABLE.height, player.z - LOOK_AHEAD);
  camera.updateProjectionMatrix();
}
