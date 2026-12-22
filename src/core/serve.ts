import { stepBall, type Ball, type Vec3 } from './ball';
import { STEP } from './clock';
import { IDLE, type PlayerInput, type Stroke } from './input';
import type { Random } from './random';
import { dropBall } from './shot';
import { BOT_SERVE, HELD_BALL, SERVE_SPEEDS, STROKES } from './tuning';
import { type Zone, zoneCentre } from './zones';

/** The hits that are tried, by how fast the ball goes up at first, in m/s, from the lowest. */
const LOWEST_HIT = -4;
const HIGHEST_HIT = 4;
const HIT_INTERVAL = 0.25;
/** Each one divides by 2 the interval that contains the forward speed. */
const HALVINGS = 10;
/** How close to the target a serve must land, in metres. */
const PRECISION = 0.05;

/** Where the ball waits, for a server whose feet are at `feet`, as that side sees itself. */
export function ballInHand({ x, y, z }: Vec3): Ball {
  return dropBall({ x: x + HELD_BALL.x, y: y + HELD_BALL.y, z: z + HELD_BALL.z });
}

/**
 * The first serve found, up to the speed given for the stroke, that bounces on the server's side,
 * clears the net and lands on the centre of the aimed zone (R4, R15), as the server sees it. The ball
 * drops when there is none.
 */
export function strikeServe(from: Vec3, stroke: Stroke, aim: Zone): Ball {
  const target = zoneCentre(aim);
  const { spin } = STROKES[stroke];
  const across = target.x - from.x;
  const along = target.z - from.z;
  const distance = Math.hypot(across, along);
  const [sideways, forwards] = [across / distance, along / distance];
  // The spin is square to the flight, so the ball stays in the vertical plane of the target.
  const hit = (up: number, forward: number): Ball => ({
    position: from,
    velocity: { x: sideways * forward, y: up, z: forwards * forward },
    spin: { x: spin * forwards, y: 0, z: -spin * sideways },
  });

  for (let up = LOWEST_HIT; up <= HIGHEST_HIT; up += HIT_INTERVAL) {
    let slow = 0;
    let fast: number = SERVE_SPEEDS[stroke];
    for (let i = 0; i < HALVINGS; i++) {
      const middle = (slow + fast) / 2;
      if (overshoot(hit(up, middle), target.z) > 0) fast = middle;
      else slow = middle;
    }
    const serve = hit(up, slow);
    if (Math.abs(overshoot(serve, target.z)) < PRECISION) return serve;
  }
  return dropBall(from);
}

/** How far behind `targetZ` a serve lands, in metres: infinite when it is not valid (R4). */
function overshoot(serve: Ball, targetZ: number): number {
  let ball = serve;
  let bounced = false;
  for (;;) {
    const moved = stepBall(ball, STEP);
    ball = moved.ball;
    const onOwnSide = ball.position.z > 0;
    for (const event of moved.events) {
      const expected = event.type === 'bounce' && onOwnSide !== bounced;
      // Too weak: it falls again on the own side, or touches the net.
      if (event.type === 'net' || (!expected && onOwnSide)) return -Infinity;
      if (!expected) return Infinity;
      if (bounced) return targetZ - ball.position.z;
      bounced = true;
    }
  }
}

/** What the bot asks for to serve: a stroke and a zone drawn at random. */
export function drawBotServe(random: Random): PlayerInput {
  const pick = <T>(choices: readonly [T, ...T[]]): T =>
    choices[Math.floor(random() * choices.length)] ?? choices[0];
  const aim = { side: pick(BOT_SERVE.sides), depth: pick(BOT_SERVE.depths) };
  return { ...IDLE, aim, stroke: pick(BOT_SERVE.strokes) };
}
