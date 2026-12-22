import { describe, expect, it } from 'vitest';
import { stepBall, type Vec3 } from '../core/ball';
import { STEP } from '../core/clock';
import { IDLE, type PlayerInput, type Stroke } from '../core/input';
import { createRandom } from '../core/random';
import { createMatch, step, type MatchState } from '../core/step';
import { strike, withinReach } from '../core/stroke';
import { PLAYER_AREA, seenFrom, START_POSITION } from '../core/table';
import { PLAYER_SPEED } from '../core/tuning';
import { ZONES, type Zone } from '../core/zones';
import { createBot } from './bot';
import { NORMAL, type Level } from './tuning';

const STROKES: Stroke[] = ['drive', 'topspin', 'slice'];
const FLAWLESS: Level = { ...NORMAL, reactionTime: 0, aimingError: 0 };
const start = createMatch(createRandom(1));
const feetOf = ({ sides }: MatchState) => seenFrom('bot', sides.bot.position);

/** The player has just hit the ball towards a zone, with the bot at its start position. */
function hitTo(aim: Zone, stroke: Stroke = 'drive'): MatchState {
  return {
    ...start,
    ball: strike({ x: 0, y: 1, z: 1.6 }, stroke, aim),
    rally: { hitter: 'player', bounced: false, netTouched: false, end: null },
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
  let bounces = 0;
  for (let time = STEP; time < 3; time += STEP) {
    const next = stepBall(ball, STEP);
    ball = next.ball;
    bounces += next.events.length;
    if (bounces > 1) return false;
    const { x, y, z } = seenFrom('bot', ball.position);
    const place = {
      x: clamp(clamp(feet.x, x - 0.49, x + 0.49), minX, maxX),
      y: 0,
      z: clamp(clamp(feet.z, z - 0.24, z + 0.44), minZ, maxZ),
    };
    const walk = Math.hypot(place.x - feet.x, place.z - feet.z) / PLAYER_SPEED;
    if (bounces === 1 && walk <= time && withinReach(place, { x, y, z })) return true;
  }
  return false;
}

/** Rallies against a player who is always under the ball, and plays any stroke to any zone. */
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
  let state = createMatch(random);
  let input: PlayerInput = { ...IDLE, aim: pick(ZONES), stroke: pick(STROKES) };
  let reachable = false;
  for (let i = 0; i < seconds / STEP; i++) {
    const { x, z } = state.ball.position;
    const player = { ...state.sides.player, position: { x, y: 0, z: Math.max(z, 1.7) } };
    const waiting = state.rally.hitter === 'bot' && !state.rally.end;
    const before = { ...state, sides: { ...state.sides, player } };
    const inputs = {
      player: { ...input, stroke: waiting ? input.stroke : null },
      bot: bot(before, STEP, random),
    };
    state = step(before, inputs, STEP, random);
    seen.places.push(feetOf(state));
    if (state.rally.end || state.rally.hitter === before.rally.hitter) continue;
    if (state.rally.hitter === 'player') {
      input = { ...IDLE, aim: pick(ZONES), stroke: pick(STROKES) };
      reachable = isReachable(state);
      if (reachable) seen.reachable++;
    } else if (!before.rally.end) {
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
