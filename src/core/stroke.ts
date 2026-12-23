import { between, type Ball, type Vec3 } from './ball';
import type { Stroke } from './input';
import { aimShot, dropBall, reachesTable, type ShotStyle } from './shot';
import { TABLE } from './table';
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
 * then one deviation that nothing corrects. Up to `POWER.safe`, `power` goes from the neutral ideal ball
 * to a faster one, which still lands. The rest speeds up the ball after it is solved, so it flies too far.
 */
export function strike(
  contact: Vec3,
  stroke: Stroke,
  aim: Zone,
  power: number = POWER.neutral,
): Ball {
  const { speed, spin } = STROKES[stroke];
  const neutral = idealBall(contact, aim, { speed, spin });
  if (power <= POWER.neutral) return neutral;
  const safe = fasterBall(neutral, zoneCentre(aim), { speed: speed * POWER.safe, spin });
  const share = (power - POWER.neutral) / (POWER.safe - POWER.neutral);
  if (share <= 1) return blend(neutral, safe, share);
  const excess = power / POWER.safe;
  const { x, y, z } = safe.velocity;
  // A ball hit downwards is not sent down faster, or a high one would land whatever the power.
  return { ...safe, velocity: { x: x * excess, y: Math.max(y, y * excess), z: z * excess } };
}

/** How much faster than the neutral ball the safe one should be. Without it, it is aimed deeper. */
const FASTER = 1.15;
const DEEPER = 0.06;
/** The deepest target, as z: the table without the room for a small error. */
const DEEPEST = 0.05 - TABLE.length / 2;
/** In how many parts the way to the faster ball is checked: a ball between two that clear the net can touch it. */
const BLENDS = 8;

const groundSpeed = ({ velocity: { x, z } }: Ball) => Math.hypot(x, z);

/**
 * A ball with this style, faster than `neutral`, that lands, like every ball between the two. The net
 * leaves little room to hit a low ball harder: when the aimed target is too close for that, the ball
 * goes deeper, on the same side of the table. Gives `neutral` when there is none.
 */
function fasterBall(neutral: Ball, { x, z }: { x: number; z: number }, style: ShotStyle): Ball {
  let fastest = neutral;
  for (let depth = z; depth >= DEEPEST; depth -= DEEPER) {
    const ball = aimShot(neutral.position, { x, z: depth }, style);
    if (!ball || groundSpeed(ball) <= groundSpeed(fastest)) continue;
    const parts = Array.from({ length: BLENDS - 1 }, (_, i) => (i + 1) / BLENDS);
    if (!parts.every((share) => reachesTable(blend(neutral, ball, share)))) continue;
    fastest = ball;
    if (groundSpeed(fastest) >= FASTER * groundSpeed(neutral)) break;
  }
  return fastest;
}

/** The ball at `share` (0 to 1) of the way from `a` to `b`, which leave from the same point. */
const blend = (a: Ball, b: Ball, share: number): Ball => ({
  position: a.position,
  velocity: between(a.velocity, b.velocity, share),
  spin: between(a.spin, b.spin, share),
});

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
