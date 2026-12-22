import { describe, expect, it } from 'vitest';
import { opponent, type Ball, type Side, type Vec3 } from './ball';
import { STEP } from './clock';
import { IDLE, type PlayerInput, type Stroke } from './input';
import { createRandom } from './random';
import { createMatch, isSwinging, step, type MatchState, type Rally } from './step';
import { PLAYER_AREA, seenFrom, TABLE } from './table';
import { NEXT_BALL_DELAY, PLAYER_SPEED, PREPARATION_TIME, REACH, RECOVERY_TIME } from './tuning';

const LEFT_LONG: PlayerInput = {
  move: { x: -1, z: -1 },
  aim: { side: 'left', depth: 'long' },
  stroke: null,
};
const DRIVE: PlayerInput = { ...IDLE, stroke: 'drive' };
const BOTH_SIDES = ['player', 'bot'] as const;

const sentBy = (hitter: Side, change: Partial<Rally> = {}): Rally => ({
  hitter,
  bounced: false,
  netTouched: false,
  end: null,
  ...change,
});

const random = createRandom(1);
const start = createMatch(random);
const still = { x: 0, y: 0, z: 0 };
/** Falls slowly, in the middle of the reach of a player at the start position. */
const ballInReach: Ball = { position: { x: 0.2, y: 1.2, z: 1.8 }, velocity: still, spin: still };
/** The player can hit the ball. */
const playable: MatchState = {
  ...start,
  ball: ballInReach,
  rally: sentBy('bot', { bounced: true }),
};
/** Nothing to hit for a long time. */
const farBall: MatchState = {
  ...start,
  ball: { ...ballInReach, position: { x: 0, y: 500, z: -50 } },
};

/** The same situation with the two sides exchanged. */
const mirrored = ({ sides, ball, rally }: MatchState): MatchState => ({
  sides: {
    player: { ...sides.bot, position: seenFrom('bot', sides.bot.position) },
    bot: { ...sides.player, position: seenFrom('bot', sides.player.position) },
  },
  ball: {
    position: seenFrom('bot', ball.position),
    velocity: seenFrom('bot', ball.velocity),
    spin: seenFrom('bot', ball.spin),
  },
  rally: {
    ...rally,
    hitter: opponent(rally.hitter),
    end: rally.end && { ...rally.end, loser: opponent(rally.end.loser) },
  },
});

/** One step where `input` is for `side` and the other side asks for nothing. */
const play = (state: MatchState, input: PlayerInput, side: Side = 'player') =>
  step(state, { player: IDLE, bot: IDLE, [side]: input }, STEP, random);

function run(state: MatchState, input: PlayerInput, seconds: number, side?: Side): MatchState {
  for (let i = 0; i < Math.round(seconds / STEP); i++) state = play(state, input, side);
  return state;
}

/** Steps until `done`, for 5 seconds at most. */
function runUntil(state: MatchState, input: PlayerInput, done: (state: MatchState) => boolean) {
  for (let i = 0; i < 5 / STEP; i++) {
    if (done(state)) return state;
    state = play(state, input);
  }
  throw new Error('It did not happen in 5 seconds');
}

describe('moving', () => {
  it('follows the arrows at the speed of the player, not faster in diagonal', () => {
    const { x, z } = start.sides.player.position;
    const side = run(farBall, { ...IDLE, move: { x: 1, z: 0 } }, 0.1).sides.player.position;
    expect(side.x - x).toBeCloseTo(PLAYER_SPEED * 0.1);
    expect(side.z).toBe(z);
    const diagonal = run(farBall, { ...IDLE, move: { x: -1, z: 1 } }, 0.1).sides.player.position;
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
    expect(run(farBall, { ...IDLE, move }, 3).sides.player.position).toMatchObject(corner);
  });
});

