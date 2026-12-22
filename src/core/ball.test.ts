import { describe, expect, it } from 'vitest';
import { BALL_RADIUS, firstTouch, stepBall, type Ball, type BallEvent, type Vec3 } from './ball';
import { STEP } from './clock';
import { TABLE } from './table';
import { GRAVITY } from './tuning';

const vec = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const NO_SPIN = vec(0, 0, 0);
// For a ball flying towards the bot (-z).
const TOPSPIN = vec(-150, 0, 0);
const SLICE = vec(150, 0, 0);

const REST_HEIGHT = TABLE.height + BALL_RADIUS;
const NET_TOP = TABLE.height + TABLE.netHeight;

const ball = (position: Vec3, velocity: Vec3, spin = NO_SPIN): Ball => ({
  position,
  velocity,
  spin,
});
/** A rally shot from the player's end line. */
const shot = (spin: Vec3) => ball(vec(0, 1, 1.4), vec(0, 1.8, -5), spin);

type Moment = { ball: Ball; event: BallEvent | undefined };

/** Simulates `seconds` and keeps every step. */
function fly(start: Ball, seconds: number): Moment[] {
  const path: Moment[] = [];
  let current = start;
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    const result = stepBall(current, STEP);
    current = result.ball;
    path.push({ ball: current, event: result.events[0] });
  }
  return path;
}

const eventsOf = (path: Moment[]) => path.flatMap(({ event }) => (event ? [event] : []));

describe('flight', () => {
  it('falls under gravity', () => {
    const { ball: next, events } = stepBall(ball(vec(0, 2, 0.5), NO_SPIN), STEP);
    expect(next.velocity.y).toBeCloseTo(-GRAVITY * STEP);
    expect(next.position.y).toBeLessThan(2);
    expect(events).toEqual([]);
  });

  it('is shortened by air drag', () => {
    const start = ball(vec(0, 2, 5), vec(0, 0, -10));
    const end = fly(start, 0.4).at(-1)?.ball;
    expect(end?.velocity.z).toBeGreaterThan(-10);
    expect(end?.position.z).toBeGreaterThan(5 - 10 * 0.4 + 0.1);
  });

  it('R12: topspin lands shorter than no spin, and slice lands longer', () => {
    const [topspin, flat, slice] = [TOPSPIN, NO_SPIN, SLICE].map((spin) => {
      const landing = firstTouch(shot(spin), 3);
      expect(landing.event).toEqual({ type: 'bounce', side: 'bot' });
      return -landing.after.position.z;
    }) as [number, number, number];
    expect(topspin).toBeLessThan(flat - 0.1);
    expect(slice).toBeGreaterThan(flat + 0.1);
  });

  it('gives exactly the same path for the same start, and leaves its input alone', () => {
    const start = shot(TOPSPIN);
    const copy = structuredClone(start);
    expect(fly(start, 2)).toEqual(fly(copy, 2));
    expect(start).toEqual(copy);
  });
});

describe('the first thing a ball touches', () => {
  it('comes with the ball just before and just after it', () => {
    const start = ball(vec(0, 1.06, 0.7), NO_SPIN);
    const { before, after, event } = firstTouch(start, 3);
    expect(event).toEqual({ type: 'bounce', side: 'player' });
    expect(before.velocity.y).toBeLessThan(0);
    expect(after).toEqual(stepBall(before, STEP).ball);
    expect(after.velocity.y).toBeGreaterThan(0);
  });

  it('is nothing when the time is over before', () => {
    expect(firstTouch(ball(vec(0, 1.06, 0.7), NO_SPIN), 0.1).event).toBeUndefined();
  });
});

describe('table and floor', () => {
  it.each([
    ['a rally shot', shot],
    ['a fast flat shot', (spin: Vec3) => ball(vec(0, 0.8, -0.5), vec(0, -2, -15), spin)],
  ])(
    'R12: after the bounce of %s, topspin leaves faster than no spin, and slice slower',
    (_, launch) => {
      const [topspin, flat, slice] = [TOPSPIN, NO_SPIN, SLICE].map((spin) => {
        const { after, event } = firstTouch(launch(spin), 3);
        expect(event?.type).toBe('bounce');
        return -after.velocity.z;
      }) as [number, number, number];
      expect(topspin).toBeGreaterThan(flat + 0.3);
      expect(slice).toBeLessThan(flat - 0.3);
    },
  );

  it('a sideways bounce turns the ball into its direction', () => {
    const { after: next, event } = firstTouch(ball(vec(0, 0.8, 0.7), vec(2, -2, 0)), 3);
    expect(event?.type).toBe('bounce');
    expect(next.velocity.x).toBeLessThan(2);
    expect(next.spin.z).toBeLessThan(0);
  });

  it.each([
    ['player', 0.7],
    ['bot', -0.7],
  ])('reports one bounce on the side of the %s', (side, z) => {
    const path = fly(ball(vec(0, 1.06, z), NO_SPIN), 0.4);
    expect(eventsOf(path)).toEqual([{ type: 'bounce', side }]);
    // Regulation ball: dropped from 30 cm, it comes back up to 24 to 26 cm.
    const bounce = path.findIndex(({ event }) => event);
    const top = Math.max(...path.slice(bounce).map((moment) => moment.ball.position.y));
    expect(top - REST_HEIGHT).toBeGreaterThan(0.2);
    expect(top - REST_HEIGHT).toBeLessThan(0.28);
  });

  it.each([
    ['side', vec(TABLE.width / 2 + 0.01, 1, 0.7)],
    ['end', vec(0, 1, -TABLE.length / 2 - 0.01)],
  ])('a ball beyond the %s edge misses the table and reaches the floor', (_, position) => {
    const landing = firstTouch(ball(position, NO_SPIN), 3);
    expect(landing.event).toEqual({ type: 'floor' });
    expect(landing.after.position.y).toBeCloseTo(BALL_RADIUS, 1);
  });

  it('a ball that has stopped bouncing stays on the table', () => {
    const end = fly(ball(vec(0, 0.8, 0.7), NO_SPIN), 10).at(-1)?.ball;
    expect(end?.position.y).toBeGreaterThanOrEqual(REST_HEIGHT);
    expect(end?.position.y).toBeLessThan(REST_HEIGHT + 0.001);
  });
});

