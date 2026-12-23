import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../core/ball';
import { STEP } from '../core/clock';
import { IDLE, type PlayerInput, type Stroke } from '../core/input';
import { shotBy } from '../core/rally';
import { createRandom } from '../core/random';
import { newSet, winnerOf } from '../core/score';
import { createMatch, step, type MatchState } from '../core/step';
import { strike } from '../core/stroke';
import { PLAYER_AREA, seenFrom, START_POSITION } from '../core/table';
import { canReach, mirrored } from '../core/testing';
import { PLAYER_SPEED } from '../core/tuning';
import { ZONES, type Zone } from '../core/zones';
import { createBot } from './bot';
import { NORMAL, type Level } from './tuning';

const STROKES: Stroke[] = ['drive', 'topspin', 'slice'];
const FLAWLESS: Level = { ...NORMAL, reactionTime: 0, aimingError: 0 };
const start = createMatch();
const feetOf = ({ sides }: MatchState) => seenFrom('bot', sides.bot.position);

/** The player has just hit the ball towards a zone, with the bot at its start position. */
function hitTo(aim: Zone, stroke: Stroke = 'drive'): MatchState {
  return {
    ...start,
    ball: strike({ x: 0, y: 1, z: 1.6 }, stroke, aim),
    rally: shotBy('player'),
  };
}

/** Every state from `state`, with a bot that plays alone. */
function watch(state: MatchState, level: Level, seconds: number, seed = 1): MatchState[] {
  const random = createRandom(seed);
  const bot = createBot(level);
  const states = [state];
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    state = step(state, { player: IDLE, bot: bot(state, STEP, random) }, STEP, random);
    states.push(state);
  }
  return states;
}

/** Sets against a player who is always under the ball, and plays any stroke to any zone. */
function rally(level: Level, seconds: number, seed: number, strokes = STROKES, zones = ZONES) {
  const random = createRandom(seed);
  const choices = createRandom(seed + 1);
  const pick = <T>(list: readonly T[]) => list[Math.floor(choices() * list.length)] as T;
  const bot = createBot(level);
  const next = (): PlayerInput => ({ ...IDLE, aim: pick(zones), stroke: pick(strokes) });
  const seen = {
    /** Without the serves. */
    sent: 0,
    sentBack: 0,
    reachable: 0,
    returned: 0,
    strokes: new Set<string>(),
    zones: new Set<string>(),
    places: [] as Vec3[],
  };
  let state = createMatch();
  let input = next();
  let reachable = false;
  let served = false;
  for (let i = 0; i < seconds / STEP; i++) {
    const { x, z } = state.ball.position;
    const player = {
      ...state.sides.player,
      position: { x, y: 0, z: Math.max(z, PLAYER_AREA.minZ) },
    };
    const { hitter, serve, end } = state.rally;
    const serves = hitter === 'player' && serve?.type === 'held';
    const receives = hitter === 'bot' && serve?.type !== 'held' && !end;
    const before = receives ? { ...state, sides: { ...state.sides, player } } : state;
    const inputs = {
      player: { ...input, stroke: serves || receives ? input.stroke : null },
      bot: bot(before, STEP, random),
    };
    state = step(before, inputs, STEP, random);
    seen.places.push(feetOf(state));
    // The next set starts from where the sides stand.
    if (winnerOf(state.score)) {
      state = { ...createMatch(newSet(state.score)), sides: state.sides };
    }
    const { rally: now } = state;
    if (now.end || now.serve?.type === 'held') continue;
    if (now.hitter === hitter && serve?.type !== 'held') continue;
    if (now.hitter === 'player') {
      input = next();
      served = now.serve !== null;
      if (!served) seen.sent++;
      reachable = canReach('bot', feetOf(state), PLAYER_SPEED, state.ball);
      if (reachable) seen.reachable++;
    } else if (now.serve === null) {
      if (reachable) seen.returned++;
      if (!served) seen.sentBack++;
      const { action } = before.sides.bot;
      if (action.type === 'preparing') seen.strokes.add(action.stroke);
      seen.zones.add(JSON.stringify(inputs.bot.aim));
    }
  }
  return { ...seen, share: seen.returned / seen.reachable, state };
}

describe('R18: the bot in a rally', () => {
  const normal = rally(NORMAL, 400, 5);

  it('returns between 70% and 95% of the balls it can reach', () => {
    expect(normal.reachable).toBeGreaterThan(100);
    expect(normal.share).toBeGreaterThanOrEqual(0.7);
    expect(normal.share).toBeLessThanOrEqual(0.95);
  });

  it('returns between 40% and 90% of the short slices', () => {
    const short = ZONES.filter(({ depth }) => depth === 'short');
    const { sent, sentBack } = rally(NORMAL, 400, 5, ['slice'], short);
    expect(sent).toBeGreaterThan(50);
    expect(sentBack / sent).toBeGreaterThanOrEqual(0.4);
    expect(sentBack / sent).toBeLessThanOrEqual(0.9);
  });

  it('varies its strokes and its zones', () => {
    expect(normal.strokes.size).toBe(STROKES.length);
    expect(normal.zones.size).toBe(ZONES.length);
  });

  it('never leaves its area and never moves faster than the player', () => {
    const { minX, maxX, minZ, maxZ } = PLAYER_AREA;
    normal.places.forEach(({ x, z }, i) => {
      const last = normal.places[i - 1] ?? { x, z };
      if (Math.hypot(x - last.x, z - last.z) > PLAYER_SPEED * STEP + 1e-9) throw new Error('jump');
      if (x < minX || x > maxX || z < minZ || z > maxZ) throw new Error('outside');
    });
  });

  it('plays exactly the same rally with the same seed', () => {
    expect(rally(NORMAL, 30, 8)).toEqual(rally(NORMAL, 30, 8));
    expect(rally(NORMAL, 30, 8).state).not.toEqual(rally(NORMAL, 30, 9).state);
  });
});

