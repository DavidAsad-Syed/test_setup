import { describe, expect, it } from 'vitest';
import { opponent, type Ball, type Side, type Vec3 } from './ball';
import { powerOf } from './charge';
import { STEP } from './clock';
import { IDLE, type PlayerInput, type Stroke } from './input';
import { createRandom } from './random';
import type { Rally, Shot } from './rally';
import { addPoint, winnerOf, type Score } from './score';
import { createMatch, isSwinging, step, turned, type MatchState } from './step';
import { strike } from './stroke';
import { PLAYER_AREA, seenFrom, TABLE } from './table';
import { mirrored } from './testing';
import { CHARGE, NEXT_SERVE_DELAY, PLAYER_SPEED, REACH, RECOVERY_TIME } from './tuning';
import { CENTRE } from './zones';

const LEFT_LONG: PlayerInput = {
  ...IDLE,
  move: { x: -1, z: -1 },
  aim: { side: 'left', depth: 'long' },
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
  it.each(BOTH_SIDES)('lets the %s walk as fast as without a stroke', (side) => {
    const ball = side === 'player' ? farBall : mirrored(farBall);
    const prepared = run(play(ball, DRIVE, side), LEFT_LONG, 0.3, side).sides[side];
    expect(prepared.action.type).toBe('preparing');
    const walking = run(play(ball, IDLE, side), LEFT_LONG, 0.3, side).sides[side];
    expect(prepared.position).toEqual(walking.position);
    expect(prepared.position).not.toEqual(ball.sides[side].position);
  });

  it('stays ready as long as the ball can still come', () => {
    const waiting = run(play(farBall, DRIVE), IDLE, 4);
    expect(waiting.rally.end).toBeNull();
    expect(waiting.sides.player.action).toEqual({ type: 'preparing', stroke: 'drive' });
  });

  /** The player is ready for a ball that they cannot reach any more, and that is now lost. */
  const missed = (() => {
    const position = { x: -1, y: 0.1, z: 2.5 };
    const passed = { ...playable, ball: { ...ballInReach, position } };
    const prepared = play(passed, { ...LEFT_LONG, stroke: 'drive' });
    expect(prepared.sides.player.action.type).toBe('preparing');
    return runUntil(prepared, IDLE, ({ rally }) => rally.end !== null);
  })();

  it('is a swing in the air once the ball is lost, which uses the aim', () => {
    expect(missed.sides.player).toMatchObject({ action: { type: 'recovering' }, aim: null });
    expect(run(missed, IDLE, RECOVERY_TIME + STEP).sides.player.action.type).toBe('ready');
  });

  it('plays the first stroke asked for during the recovery as soon as it ends', () => {
    const asked = play(play(missed, DRIVE), { ...IDLE, stroke: 'slice' });
    const recovering = run(asked, IDLE, RECOVERY_TIME - 5 * STEP);
    expect(recovering.sides.player.action.type).toBe('recovering');
    const { action } = run(recovering, IDLE, 5 * STEP).sides.player;
    expect(action).toEqual({ type: 'preparing', stroke: 'drive' });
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
  const coming: MatchState = {
    ...playable,
    ball: {
      ...ballInReach,
      position: { x: 0.2, y: 1.2, z: 0.8 },
      velocity: { x: 0, y: 1, z: 2 },
    },
  };
  const AIM_LEFT: PlayerInput = { ...LEFT_LONG, move: IDLE.move };
  const isHit = ({ rally }: MatchState) => rally.hitter === 'player';

  it('R10: waits for the ball to come within reach, then sends it to the aimed zone', () => {
    const waiting = run(coming, DRIVE, 0.1);
    expect(waiting.rally).toEqual(playable.rally);
    expect(isSwinging(waiting, 'player')).toBe(true);
    expect(isSwinging(waiting, 'bot')).toBe(false);

    const hit = runUntil(waiting, AIM_LEFT, isHit);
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

  it('R10: the aim stays until the stroke is played, then the next one goes to the centre', () => {
    const aimed = run(play(coming, AIM_LEFT), IDLE, 0.05);
    expect(aimed.sides.player).toMatchObject({ aim: LEFT_LONG.aim, target: null });
    const hit = runUntil(play(aimed, DRIVE), IDLE, isHit);
    expect(hit.sides.player).toMatchObject({ aim: null, target: LEFT_LONG.aim });
    expect(play(hit, DRIVE).sides.player.aim).toEqual(CENTRE);
  });

  it('R11: the ball lands at the same place whenever the stroke was asked for', () => {
    const hitAfter = (delay: number) =>
      runUntil(play(run(coming, IDLE, delay), DRIVE), IDLE, isHit).ball;
    expect(hitAfter(0.1)).toEqual(hitAfter(0));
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

describe('R25: the charge', () => {
  const FILL: PlayerInput = { ...IDLE, charge: 'fill' };
  const EMPTY: PlayerInput = { ...IDLE, charge: 'empty' };
  const levelOf = (state: MatchState, side: Side = 'player') => state.sides[side].charge.level;
  const HALF = CHARGE.time / 2;
  const half = run(farBall, FILL, HALF);
  const pause = sentBy('player', { end: { loser: 'player', reason: 'out', age: 0 } });

  it('fills with the time while the side walks and aims, up to 1', () => {
    expect(levelOf(half)).toBeCloseTo(0.5);
    const walking = run(farBall, { ...LEFT_LONG, charge: 'fill' }, HALF).sides.player;
    expect(walking).toEqual({
      ...run(farBall, LEFT_LONG, HALF).sides.player,
      charge: half.sides.player.charge,
    });
    expect(levelOf(run(half, FILL, CHARGE.time))).toBe(1);
  });

  it('is kept for a while after the release, can grow again meanwhile, then is lost', () => {
    const kept = run(half, IDLE, CHARGE.kept - 2 * STEP);
    expect(levelOf(kept)).toBe(levelOf(half));
    const again = play(kept, FILL);
    expect(levelOf(again)).toBeGreaterThan(levelOf(half));
    expect(levelOf(run(again, IDLE, CHARGE.kept - 2 * STEP))).toBe(levelOf(again));
    expect(levelOf(run(kept, IDLE, 4 * STEP))).toBe(0);
  });

  it.each(BOTH_SIDES)('is the power of the ball that the %s strikes, and of the shot', (side) => {
    const ready = side === 'player' ? playable : mirrored(playable);
    const { sides } = ready;
    const charged = { ...sides[side], charge: { level: 0.4, idle: 0 } };
    const hit = play({ ...ready, sides: { ...sides, [side]: charged } }, DRIVE, side);
    const power = powerOf(charged.charge);
    expect(power).toBeGreaterThan(1);
    expect(hit.rally.shot).toEqual({ stroke: 'drive', power });
    const contact = seenFrom(side, hit.ball.position);
    expect(hit.ball).toEqual(turned(side, strike(contact, 'drive', CENTRE, power)));
    expect(levelOf(hit, side)).toBe(0);
    expect(levelOf(play(hit, FILL, side), side)).toBeCloseTo(STEP / CHARGE.time);
  });

  it('is fixed by the stroke key, whatever happens before the ball comes', () => {
    let waiting = play(half, DRIVE);
    for (const input of [FILL, EMPTY, IDLE]) waiting = run(waiting, input, CHARGE.kept + 0.1);
    expect(levelOf(waiting)).toBe(levelOf(half));
  });

  it('is fixed as well by a stroke key pressed during the recovery', () => {
    const action = { type: 'recovering', timeLeft: RECOVERY_TIME, next: null } as const;
    const player = { ...half.sides.player, action };
    const recovering = run({ ...half, sides: { ...half.sides, player } }, FILL, 0.1);
    expect(levelOf(recovering)).toBeGreaterThan(levelOf(half));
    const prepared = run(play(recovering, DRIVE), FILL, RECOVERY_TIME);
    expect(prepared.sides.player.action.type).toBe('preparing');
    expect(levelOf(prepared)).toBe(levelOf(recovering));
  });

  it.each([
    ['without a stroke', half],
    ['with a swing in the air', play(half, DRIVE)],
  ])('is lost at the end of the rally, %s', (_, charged) => {
    const ball = { ...ballInReach, position: { x: 0, y: 0.0201, z: -3 } };
    const over = play({ ...charged, ball: { ...ball, velocity: { x: 0, y: -1, z: 0 } } }, IDLE);
    expect(over.rally.end).not.toBeNull();
    expect(levelOf(over)).toBe(0);
  });

  it('is lost with the focus of the window', () => {
    expect(levelOf(play(half, EMPTY))).toBe(0);
  });

  it.each(BOTH_SIDES)('is ignored by the serve of the %s, and starts after it', (server) => {
    const ended: MatchState = { ...start, rally: pause };
    const inThePause = server === 'player' ? ended : mirrored(ended);
    const charged = run(inThePause, FILL, NEXT_SERVE_DELAY - 2 * STEP, server);
    expect(levelOf(charged, server)).toBeGreaterThan(0.5);
    const held = run(charged, FILL, 0.1, server);
    expect(held.rally.serve?.type).toBe('held');
    expect(levelOf(held, server)).toBe(0);
    let served = play(held, { ...DRIVE, charge: 'fill' }, server);
    for (let i = 0; i < 2 / STEP && served.rally.serve?.type === 'held'; i++)
      served = play(served, FILL, server);
    expect(served.rally).toMatchObject({ hitter: server, shot: { power: 1 } });
    expect(levelOf(served, server)).toBe(0);
    expect(levelOf(play(served, FILL, server), server)).toBeGreaterThan(0);
  });

  it('stays with a stroke prepared in the pause to return the serve', () => {
    const waiting = run({ ...mirrored({ ...start, rally: pause }) }, FILL, 0.5);
    const ready = run(play(waiting, DRIVE), IDLE, NEXT_SERVE_DELAY);
    expect(ready.rally).toMatchObject({ hitter: 'bot', serve: { type: 'held' } });
    expect(levelOf(ready)).toBe(levelOf(waiting));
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

  it('a hit takes away the target of the other side, but not its next aim', () => {
    const forBot = mirrored(playable);
    const player = { ...forBot.sides.player, target: LEFT_LONG.aim };
    const waiting: MatchState = { ...forBot, sides: { ...forBot.sides, player } };
    expect(play(waiting, DRIVE, 'bot').sides.player.target).toBeNull();

    const { sides, rally } = step(waiting, { player: LEFT_LONG, bot: DRIVE }, STEP, random);
    expect(rally.hitter).toBe('bot');
    expect(sides.player).toMatchObject({ aim: LEFT_LONG.aim, target: null });
    expect(sides.bot).toMatchObject({ aim: null, target: CENTRE });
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
      const ball = turned(hitter, strike(contact, shot.stroke, CENTRE, shot.power));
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
    // One of them has a stroke ready: its swing in the air is another path of the code.
    const action = { type: 'preparing', stroke: 'drive' } as const;
    const aimed = { player: { ...player, target }, bot: { ...bot, target, action } };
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

  it.each(BOTH_SIDES)('R9: the %s, who receives, keeps a stroke prepared in the pause', (side) => {
    const ended = side === 'bot' ? lost : mirrored(lost);
    const prepared = play(ended, { ...LEFT_LONG, stroke: 'slice' }, side);
    const next = runUntil(prepared, IDLE, ({ rally }) => rally.serve?.type === 'held');
    expect(next.rally.hitter).toBe(opponent(side));
    expect(next.sides[side]).toMatchObject({
      action: { type: 'preparing', stroke: 'slice' },
      aim: LEFT_LONG.aim,
      target: null,
    });
  });

  it('R9: a stroke asked for after a swing in the air returns the next serve of the bot', () => {
    // The player is ready, but the ball falls behind them. The bot serves next.
    const passed: MatchState = {
      ...playable,
      ball: { ...ballInReach, position: { x: -1, y: 0.1, z: 2.5 } },
      score: { points: { player: 0, bot: 0 }, firstServer: 'bot' },
    };
    const missed = runUntil(play(passed, DRIVE), IDLE, ({ rally }) => rally.end !== null);
    expect(missed.sides.player.action.type).toBe('recovering');

    let state = play(missed, { ...IDLE, stroke: 'slice' });
    const { points } = state.score;
    for (let i = 0; i < 6 / STEP && state.rally.hitter === 'bot'; i++) {
      const gap = state.ball.position.x - state.sides.player.position.x;
      const follows = state.rally.serve?.type === 'crossing' && Math.abs(gap) > 0.05;
      state = play(state, { ...IDLE, move: { x: !follows ? 0 : gap > 0 ? 1 : -1, z: 0 } });
    }
    expect(state.rally).toMatchObject({ hitter: 'player', shot: { stroke: 'slice' }, serve: null });
    expect(state.score.points).toEqual(points);
  });

  it('R10: an aim chosen during the pause is the one of the next serve', () => {
    const next = run(play(lost, LEFT_LONG), IDLE, NEXT_SERVE_DELAY + 0.5);
    expect(next.rally.serve?.type).toBe('held');
    expect(play(next, DRIVE).sides.player.target).toEqual(LEFT_LONG.aim);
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
      charge: pick('fill', 'empty', null),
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
