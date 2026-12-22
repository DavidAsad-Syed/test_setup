import { describe, expect, it } from 'vitest';
import type { Ball } from './ball';
import { STEP } from './clock';
import type { PlayerInput } from './input';
import { createRandom } from './random';
import { createMatch, isSwinging, step, type MatchState } from './step';
import { PLAYER_AREA, TABLE } from './table';
import { NEXT_BALL_DELAY, PLAYER_SPEED, PREPARATION_TIME, REACH, RECOVERY_TIME } from './tuning';

const IDLE: PlayerInput = {
  move: { x: 0, z: 0 },
  aim: { side: 'centre', depth: 'middle' },
  stroke: null,
};
const LEFT_LONG: PlayerInput = {
  move: { x: -1, z: -1 },
  aim: { side: 'left', depth: 'long' },
  stroke: null,
};
const DRIVE: PlayerInput = { ...IDLE, stroke: 'drive' };

const random = createRandom(1);
const start = createMatch(random);
const still = { x: 0, y: 0, z: 0 };
/** Falls slowly, in the middle of the reach of a player at the start position. */
const ballInReach: Ball = { position: { x: 0.2, y: 1.2, z: 1.8 }, velocity: still, spin: still };
const playable: MatchState = { ...start, ball: ballInReach, phase: { type: 'playable' } };
/** Nothing to hit for a long time. */
const farBall: MatchState = {
  ...start,
  ball: { ...ballInReach, position: { x: 0, y: 500, z: -50 } },
};

function run(state: MatchState, input: PlayerInput, seconds: number): MatchState {
  for (let i = 0; i < Math.round(seconds / STEP); i++) state = step(state, input, STEP, random);
  return state;
}

/** Steps until `done`, for 5 seconds at most. */
function runUntil(state: MatchState, input: PlayerInput, done: (state: MatchState) => boolean) {
  for (let i = 0; i < 5 / STEP; i++) {
    if (done(state)) return state;
    state = step(state, input, STEP, random);
  }
  throw new Error('It did not happen in 5 seconds');
}

describe('moving', () => {
  it('follows the arrows at the speed of the player, not faster in diagonal', () => {
    const { x, z } = start.player.position;
    const side = run(farBall, { ...IDLE, move: { x: 1, z: 0 } }, 0.1).player.position;
    expect(side.x - x).toBeCloseTo(PLAYER_SPEED * 0.1);
    expect(side.z).toBe(z);
    const diagonal = run(farBall, { ...IDLE, move: { x: -1, z: 1 } }, 0.1).player.position;
    expect(Math.hypot(diagonal.x - x, diagonal.z - z)).toBeCloseTo(PLAYER_SPEED * 0.1);
  });

  it.each([
    [
      { x: -1, z: -1 },
      { x: PLAYER_AREA.minX, z: PLAYER_AREA.minZ },
    ],
    [
      { x: 1, z: 1 },
      { x: PLAYER_AREA.maxX, z: PLAYER_AREA.maxZ },
    ],
  ] as const)('stops at the limits of the area (%o)', (move, corner) => {
    expect(run(farBall, { ...IDLE, move }, 3).player.position).toMatchObject(corner);
  });
});

describe('R9: preparing a stroke', () => {
  it('stops the player and shows the zone that the arrows aim at', () => {
    const prepared = step(farBall, DRIVE, STEP, random);
    expect(prepared.target).toEqual(IDLE.aim);
    const aiming = run(prepared, LEFT_LONG, 0.3);
    expect(aiming.player.position).toEqual(start.player.position);
    expect(aiming.target).toEqual(LEFT_LONG.aim);
  });

  it('is a swing in the air when no ball comes, then a recovery without any stroke', () => {
    const late = run(farBall, DRIVE, PREPARATION_TIME);
    expect(late.player.action.type).toBe('preparing');
    const missed = run(late, IDLE, 2 * STEP);
    expect(missed.player.action.type).toBe('recovering');
    expect(missed.target).toBeNull();

    const recovering = run(missed, DRIVE, RECOVERY_TIME - 4 * STEP);
    expect(recovering.player.action.type).toBe('recovering');
    expect(run(recovering, DRIVE, 5 * STEP).player.action.type).toBe('preparing');
  });

  it('keeps the first stroke when another key is pressed', () => {
    const prepared = run(farBall, DRIVE, 0.1);
    expect(step(prepared, { ...IDLE, stroke: 'slice' }, STEP, random).player.action).toMatchObject({
      type: 'preparing',
      stroke: 'drive',
    });
  });
});

