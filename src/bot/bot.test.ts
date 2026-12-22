import { describe, expect, it } from 'vitest';
import { stepBall, type Vec3 } from '../core/ball';
import { STEP } from '../core/clock';
import { IDLE, type PlayerInput, type Stroke } from '../core/input';
import { shotBy } from '../core/rally';
import { createRandom } from '../core/random';
import { newSet, winnerOf } from '../core/score';
import { createMatch, step, type MatchState } from '../core/step';
import { strike, withinReach } from '../core/stroke';
import { PLAYER_AREA, seenFrom, START_POSITION } from '../core/table';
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

/** Whether a side that walks at once to the best place can hit the ball that comes to the bot. */
function isReachable(state: MatchState): boolean {
  const feet = feetOf(state);
  const { minX, maxX, minZ, maxZ } = PLAYER_AREA;
  const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
  let ball = state.ball;
  let bounced = false;
  for (let time = STEP; time < 3; time += STEP) {
    const next = stepBall(ball, STEP);
    ball = next.ball;
    for (const event of next.events) {
      const onItsSide = event.type === 'bounce' && event.side === 'bot';
      if (event.type === 'floor' || (bounced && onItsSide)) return false;
      bounced ||= onItsSide;
    }
    const { x, y, z } = seenFrom('bot', ball.position);
    const place = {
      x: clamp(clamp(feet.x, x - 0.49, x + 0.49), minX, maxX),
      y: 0,
      z: clamp(clamp(feet.z, z - 0.24, z + 0.44), minZ, maxZ),
    };
    const walk = Math.hypot(place.x - feet.x, place.z - feet.z) / PLAYER_SPEED;
    if (bounced && walk <= time && withinReach(place, { x, y, z })) return true;
  }
  return false;
}

/** Sets against a player who is always under the ball, and plays any stroke to any zone. */
function rally(level: Level, seconds: number, seed: number) {
  const random = createRandom(seed);
  const choices = createRandom(seed + 1);
  const pick = <T>(list: readonly T[]) => list[Math.floor(choices() * list.length)] as T;
  const bot = createBot(level);
  const seen = {
    reachable: 0,
    returned: 0,
    strokes: new Set<string>(),
    zones: new Set<string>(),
    places: [] as Vec3[],
  };
  let state = createMatch();
  let input: PlayerInput = { ...IDLE, aim: pick(ZONES), stroke: pick(STROKES) };
  let reachable = false;
  for (let i = 0; i < seconds / STEP; i++) {
    const { x, z } = state.ball.position;
    const player = { ...state.sides.player, position: { x, y: 0, z: Math.max(z, 1.7) } };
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
      input = { ...IDLE, aim: pick(ZONES), stroke: pick(STROKES) };
      reachable = isReachable(state);
      if (reachable) seen.reachable++;
    } else if (now.serve === null) {
      if (reachable) seen.returned++;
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
      state = next;
    }
    expect(returned).toBeGreaterThan(0);
    expect(state.score.points.player).toBeGreaterThan(0);
    expect(state.score.points.bot).toBeGreaterThan(0);
  });
});