describe('R9: a player who asks for a stroke early', () => {
  /** Share of the balls of the bot sent back by a player who walks well and strikes `delay` after its hit. */
  function returned(delay: number): number {
    const random = createRandom(5);
    const bot = createBot(NORMAL);
    const legs = createBot({ ...NORMAL, aimingError: 0 });
    let state = start;
    let sinceHit = Infinity;
    const count = { sent: 0, back: 0 };
    for (let i = 0; i < 60 / STEP; i++) {
      const { hitter, serve } = state.rally;
      const { move } = legs(mirrored(state), STEP, random);
      const strikes = sinceHit <= delay && sinceHit + STEP > delay;
      const serves = hitter === 'player' && serve?.type === 'held';
      const player: PlayerInput = { ...IDLE, move, stroke: strikes || serves ? 'drive' : null };
      state = step(state, { player, bot: bot(state, STEP, random) }, STEP, random);
      sinceHit += STEP;
      const { rally: now } = state;
      if (now.serve?.type === 'held' || (now.hitter === hitter && serve?.type !== 'held')) continue;
      if (now.hitter === 'bot') {
        count.sent++;
        sinceHit = 0;
      } else if (!now.serve) count.back++;
      if (winnerOf(state.score)) state = start;
    }
    expect(count.sent).toBeGreaterThan(20);
    return count.back / count.sent;
  }

  it.each([0, 0.1, 0.2, 0.3, 0.4])('%f s after the hit reaches 80% of the balls', (delay) => {
    expect(returned(delay)).toBeGreaterThanOrEqual(0.8);
  });
});

describe('R17: the values of a level', () => {
  const wide = hitTo({ side: 'right', depth: 'long' }, 'topspin');

  it('reaction time: it does nothing before it has passed after the hit', () => {
    const states = watch(wide, NORMAL, 1);
    const moved = states.findIndex((state) => feetOf(state).x !== START_POSITION.x);
    expect((moved - 1) * STEP).toBeGreaterThanOrEqual(NORMAL.reactionTime);
    expect((moved - 1) * STEP).toBeLessThan(NORMAL.reactionTime + 3 * STEP);
  });

  it('speed: a slower level walks less far in the same time', () => {
    const walked = (speed: number) =>
      Math.abs(feetOf(watch(wide, { ...FLAWLESS, speed }, 0.1).at(-1) ?? wide).x);
    expect(walked(0.5)).toBeGreaterThan(0);
    expect(walked(0.5) / walked(1)).toBeCloseTo(0.5, 1);
  });

  it('aiming error: without it, the bot returns more balls', () => {
    const exact = rally({ ...NORMAL, aimingError: 0 }, 200, 5).share;
    expect(exact).toBeGreaterThan(rally(NORMAL, 200, 5).share);
  });

  it.each(STROKES)('strokes: it plays only %s when the others have no weight', (stroke) => {
    const strokes = { drive: 0, topspin: 0, slice: 0, [stroke]: 1 };
    expect([...rally({ ...NORMAL, strokes }, 30, 5).strokes]).toEqual([stroke]);
  });
});