describe('hitting', () => {
  it('R10: waits for the ball to come within reach, then uses the aim held at contact', () => {
    const coming: MatchState = {
      ...playable,
      ball: {
        ...ballInReach,
        position: { x: 0.2, y: 1.2, z: 1.2 },
        velocity: { x: 0, y: 1, z: 2 },
      },
    };
    const waiting = run(coming, DRIVE, 0.1);
    expect(waiting.phase.type).toBe('playable');
    expect(isSwinging(waiting)).toBe(true);

    const hit = runUntil(waiting, LEFT_LONG, ({ phase }) => phase.type === 'returned');
    expect(hit.ball.position.z).toBeCloseTo(start.player.position.z - REACH.front, 1);
    expect(hit.ball.velocity.z).toBeLessThan(0);
    expect(hit.target).toEqual(LEFT_LONG.aim);
    expect(isSwinging(hit)).toBe(true);

    const { ball } = runUntil(hit, IDLE, ({ phase }) => phase.type === 'landed');
    expect(ball.position.x).toBeLessThan(-TABLE.width / 6);
    expect(ball.position.z).toBeLessThan((-TABLE.length / 2) * (2 / 3));
  });

  it('never happens without a stroke', () => {
    expect(isSwinging(playable)).toBe(false);
    expect(step(playable, IDLE, STEP, random).phase.type).toBe('playable');
  });

  it('R7: does not touch a ball that has not bounced on the side of the player', () => {
    const volley: MatchState = { ...playable, phase: { type: 'incoming' } };
    const after = step(volley, DRIVE, STEP, random);
    expect(after.phase.type).toBe('incoming');
    expect(after.ball.velocity.z).toBe(0);
    expect(step(playable, DRIVE, STEP, random).phase.type).toBe('returned');
  });
});

describe('the life of a ball', () => {
  const dropped = (z: number, type: 'incoming' | 'playable' | 'returned' | 'landed') =>
    step(
      {
        ...start,
        ball: { position: { x: 0, y: 0.7801, z }, velocity: { x: 0, y: -1, z: 0 }, spin: still },
        phase: { type },
      },
      IDLE,
      STEP,
      random,
    ).phase.type;

  it.each([
    ['the first bounce on the side of the player', 1, 'incoming', 'playable'],
    ['a second bounce there', 1, 'playable', 'over'],
    ['a shot that falls on the side of the player', 1, 'returned', 'over'],
    ['a shot that bounces on the far side', -1, 'returned', 'landed'],
    ['its second bounce there', -1, 'landed', 'over'],
  ] as const)('%s (z %i) turns %s into %s', (_, z, before, after) => {
    expect(dropped(z, before)).toBe(after);
  });

  it('R8: goes on after touching the net', () => {
    const ball: Ball = {
      position: { x: 0, y: 0.925, z: 0.01 },
      velocity: { x: 0, y: 0, z: -6 },
      spin: still,
    };
    const after = step({ ...start, ball, phase: { type: 'returned' } }, IDLE, STEP, random);
    expect(after.ball.velocity.z).toBeGreaterThan(-6);
    expect(after.phase.type).toBe('returned');
  });

  it('ends on the floor, and the launcher sends another ball a little later', () => {
    const over = runUntil(start, IDLE, ({ phase }) => phase.type === 'over');
    expect(over.target).toBeNull();
    expect(run(over, IDLE, NEXT_BALL_DELAY - 2 * STEP).phase.type).toBe('over');
    const next = run(over, IDLE, NEXT_BALL_DELAY + 2 * STEP);
    expect(next.phase.type).toBe('incoming');
    expect(next.ball.position.z).toBeLessThan(-TABLE.length / 2);
  });
});