describe('net', () => {
  it('R8: a ball that clips the top loses speed and still crosses', () => {
    const start = ball(vec(0, NET_TOP + BALL_RADIUS / 2, 0.01), vec(0, 0, -6));
    const { ball: next, events } = stepBall(start, STEP);
    expect(events).toEqual([{ type: 'net' }]);
    expect(next.position.z).toBeLessThan(0);
    expect(Math.abs(next.velocity.z)).toBeLessThan(5);
    expect(eventsOf(fly(start, 0.4))).toEqual([{ type: 'net' }, { type: 'bounce', side: 'bot' }]);
  });

  it.each([
    ['player', 1],
    ['bot', -1],
  ])('R8: a ball from the %s that hits the net lower down does not cross', (side, sign) => {
    const start = ball(vec(0, NET_TOP - 0.03, 0.3 * sign), vec(0, 0, -6 * sign), SLICE);
    const path = fly(start, 1);
    expect(eventsOf(path).slice(0, 2)).toEqual([{ type: 'net' }, { type: 'bounce', side }]);
    for (const moment of path) expect(moment.ball.position.z * sign).toBeGreaterThan(0);
  });

  it.each([
    ['above', vec(0, NET_TOP + BALL_RADIUS + 0.01, 0.01)],
    ['beside', vec(TABLE.width / 2 + 0.01, NET_TOP - 0.05, 0.01)],
    ['under the table', vec(0, TABLE.height - 0.1, 0.01)],
  ])('a ball passing %s does not touch it', (_, position) => {
    const { ball: next, events } = stepBall(ball(position, vec(0, 0, -6)), STEP);
    expect(events).toEqual([]);
    expect(next.position.z).toBeLessThan(0);
  });
});

describe('a very fast ball (30 m/s) in one step', () => {
  it('does not go through the table', () => {
    const { ball: next, events } = stepBall(
      ball(vec(0, REST_HEIGHT + 0.01, 0.7), vec(0, -30, 0)),
      STEP,
    );
    expect(events).toEqual([{ type: 'bounce', side: 'player' }]);
    expect(next.position.y).toBeGreaterThan(REST_HEIGHT);
  });

  it('does not go through the net', () => {
    const { ball: next, events } = stepBall(
      ball(vec(0, NET_TOP - 0.05, 0.01), vec(0, 0, -30)),
      STEP,
    );
    expect(events).toEqual([{ type: 'net' }]);
    expect(next.position.z).toBeGreaterThan(0);
  });

  it('reports the table then the net when it meets both', () => {
    const { ball: next, events } = stepBall(
      ball(vec(0, REST_HEIGHT + 0.01, 0.05), vec(0, -15, -26)),
      STEP,
    );
    expect(events).toEqual([{ type: 'bounce', side: 'player' }, { type: 'net' }]);
    expect(next.position.z).toBeGreaterThan(0);
  });
});

describe('an impossible ball', () => {
  it.each([
    ['NaN height', ball(vec(0, NaN, 1), NO_SPIN)],
    ['NaN speed', ball(vec(0, 1, 1), vec(0, NaN, 0))],
    ['infinite speed', ball(vec(0, 1, 1), vec(0, -Infinity, 0))],
    ['infinite spin', ball(vec(0, 1, 1), vec(0, 0, -5), vec(Infinity, 0, 0))],
    ['overflowing speed', ball(vec(0, 1, 1), vec(0, -1e200, 0))],
  ])('%s: is ignored and comes back unchanged, without any event', (_, impossible) => {
    expect(stepBall(impossible, STEP)).toEqual({ ball: impossible, events: [] });
  });

  it.each([1e3, 1e6, 1e9, 1e100])('a speed of %f m/s still gives a finite position', (speed) => {
    const { position } = stepBall(ball(vec(0, 1, 1), vec(0, -speed, -speed)), STEP).ball;
    expect(Object.values(position).every(Number.isFinite)).toBe(true);
  });
});