describe('the decisions of the bot', () => {
  it('goes back to the middle after its shot, then stands still', () => {
    const states = watch(hitTo({ side: 'left', depth: 'long' }), FLAWLESS, 1.8);
    const away = Math.max(...states.map((state) => Math.abs(feetOf(state).x)));
    expect(away).toBeGreaterThan(0.1);
    const [last, ...others] = states.slice(-20).map(feetOf);
    expect(last?.x).toBeCloseTo(START_POSITION.x, 1);
    expect(last?.z).toBeCloseTo(START_POSITION.z, 1);
    for (const place of others) expect(place).toEqual(last);
  });

  it('makes one plan per ball: its aim and its direction do not change', () => {
    const random = createRandom(1);
    const bot = createBot({ ...NORMAL, reactionTime: 0 });
    let state = hitTo({ side: 'right', depth: 'long' });
    const aims = new Set<PlayerInput['aim']>();
    const directions = new Set<number>();
    while (state.rally.hitter === 'player' && !state.rally.end) {
      const input = bot(state, STEP, random);
      aims.add(input.aim);
      if (input.move.x !== 0) directions.add(input.move.x);
      state = step(state, { player: IDLE, bot: input }, STEP, random);
    }
    expect(aims.size).toBe(1);
    expect(directions.size).toBe(1);
  });

  it('stands still while it waits for the serve of the player', () => {
    for (const state of watch(start, FLAWLESS, 1)) expect(state.sides.bot).toEqual(start.sides.bot);
  });

  it('follows a serve, which bounces first on the side of the player', () => {
    const served = {
      ...hitTo({ side: 'centre', depth: 'long' }),
      ball: {
        position: { x: 0, y: 1.15, z: 1.5 },
        velocity: { x: 0.8, y: -1.5, z: -5.2 },
        spin: { x: 0, y: 0, z: 0 },
      },
    };
    expect(createBot(FLAWLESS)(served, STEP, createRandom(1)).move.x).toBe(-1);
  });

  it('misses a ball out of reach, without any error, and stays inside its area', () => {
    const wide = hitTo({ side: 'right', depth: 'long' });
    const corner = seenFrom('bot', { x: PLAYER_AREA.maxX, y: 0, z: PLAYER_AREA.maxZ });
    const far = { ...wide.sides, bot: { ...wide.sides.bot, position: corner } };
    const slow = { ...FLAWLESS, speed: 0.1 };
    const states = watch({ ...wide, sides: far }, slow, 1.5);
    expect(states.find(({ rally }) => rally.end)?.rally.end).toMatchObject({
      loser: 'bot',
      reason: 'missed',
    });
    for (const state of states) expect(feetOf(state).x).toBeLessThanOrEqual(PLAYER_AREA.maxX);
  });

  it('runs to a ball that nobody could reach, without a stroke', () => {
    const aim = { side: 'left', depth: 'short' } as const;
    const ball = strike({ x: 0, y: 0.8, z: 0.4 }, 'slice', aim);
    expect(canReach('bot', START_POSITION, Infinity, ball)).toBe(false);
    const states = watch({ ...hitTo(aim), ball }, FLAWLESS, 1);
    const last = states.find(({ rally }) => rally.end) ?? start;
    expect(last.rally.end).toMatchObject({ loser: 'bot', reason: 'double bounce' });
    expect(feetOf(last).z).toBeLessThan(PLAYER_AREA.minZ + 0.05);
    expect(last.sides.bot.action.type).toBe('ready');
  });

  it('walks back to the middle once the rally is over, even if the ball comes to it', () => {
    const coming = hitTo({ side: 'right', depth: 'long' }, 'topspin');
    const beside = seenFrom('bot', { ...START_POSITION, x: -0.8 });
    const over: MatchState = {
      ...coming,
      sides: { ...coming.sides, bot: { ...coming.sides.bot, position: beside } },
      rally: { ...coming.rally, end: { loser: 'player', reason: 'net', age: 0 } },
    };
    expect(canReach('bot', feetOf(over), 0, over.ball)).toBe(true);
    expect(feetOf(watch(over, FLAWLESS, 0.4).at(-1) ?? over).x).toBeCloseTo(0, 1);
  });

  it('lets a ball go when it does not land on its side', () => {
    const out = hitTo({ side: 'centre', depth: 'long' });
    const ball = { ...out.ball, velocity: { x: 0, y: 3, z: -12 } };
    for (const state of watch({ ...out, ball }, FLAWLESS, 0.3)) {
      expect(state.sides.bot).toMatchObject({ action: { type: 'ready' } });
      expect(feetOf(state)).toEqual(START_POSITION);
    }
  });
});

describe('a whole set against a simple player', () => {
  /** Walks under the ball at the speed of the game and always plays the same stroke. */
  function simplePlayer({ sides, ball, rally }: MatchState): PlayerInput {
    const gap = rally.hitter === 'bot' ? ball.position.x - sides.player.position.x : 0;
    const near = rally.serve?.type === 'held' || (rally.bounced && Math.abs(gap) < 0.4);
    const x = Math.abs(gap) < 0.05 ? 0 : gap > 0 ? 1 : -1;
    return {
      ...IDLE,
      move: { x, z: 0 },
      aim: { side: 'left', depth: 'long' },
      stroke: near ? 'drive' : null,
    };
  }

  it.each([1, 2, 3])('ends, with points for both sides and serves returned (seed %i)', (seed) => {
    const random = createRandom(seed);
    const bot = createBot(NORMAL);
    let state = start;
    let returned = 0;
    for (let i = 0; !winnerOf(state.score); i++) {
      if (i * STEP > 600) throw new Error('The set does not end');
      const inputs = { player: simplePlayer(state), bot: bot(state, STEP, random) };
      const next = step(state, inputs, STEP, random);
      if (state.rally.serve && state.rally.hitter === 'player' && !next.rally.serve) returned++;
      // R25: the bot never charges.
      expect(next.rally.shot?.power ?? 1).toBe(1);
      state = next;
    }
    expect(returned).toBeGreaterThan(0);
    expect(state.score.points.player).toBeGreaterThan(0);
    expect(state.score.points.bot).toBeGreaterThan(0);
  });
});