describe('R9: preparing a stroke', () => {
  it('stops the player and shows the zone that the arrows aim at', () => {
    const prepared = play(farBall, DRIVE);
    expect(prepared.sides.player.target).toEqual(IDLE.aim);
    const aiming = run(prepared, LEFT_LONG, 0.3).sides.player;
    expect(aiming.position).toEqual(start.sides.player.position);
    expect(aiming.target).toEqual(LEFT_LONG.aim);
  });

  it('is a swing in the air when no ball comes, then a recovery without any stroke', () => {
    const late = run(farBall, DRIVE, PREPARATION_TIME);
    expect(late.sides.player.action.type).toBe('preparing');
    const missed = run(late, IDLE, 2 * STEP);
    expect(missed.sides.player.action.type).toBe('recovering');
    expect(missed.sides.player.target).toBeNull();

    const recovering = run(missed, DRIVE, RECOVERY_TIME - 4 * STEP);
    expect(recovering.sides.player.action.type).toBe('recovering');
    expect(run(recovering, DRIVE, 5 * STEP).sides.player.action.type).toBe('preparing');
  });

  it('keeps the first stroke when another key is pressed', () => {
    const prepared = run(farBall, DRIVE, 0.1);
    expect(play(prepared, { ...IDLE, stroke: 'slice' }).sides.player.action).toMatchObject({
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
    expect(waiting.rally).toEqual(playable.rally);
    expect(isSwinging(waiting, 'player')).toBe(true);
    expect(isSwinging(waiting, 'bot')).toBe(false);

    const hit = runUntil(waiting, LEFT_LONG, ({ rally }) => rally.hitter === 'player');
    expect(hit.ball.position.z).toBeCloseTo(start.sides.player.position.z - REACH.front, 1);
    expect(hit.ball.velocity.z).toBeLessThan(0);
    expect(hit.sides.player.target).toEqual(LEFT_LONG.aim);
    expect(isSwinging(hit, 'player')).toBe(true);
    expect(isSwinging(hit, 'bot')).toBe(false);

    const landed = runUntil(hit, IDLE, ({ rally }) => rally.bounced);
    expect(landed.rally).toEqual(sentBy('player', { bounced: true }));
    expect(isSwinging(landed, 'player')).toBe(false);
    const { ball } = landed;
    expect(ball.position.x).toBeLessThan(-TABLE.width / 6);
    expect(ball.position.z).toBeLessThan((-TABLE.length / 2) * (2 / 3));
  });

  it('never happens without a stroke', () => {
    expect(isSwinging(playable, 'player')).toBe(false);
    expect(play(playable, IDLE).rally).toEqual(playable.rally);
  });

  it('R7: does not touch a ball that has not bounced on the side of the player', () => {
    const volley: MatchState = { ...playable, rally: sentBy('bot') };
    const after = play(volley, DRIVE);
    expect(after.rally).toEqual(volley.rally);
    expect(after.ball.velocity.z).toBe(0);
    expect(play(playable, DRIVE).rally).toEqual(sentBy('player'));
  });
});

describe('the two sides', () => {
  const strokes: Stroke[] = ['drive', 'slice', 'topspin'];

  it('start face to face', () => {
    expect(start.sides).toEqual(mirrored(start).sides);
  });

  it.each(strokes)('R18: the same %s from each side gives mirrored results', (stroke) => {
    // Walk, prepare and hit, then the ball goes on until the rally is over.
    const walking = Array<PlayerInput>(20).fill({ ...LEFT_LONG, move: { x: 1, z: 1 } });
    const hitting = Array<PlayerInput>(1000).fill({ ...LEFT_LONG, stroke });
    let ours: MatchState = {
      ...playable,
      ball: { ...ballInReach, velocity: { x: 0, y: 3, z: 0 } },
    };
    let theirs = mirrored(ours);
    let hit = false;
    for (const input of [...walking, ...hitting]) {
      if (ours.rally.end) break;
      ours = play(ours, input, 'player');
      theirs = play(theirs, input, 'bot');
      expect(theirs).toEqual(mirrored(ours));
      hit ||= ours.rally.hitter === 'player';
    }
    expect(hit).toBe(true);
    expect(ours.rally.end?.loser).toBe('bot');
    expect(theirs.rally.end?.loser).toBe('player');
  });

  it.each(BOTH_SIDES)('an input for the %s never moves the other side', (side) => {
    const other = opponent(side);
    for (const x of [-1, 0, 1] as const) {
      for (const z of [-1, 0, 1] as const) {
        for (const stroke of [null, ...strokes]) {
          const after = run(farBall, { ...LEFT_LONG, move: { x, z }, stroke }, 0.1, side);
          expect(after.sides[other]).toEqual(farBall.sides[other]);
          if (x || z || stroke) expect(after.sides[side]).not.toEqual(farBall.sides[side]);
        }
      }
    }
  });

  it.each(BOTH_SIDES)('a ball for the %s is not hit by a stroke of the other side', (side) => {
    const state = side === 'player' ? playable : mirrored(playable);
    const after = play(state, DRIVE, opponent(side));
    expect(after.rally).toEqual(state.rally);
    expect(after.sides[side]).toEqual(state.sides[side]);
  });

  it('a hit takes away the target of the other side, unless it already aims again', () => {
    const forBot = mirrored(playable);
    const player = { ...forBot.sides.player, target: LEFT_LONG.aim };
    const waiting: MatchState = { ...forBot, sides: { ...forBot.sides, player } };
    expect(play(waiting, DRIVE, 'bot').sides.player.target).toBeNull();

    const inputs = { player: { ...LEFT_LONG, stroke: 'drive' }, bot: DRIVE } as const;
    const { sides, rally } = step(waiting, inputs, STEP, random);
    expect(rally.hitter).toBe('bot');
    expect(sides.player.target).toEqual(LEFT_LONG.aim);
    expect(sides.bot.target).toEqual(DRIVE.aim);
  });
});

describe('the life of a ball', () => {
  /** The sign of z on each side. */
  const END = { player: 1, bot: -1 };
  const moving = (position: Vec3, velocity: Vec3): Ball => ({ position, velocity, spin: still });
  const falling = (y: number, z: number) => moving({ x: 0, y, z }, { x: 0, y: -1, z: 0 });
  /** About to touch the table, or the floor behind it. */
  const ontoTable = (side: Side) => falling(0.7801, END[side]);
  const ontoFloor = (side: Side) => falling(0.0201, 2 * END[side]);
  /** Flies from `side` to the net, just in front of it. */
  const ontoNet = (side: Side, y: number) =>
    moving({ x: 0, y, z: 0.01 * END[side] }, { x: 0, y: 0, z: -6 * END[side] });
  const after = (ball: Ball, rally: Rally) => play({ ...start, ball, rally }, IDLE);

  describe.each(BOTH_SIDES)('sent by the %s', (hitter) => {
    const receiver = opponent(hitter);
    const net = { netTouched: true };
    const bounced = { bounced: true };

    it('can be hit after its bounce on the other side', () => {
      expect(after(ontoTable(receiver), sentBy(hitter)).rally).toEqual(sentBy(hitter, bounced));
    });

    it.each([
      ['a fall on the side it comes from', ontoTable(hitter), {}, hitter, 'out'],
      ['a fall on the floor', ontoFloor(receiver), {}, hitter, 'out'],
      ['a fall on the table before the net', ontoTable(hitter), net, hitter, 'net'],
      ['a fall on the floor before the net', ontoFloor(hitter), net, hitter, 'net'],
      ['a ball too long that clipped the net', ontoFloor(receiver), net, hitter, 'out'],
      ['a second bounce', ontoTable(receiver), bounced, receiver, 'double bounce'],
      ['a fall on the floor after the bounce', ontoFloor(receiver), bounced, receiver, 'missed'],
      ['a bounce, then one back over the net', ontoTable(hitter), bounced, receiver, 'missed'],
    ] as const)('R6: %s ends the rally', (_, ball, before, loser, reason) => {
      const rally = sentBy(hitter, before);
      const end = { loser, reason, timeLeft: NEXT_BALL_DELAY };
      expect(after(ball, rally).rally).toEqual({ ...rally, end });
    });

    it('R8: goes on after touching the net, which the rally remembers', () => {
      const crossed = after(ontoNet(hitter, 0.925), sentBy(hitter));
      expect(Math.abs(crossed.ball.velocity.z)).toBeLessThan(6);
      expect(crossed.rally).toEqual(sentBy(hitter, net));
      const landed = runUntil(crossed, IDLE, ({ rally }) => rally.bounced);
      expect(landed.rally).toEqual(sentBy(hitter, { ...net, ...bounced }));
    });

    it('R6: stopped by the net, loses the rally', () => {
      const stopped = after(ontoNet(hitter, 0.85), sentBy(hitter));
      const over = runUntil(stopped, IDLE, ({ rally }) => rally.end !== null);
      expect(over.rally.end).toMatchObject({ loser: hitter, reason: 'net' });
    });

    it('does not count a net touched after the bounce', () => {
      const rally = sentBy(hitter, bounced);
      expect(after(ontoNet(receiver, 0.85), rally).rally).toEqual(rally);
    });
  });

  it('forgets the net at the next hit', () => {
    const rally = sentBy('bot', { bounced: true, netTouched: true });
    expect(play({ ...playable, rally }, DRIVE).rally).toEqual(sentBy('player'));
  });

  it('keeps its first end, whatever the ball touches afterwards', () => {
    let state = after(ontoTable('player'), sentBy('player'));
    for (const ball of [ontoTable('bot'), ontoNet('player', 0.85), ontoFloor('player')]) {
      state = play({ ...state, ball }, IDLE);
      expect(state.rally.end).toMatchObject({ loser: 'player', reason: 'out' });
    }
  });

  it('counts nothing after the end, even in the same step', () => {
    // It bounces on the side of the player, then touches the net.
    const ball = moving({ x: 0, y: 0.79, z: 0.05 }, { x: 0, y: -15, z: -26 });
    const { rally } = after(ball, sentBy('player'));
    expect(rally).toMatchObject({ netTouched: false, end: { loser: 'player', reason: 'out' } });
  });

  it('ends on the floor, and the launcher sends another ball a little later', () => {
    const over = runUntil(start, IDLE, ({ rally }) => rally.end !== null);
    expect(over.rally.end).toMatchObject({ loser: 'player', reason: 'missed' });
    expect(over.sides.player.target).toBeNull();
    for (const side of BOTH_SIDES) expect(isSwinging(over, side)).toBe(false);
    expect(run(over, IDLE, NEXT_BALL_DELAY - 2 * STEP).rally.end).not.toBeNull();
    const next = run(over, IDLE, NEXT_BALL_DELAY + 2 * STEP);
    expect(next.rally).toEqual(sentBy('bot'));
    expect(next.ball.position.z).toBeLessThan(-TABLE.length / 2);
  });
});
