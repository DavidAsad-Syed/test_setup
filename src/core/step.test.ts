import { describe, expect, it } from 'vitest';
import { opponent, type Ball, type Side, type Vec3 } from './ball';
import { STEP } from './clock';
import { IDLE, type PlayerInput, type Stroke } from './input';
import { createRandom } from './random';
import type { Rally, Shot } from './rally';
import { addPoint, winnerOf, type Score } from './score';
import { createMatch, isSwinging, step, turned, type MatchState } from './step';
import { strike } from './stroke';
import { PLAYER_AREA, seenFrom, TABLE } from './table';
import { NEXT_SERVE_DELAY, PLAYER_SPEED, PREPARATION_TIME, REACH, RECOVERY_TIME } from './tuning';

const LEFT_LONG: PlayerInput = {
  move: { x: -1, z: -1 },
  aim: { side: 'left', depth: 'long' },
  stroke: null,
};
const DRIVE: PlayerInput = { ...IDLE, stroke: 'drive' };
const BOTH_SIDES = ['player', 'bot'] as const;
const NEUTRAL_DRIVE: Shot = { stroke: 'drive', power: 1 };

const sentBy = (hitter: Side, change: Partial<Rally> = {}): Rally => ({
  hitter,
  shot: null,
  serve: null,
  bounced: false,
  netTouched: false,
  end: null,
  ...change,
});

const random = createRandom(1);
const start = createMatch();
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
  rally: sentBy('bot'),
  ball: { ...ballInReach, position: { x: 0, y: 500, z: -50 } },
};

/** The same situation with the two sides exchanged. */
const mirrored = ({ sides, ball, rally, score }: MatchState): MatchState => ({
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
    end: rally.end?.loser ? { ...rally.end, loser: opponent(rally.end.loser) } : rally.end,
  },
  score: {
    points: { player: score.points.bot, bot: score.points.player },
    firstServer: opponent(score.firstServer),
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
        position: { x: 0.2, y: 1.2, z: 0.8 },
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
    expect(landed.rally).toEqual(sentBy('player', { shot: NEUTRAL_DRIVE, bounced: true }));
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
    expect(play(playable, DRIVE).rally).toEqual(sentBy('player', { shot: NEUTRAL_DRIVE }));
  });

  it.each(BOTH_SIDES)('is remembered with its power, until the other side hits (%s)', (side) => {
    const other = opponent(side);
    const state = side === 'player' ? playable : mirrored(playable);
    const hit = play(state, { ...IDLE, stroke: 'topspin' }, side);
    expect(hit.rally).toMatchObject({ hitter: side, shot: { stroke: 'topspin', power: 1 } });

    const landed = runUntil(hit, IDLE, ({ rally }) => rally.bounced);
    expect(landed.rally.shot).toEqual(hit.rally.shot);
    const back = { ...(side === 'player' ? mirrored(playable) : playable), rally: landed.rally };
    const returned = play(back, { ...IDLE, stroke: 'slice' }, other);
    expect(returned.rally).toMatchObject({ hitter: other, shot: { stroke: 'slice', power: 1 } });
  });
});

