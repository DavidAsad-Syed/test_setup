import { STEP } from './clock';
import { TABLE, withinTableEdges } from './table';
import { DRAG, GRAVITY, GRIP, MAGNUS, NET_CLIP_KEEP, NET_STOP_KEEP, RESTITUTION } from './tuning';

export type Vec3 = Readonly<{ x: number; y: number; z: number }>;

/** `spin` is the angular velocity in rad/s: for a ball flying towards -z, x < 0 is topspin. */
export type Ball = Readonly<{ position: Vec3; velocity: Vec3; spin: Vec3 }>;

export type Side = 'player' | 'bot';

export const opponent = (side: Side): Side => (side === 'player' ? 'bot' : 'player');

export type BallEvent = { type: 'bounce'; side: Side } | { type: 'net' } | { type: 'floor' };

export const BALL_RADIUS = 0.02;

/** Height of the ball's centre when it touches the table. */
export const TABLE_CONTACT = TABLE.height + BALL_RADIUS;
const NET_TOP = TABLE.height + TABLE.netHeight;

/** Something met after a `share` (0 to 1) of the movement, and how the ball reacts to it. */
type Contact = { share: number; event: BallEvent; react: (ball: Ball) => Ball };

/**
 * Moves the ball by `dt` seconds and lists what it touched, in order.
 * The movement is swept, so a fast ball cannot jump over the table or the net.
 * An impossible ball (invalid number, speed that overflows) is ignored: it comes back unchanged.
 */
export function stepBall(ball: Ball, dt: number): { ball: Ball; events: BallEvent[] } {
  const events: BallEvent[] = [];
  const pull = acceleration(ball);
  let current = ball;
  let timeLeft = dt;
  let end = fly(ball, dt, pull).position;
  if (!Number.isFinite(end.x + end.y + end.z)) return { ball, events };

  for (;;) {
    const contact = firstContact(current.position, end);
    const share = contact?.share ?? 1;
    const velocity = add(current.velocity, pull, timeLeft * share);
    if (!contact) return { ball: { ...current, position: end, velocity }, events };
    events.push(contact.event);
    const position = between(current.position, end, share);
    current = contact.react({ ...current, position, velocity });
    timeLeft *= 1 - share;
    // Without `pull`, the ball always leaves what it touched, so this loop ends.
    end = add(current.position, current.velocity, timeLeft);
  }
}

/** Moves the ball by `dt` seconds as if there were nothing to touch. */
export function fly(ball: Ball, dt: number, pull = acceleration(ball)): Ball {
  return {
    position: add(add(ball.position, ball.velocity, dt), pull, dt ** 2 / 2),
    velocity: add(ball.velocity, pull, dt),
    spin: ball.spin,
  };
}

/** Follows a ball to the first thing it touches; there is no `event` if `seconds` pass before. */
export function firstTouch(
  start: Ball,
  seconds: number,
): { before: Ball; after: Ball; event?: BallEvent } {
  let before = start;
  for (let time = 0; time < seconds; time += STEP) {
    const { ball: after, events } = stepBall(before, STEP);
    if (events[0]) return { before, after, event: events[0] };
    before = after;
  }
  return { before, after: before };
}

function acceleration({ velocity: v, spin: s }: Ball): Vec3 {
  const drag = DRAG * Math.hypot(v.x, v.y, v.z);
  return {
    x: MAGNUS * (s.y * v.z - s.z * v.y) - drag * v.x,
    y: MAGNUS * (s.z * v.x - s.x * v.z) - drag * v.y - GRAVITY,
    z: MAGNUS * (s.x * v.y - s.y * v.x) - drag * v.z,
  };
}

function firstContact(start: Vec3, end: Vec3): Contact | undefined {
  let first: Contact | undefined;
  for (const meet of [meetTable, meetNet, meetFloor]) {
    const contact = meet(start, end);
    if (contact && (!first || contact.share < first.share)) first = contact;
  }
  return first;
}

function meetTable(start: Vec3, end: Vec3): Contact | undefined {
  const share = shareToFall(TABLE_CONTACT, start, end);
  if (share === undefined) return undefined;
  const point = between(start, end, share);
  if (!withinTableEdges(point)) return undefined;
  return {
    share,
    event: { type: 'bounce', side: point.z > 0 ? 'player' : 'bot' },
    react: (ball) => bounce(ball, TABLE_CONTACT),
  };
}

function meetFloor(start: Vec3, end: Vec3): Contact | undefined {
  const share = shareToFall(BALL_RADIUS, start, end);
  if (share === undefined) return undefined;
  return { share, event: { type: 'floor' }, react: (ball) => bounce(ball, BALL_RADIUS) };
}

function meetNet(start: Vec3, end: Vec3): Contact | undefined {
  const from = Math.sign(start.z);
  if (from === 0 || end.z * from > 0) return undefined;
  const share = start.z / (start.z - end.z);
  const { x, y } = between(start, end, share);
  if (Math.abs(x) > TABLE.width / 2 || y < TABLE.height || y >= NET_TOP + BALL_RADIUS) {
    return undefined;
  }
  return {
    share,
    event: { type: 'net' },
    react: y > NET_TOP ? clipNet : (b) => stopAtNet(b, from),
  };
}

/** Share of the movement after which the ball goes down through `height`, if it does. */
function shareToFall(height: number, start: Vec3, end: Vec3): number | undefined {
  if (start.y < height || end.y >= height) return undefined;
  return (start.y - height) / (start.y - end.y);
}

const clipNet = ({ position, velocity, spin }: Ball): Ball => ({
  position: { ...position, z: 0 },
  velocity: scale(velocity, NET_CLIP_KEEP),
  spin,
});

/** Sends the ball back to the side it came `from` (the sign of z). */
function stopAtNet({ position, velocity, spin }: Ball, from: number): Ball {
  const slowed = scale(velocity, NET_STOP_KEEP);
  return {
    position: { ...position, z: from * BALL_RADIUS },
    velocity: { ...slowed, z: from * Math.abs(slowed.z) },
    spin: scale(spin, NET_STOP_KEEP),
  };
}

/**
 * Bounce on a horizontal surface, which slows the sliding of the contact point. Slice slides more, so
 * it loses more speed. Topspin slides less, or even backwards, and is then pushed forwards.
 */
function bounce({ position, velocity, spin }: Ball, height: number): Ball {
  const pushX = -GRIP * (velocity.x + BALL_RADIUS * spin.z);
  const pushZ = -GRIP * (velocity.z - BALL_RADIUS * spin.x);
  // Spin gained per unit of push, for a hollow ball (inertia 2/3 m r²).
  const turn = 3 / (2 * BALL_RADIUS);
  return {
    position: { ...position, y: height },
    velocity: {
      x: velocity.x + pushX,
      y: Math.abs(velocity.y) * RESTITUTION,
      z: velocity.z + pushZ,
    },
    spin: { x: spin.x - turn * pushZ, y: spin.y, z: spin.z + turn * pushX },
  };
}

const scale = (v: Vec3, k: number): Vec3 => ({ x: v.x * k, y: v.y * k, z: v.z * k });

/** a + b * k */
const add = (a: Vec3, b: Vec3, k: number): Vec3 => ({
  x: a.x + b.x * k,
  y: a.y + b.y * k,
  z: a.z + b.z * k,
});

/** The point at `share` (0 to 1) of the way from `a` to `b`. */
export const between = (a: Vec3, b: Vec3, share: number): Vec3 => add(a, add(b, a, -1), share);
