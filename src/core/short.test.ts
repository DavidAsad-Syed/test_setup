import { describe, expect, it } from 'vitest';
import { opponent, type Ball, type Vec3 } from './ball';
import type { Stroke } from './input';
import { ballInHand, strikeServe } from './serve';
import { turned } from './step';
import { strike } from './stroke';
import { PLAYER_AREA, START_POSITION } from './table';
import { canReach } from './testing';
import { REACH } from './tuning';
import { ZONES } from './zones';

const STROKES: Stroke[] = ['drive', 'topspin', 'slice'];
const SHORT = ZONES.filter(({ depth }) => depth === 'short');
const BACK = { ...START_POSITION, z: PLAYER_AREA.maxZ };

const between = (min: number, max: number) =>
  [0, 0.25, 0.5, 0.75, 1].map((share) => min + share * (max - min));
/** Everywhere a side can hit a ball from. */
const CONTACTS = between(REACH.lowest, REACH.highest).flatMap((y) =>
  between(PLAYER_AREA.minX - REACH.side, PLAYER_AREA.maxX + REACH.side).flatMap((x) =>
    between(PLAYER_AREA.minZ - REACH.front, PLAYER_AREA.maxZ + REACH.back).map((z) => ({
      x,
      y,
      z,
    })),
  ),
);

/** As the side that sends them sees them. */
const shortBalls = (stroke: Stroke) =>
  SHORT.flatMap((aim) => CONTACTS.map((contact) => strike(contact, stroke, aim)));
const shortServes = STROKES.flatMap((stroke) =>
  SHORT.map((aim) => strikeServe(ballInHand(START_POSITION).position, stroke, aim)),
);

describe.each(['player', 'bot'] as const)('R7, R18: a short ball for the %s', (side) => {
  /** Share of the balls that this side can hit from `feet`, when it walks at `speed`. */
  const share = (sent: Ball[], feet: Vec3, speed: number) =>
    sent.filter((ball) => canReach(side, feet, speed, turned(opponent(side), ball))).length /
    sent.length;

  it.each(STROKES)('can be hit from somewhere in the area after a %s', (stroke) => {
    expect(share(shortBalls(stroke), START_POSITION, Infinity)).toBeGreaterThanOrEqual(0.9);
  });

  it('can be hit from somewhere in the area after a serve', () => {
    expect(share(shortServes, START_POSITION, Infinity)).toBe(1);
  });

  it('costs an effort: whoever stands still at the back misses a slice, and most of them at the start', () => {
    const slices = shortBalls('slice');
    expect(share(slices, START_POSITION, 0)).toBeLessThan(1 / 3);
    expect(share(slices, BACK, 0)).toBeLessThan(0.05);
    expect(share(shortServes, BACK, 0)).toBe(0);
  });
});
