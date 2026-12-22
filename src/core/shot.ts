import { fly, stepBall, TABLE_CONTACT, type Ball, type Vec3 } from './ball';
import { STEP } from './clock';
import { MAX_FLIGHT } from './tuning';

/** `speed` is the average one along the ground; `spin` is above 0 for topspin, below for slice. */
export type ShotStyle = Readonly<{ speed: number; spin: number }>;
type Spot = Readonly<{ x: number; z: number }>;

/** How close to the target the solved flight must land, in metres. */
const PRECISION = 0.002;
const MAX_CORRECTIONS = 20;
/** Each try flies this much longer, so higher, than the one before. */
const LONGER = 1.06;

/**
 * The fastest ball, up to the speed of `style`, that leaves `from`, clears the net and first bounces on
 * `target`. Null when there is none that flies for at most `MAX_FLIGHT`.
 */
export function aimShot(from: Vec3, target: Spot, { speed, spin }: ShotStyle): Ball | null {
  const distance = Math.hypot(target.x - from.x, target.z - from.z);
  // At least one step: straight above the contact point, the distance is 0.
  for (let time = Math.max(distance / speed, STEP); time <= MAX_FLIGHT; time *= LONGER) {
    const ball = solveFlight(from, target, spin, time);
    if (ball && reachesTable(ball)) return ball;
  }
  return null;
}

/** What is left when no shot is possible: the ball falls where it is. */
export function dropBall(position: Vec3): Ball {
  const still = { x: 0, y: 0, z: 0 };
  return { position, velocity: still, spin: still };
}

/** Finds the velocity that brings the ball down on `target` after `time`, whatever is on the way. */
function solveFlight(from: Vec3, target: Spot, spin: number, time: number): Ball | null {
  const steps = Math.max(1, Math.round(time / STEP));
  const duration = steps * STEP;
  const across = target.x - from.x;
  const along = target.z - from.z;
  const distance = Math.hypot(across, along) || 1;
  // Topspin turns around the horizontal axis that is square to the flight.
  const axis = { x: (spin * along) / distance, y: 0, z: (-spin * across) / distance };
  let velocity: Vec3 = { x: 0, y: 0, z: 0 };

  for (let i = 0; i < MAX_CORRECTIONS; i++) {
    const start: Ball = { position: from, velocity, spin: axis };
    let ball = start;
    for (let step = 0; step < steps; step++) ball = fly(ball, STEP);
    const x = target.x - ball.position.x;
    const y = TABLE_CONTACT - ball.position.y;
    const z = target.z - ball.position.z;
    if (Math.hypot(x, y, z) < PRECISION) return start;
    velocity = {
      x: velocity.x + x / duration,
      y: velocity.y + y / duration,
      z: velocity.z + z / duration,
    };
  }
  return null;
}

/** Whether the first thing the ball touches is the table: a solved flight comes down only once. */
function reachesTable(ball: Ball): boolean {
  for (let time = 0; time < 2 * MAX_FLIGHT; time += STEP) {
    const { ball: next, events } = stepBall(ball, STEP);
    if (events[0]) return events[0].type === 'bounce';
    ball = next;
  }
  return false;
}
