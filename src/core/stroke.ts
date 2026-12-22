import type { Ball, Vec3 } from './ball';
import type { Stroke } from './input';
import { aimShot, dropBall } from './shot';
import { REACH, STROKES } from './tuning';
import { type Zone, zoneCentre, ZONES } from './zones';

const TARGETS = ZONES.map(zoneCentre);

// Everything here is as the side that plays sees it: `seenFrom` turns it for the other side.

/** Whether a player whose feet are at `player` can hit a ball at `ball` (R9). */
export function withinReach(player: Vec3, ball: Vec3): boolean {
  return (
    Math.abs(ball.x - player.x) <= REACH.side &&
    ball.z >= player.z - REACH.front &&
    ball.z <= player.z + REACH.back &&
    ball.y >= REACH.lowest &&
    ball.y <= REACH.highest
  );
}

/**
 * The ball that a stroke sends from the contact point to the centre of the aimed zone (R10, R12).
 * With no possible path to it, the ball goes to the closest zone that has one. With none at all, it
 * drops where it was hit.
 */
export function strike(contact: Vec3, stroke: Stroke, aim: Zone): Ball {
  const aimed = zoneCentre(aim);
  const distance = ({ x, z }: { x: number; z: number }) => Math.hypot(x - aimed.x, z - aimed.z);
  for (const target of TARGETS.toSorted((a, b) => distance(a) - distance(b))) {
    const ball = aimShot(contact, target, STROKES[stroke]);
    if (ball) return ball;
  }
  return dropBall(contact);
}
