import type { Ball, Vec3 } from './ball';
import type { Stroke } from './input';
import { aimShot, dropBall, type ShotStyle } from './shot';
import { POWER, REACH, STROKES } from './tuning';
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
 * The ball that a stroke sends from the contact point, in two steps: the ideal ball to the aimed zone,
 * then one deviation that nothing corrects. Up to `POWER.safe`, `power` asks for a faster ideal ball,
 * which still lands. The rest speeds up the ball after it is solved, so it flies too far.
 */
export function strike(
  contact: Vec3,
  stroke: Stroke,
  aim: Zone,
  power: number = POWER.neutral,
): Ball {
  const { speed, spin } = STROKES[stroke];
  const ideal = idealBall(contact, aim, { speed: speed * Math.min(power, POWER.safe), spin });
  const excess = Math.max(1, power / POWER.safe);
  const { x, y, z } = ideal.velocity;
  return { ...ideal, velocity: { x: x * excess, y: y * excess, z: z * excess } };
}

/**
 * The ball that lands on the centre of the aimed zone (R10, R12). With no possible path to it, the ball
 * goes to the closest zone that has one. With none at all, it drops where it was hit.
 */
function idealBall(contact: Vec3, aim: Zone, style: ShotStyle): Ball {
  const aimed = zoneCentre(aim);
  const distance = ({ x, z }: { x: number; z: number }) => Math.hypot(x - aimed.x, z - aimed.z);
  for (const target of TARGETS.toSorted((a, b) => distance(a) - distance(b))) {
    const ball = aimShot(contact, target, style);
    if (ball) return ball;
  }
  return dropBall(contact);
}