describe('the two sides', () => {
  const strokes: Stroke[] = ['drive', 'slice', 'topspin'];

  it('start face to face', () => {
    const { player, bot } = start.sides;
    expect(bot.position).toEqual(seenFrom('bot', player.position));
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
      const over = after(ball, rally);
      expect(over.rally).toEqual({ ...rally, end: { loser, reason, age: 0 } });
      expect(over.score).toEqual(addPoint(start.score, opponent(loser)));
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

    it('R6: hit much too hard, goes out and loses the rally', () => {
      const shot: Shot = { stroke: 'drive', power: 2 };
      const contact = { x: 0, y: 1, z: 1.6 };
      const ball = turned(hitter, strike(contact, shot.stroke, LEFT_LONG.aim, shot.power));
      const flying: MatchState = { ...start, ball, rally: sentBy(hitter, { shot }) };
      const over = runUntil(flying, IDLE, ({ rally }) => rally.end !== null);
      expect(over.rally).toMatchObject({ shot, end: { loser: hitter, reason: 'out' } });
      expect(over.score).toEqual(addPoint(start.score, receiver));
    });

    it('does not count a net touched after the bounce', () => {
      const rally = sentBy(hitter, bounced);
      expect(after(ontoNet(receiver, 0.85), rally).rally).toEqual(rally);
    });
  });

  it('forgets the net at the next hit', () => {
    const rally = sentBy('bot', { bounced: true, netTouched: true });
    expect(play({ ...playable, rally }, DRIVE).rally).toEqual(
      sentBy('player', { shot: NEUTRAL_DRIVE }),
    );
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

  it.each(BOTH_SIDES)('R6: a stroke of the %s never hits a ball after the end', (side) => {
    const rally = sentBy('bot', {
      bounced: true,
      end: { loser: 'player', reason: 'double bounce', age: 0 },
    });
    const ours: MatchState = { ...playable, rally };
    const over = side === 'player' ? ours : mirrored(ours);
    const next = play(over, DRIVE, side);
    expect(next.sides[side].action.type).toBe('preparing');
    expect(next.rally).toEqual({ ...over.rally, end: { ...over.rally.end, age: STEP } });
  });

  it('takes away the target of both sides at its end', () => {
    const { player, bot } = start.sides;
    const target = LEFT_LONG.aim;
    const aimed = { player: { ...player, target }, bot: { ...bot, target } };
    const rally = sentBy('player');
    const over = play({ ...start, sides: aimed, ball: ontoFloor('bot'), rally }, IDLE);
    expect(over.rally.end).not.toBeNull();
    for (const side of BOTH_SIDES) {
      expect(over.sides[side].target).toBeNull();
      expect(isSwinging(over, side)).toBe(false);
    }
  });

  describe('R4: a serve', () => {
    const crossing = { serve: { type: 'crossing' } } as const;
    const struck = { serve: { type: 'struck' } } as const;
    const net = { netTouched: true };

    describe.each(BOTH_SIDES)('of the %s', (server) => {
      const receiver = opponent(server);

      it('bounces on the side of the server, then on the other one', () => {
        const first = after(ontoTable(server), sentBy(server, struck));
        expect(first.rally).toEqual(sentBy(server, crossing));
        const second = play({ ...first, ball: ontoTable(receiver) }, IDLE);
        expect(second.rally).toEqual(sentBy(server, { ...crossing, bounced: true }));
      });

      it.each([
        ['bounces first on the other side', ontoTable(receiver), struck, 'out'],
        ['falls on the floor first', ontoFloor(server), struck, 'out'],
        ['bounces twice on the side of the server', ontoTable(server), crossing, 'out'],
        ['goes over the other side', ontoFloor(receiver), crossing, 'out'],
        ['is stopped by the net', ontoTable(server), { ...crossing, ...net }, 'net'],
        ['clips the net and is too long', ontoFloor(receiver), { ...crossing, ...net }, 'out'],
      ] as const)('loses the point when it %s', (_, ball, before, reason) => {
        const { rally, score } = after(ball, sentBy(server, before));
        expect(rally.end).toEqual({ loser: server, reason, age: 0 });
        expect(score).toEqual(addPoint(start.score, receiver));
      });

      it('R5: is replayed without any point when it touches the net and is valid', () => {
        const score: Score = { points: { player: 3, bot: 4 }, firstServer: opponent(server) };
        const clipped = play(
          { ...start, score, ball: ontoNet(server, 0.925), rally: sentBy(server, crossing) },
          IDLE,
        );
        expect(clipped.rally.netTouched).toBe(true);
        const over = runUntil(clipped, IDLE, ({ rally }) => rally.end !== null);
        expect(over.rally.end).toEqual({ loser: null, reason: 'let', age: 0 });
        const next = runUntil(over, IDLE, ({ rally }) => rally.serve?.type === 'held');
        expect(next.score).toEqual(score);
        expect(next.rally.hitter).toBe(server);
      });
    });
  });
});

describe('from one rally to the next', () => {
  const lost: MatchState = {
    ...start,
    rally: sentBy('player', { end: { loser: 'player', reason: 'out', age: 0 } }),
  };

  it('leaves a pause, then gives the ball to the server of the score', () => {
    const waiting = run(lost, IDLE, NEXT_SERVE_DELAY - 2 * STEP);
    expect(waiting.rally.end?.age).toBeCloseTo(NEXT_SERVE_DELAY - 2 * STEP);
    expect(run(waiting, IDLE, 4 * STEP).rally).toMatchObject({
      hitter: 'player',
      serve: { type: 'held' },
      end: null,
    });
    const afterTwo: Score = { points: { player: 1, bot: 1 }, firstServer: 'player' };
    const next = run({ ...waiting, score: afterTwo }, IDLE, 4 * STEP);
    expect(next.rally.hitter).toBe('bot');
  });

  it.each(BOTH_SIDES)('R15: the %s does not serve with a stroke prepared before', (server) => {
    const pause = run(server === 'player' ? lost : mirrored(lost), IDLE, NEXT_SERVE_DELAY - 0.5);
    const prepared = run(pause, DRIVE, 0.5 - 2 * STEP, server);
    expect(prepared.rally.end).not.toBeNull();
    expect(prepared.sides[server].action.type).toBe('preparing');
    const next = run(prepared, IDLE, 0.5);
    expect(next.rally).toMatchObject({ hitter: server, serve: { type: 'held' } });
  });

  it.each(BOTH_SIDES)('the %s, who receives, no longer aims when the next rally starts', (side) => {
    const ended = side === 'bot' ? lost : mirrored(lost);
    const pause = run(ended, IDLE, NEXT_SERVE_DELAY - 0.5);
    const prepared = run(pause, DRIVE, 0.5 - 2 * STEP, side);
    expect(prepared.sides[side].target).toEqual(DRIVE.aim);
    const next = runUntil(prepared, IDLE, ({ rally }) => rally.serve?.type === 'held');
    expect(next.sides[side]).toMatchObject({ action: { type: 'ready' }, target: null });
  });

  it.each(BOTH_SIDES)('the %s moves and prepares while the other side holds the serve', (side) => {
    const held = side === 'bot' ? start : mirrored(start);
    const walked = run(held, LEFT_LONG, 0.1, side);
    expect(walked.rally).toMatchObject({ hitter: opponent(side), serve: { type: 'held' } });
    const from = seenFrom(side, held.sides[side].position);
    const to = seenFrom(side, walked.sides[side].position);
    expect(Math.hypot(to.x - from.x, to.z - from.z)).toBeCloseTo(PLAYER_SPEED * 0.1);
    expect(to.x).toBeLessThan(from.x);
    expect(play(walked, DRIVE, side).sides[side].action.type).toBe('preparing');
  });

  it('R1: starts no rally once the set is won, and the score stays', () => {
    const matchPoint: Score = { points: { player: 4, bot: 10 }, firstServer: 'player' };
    const last = { ...start, score: matchPoint, rally: sentBy('player') };
    const over = runUntil(last, IDLE, ({ rally }) => rally.end !== null);
    expect(over.score.points).toEqual({ player: 4, bot: 11 });
    const later = run(over, DRIVE, 5);
    expect(later.score).toEqual(over.score);
    expect(later.rally.end).toMatchObject({ loser: 'player', age: expect.closeTo(5) as number });
  });

  it.each([1, 2, 3])('R6: a set of random inputs ends, one point per rally (seed %i)', (seed) => {
    const draw = createRandom(seed);
    const pick = <T>(...choices: T[]) => choices[Math.floor(draw() * choices.length)] as T;
    const anyInput = (): PlayerInput => ({
      move: { x: pick(-1, 0, 1), z: pick(-1, 0, 1) },
      aim: { side: pick('left', 'centre', 'right'), depth: pick('short', 'middle', 'long') },
      stroke: pick('drive', 'slice', 'topspin', null),
    });
    const total = ({ score: { points } }: MatchState) => points.player + points.bot;
    let state = start;
    let inputs = { player: anyInput(), bot: anyInput() };
    let returned = 0;
    for (let i = 0; !winnerOf(state.score); i++) {
      expect(i * STEP).toBeLessThan(600);
      if (i % 60 === 0) inputs = { player: anyInput(), bot: anyInput() };
      const next = step(state, inputs, STEP, draw);
      const ended = !state.rally.end && next.rally.end;
      if (total(next) !== total(state) + (ended && next.rally.end?.loser ? 1 : 0)) {
        throw new Error('A point without the end of a rally, or the contrary');
      }
      if (next.rally.serve === null && state.rally.serve) returned++;
      state = next;
    }
    expect(returned).toBeGreaterThan(0);
  });
});
