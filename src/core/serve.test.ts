import { describe, expect, it } from 'vitest';
import type { Side } from './ball';
import { STEP } from './clock';
import { IDLE, type PlayerInput, type Stroke } from './input';
import { createRandom } from './random';
import { newSet } from './score';
import { ballInHand } from './serve';
import { createMatch, isSwinging, step, turned, type MatchState } from './step';
import { withinReach } from './stroke';
import { PLAYER_AREA, seenFrom, START_POSITION } from './table';
import { BOT_SERVE, PLAYER_SPEED, SERVE_SPEEDS, STROKES as STYLES } from './tuning';
import { ZONE_SIZE, zoneCentre, ZONES, type Zone } from './zones';

const STROKES: Stroke[] = ['drive', 'slice', 'topspin'];
const playerServes = createMatch();
const botServes = createMatch(newSet(newSet()));

function play(state: MatchState, input: PlayerInput, seconds = STEP, random = createRandom(1)) {
  // The bot also asks for a stroke, which must change nothing to its serve.
  const inputs = { player: input, bot: { ...IDLE, stroke: 'drive' } } as const;
  for (let i = 0; i < Math.round(seconds / STEP); i++) state = step(state, inputs, STEP, random);
  return state;
}

/** Follows a serve that nobody returns to its bounce on the other side. */
function untilBounced(state: MatchState): MatchState {
  for (let i = 0; i < 3 / STEP; i++) {
    if (state.rally.bounced) return state;
    expect(state.rally.end).toBeNull();
    state = step(state, { player: IDLE, bot: IDLE }, STEP, createRandom(1));
  }
  throw new Error('The serve did not land');
}

function expectOnZone(state: MatchState, server: Side, zone: Zone) {
  const { x, z } = seenFrom(server, state.ball.position);
  const centre = zoneCentre(zone);
  expect(Math.abs(x - centre.x)).toBeLessThan(ZONE_SIZE.width / 4);
  expect(Math.abs(z - centre.z)).toBeLessThan(ZONE_SIZE.length / 4);
}

describe('R15: the serve of the player', () => {
  it('waits in the hand, while the arrows aim without moving the player', () => {
    const aim = { side: 'left', depth: 'long' } as const;
    const waiting = play(playerServes, { ...IDLE, move: { x: -1, z: -1 }, aim }, 10);
    expect(waiting.ball).toEqual(playerServes.ball);
    expect(waiting.sides.player).toMatchObject({ position: START_POSITION, target: aim });
    expect(waiting.rally).toMatchObject({ hitter: 'player', serve: { type: 'held' }, end: null });
    expect(isSwinging(waiting, 'player')).toBe(false);
  });

  const serves = STROKES.flatMap((stroke) => ZONES.map((aim) => ({ stroke, aim })));
  it.each(serves)('R4: is valid with a $stroke to $aim.side $aim.depth', ({ stroke, aim }) => {
    const sent = play(playerServes, { ...IDLE, aim, stroke });
    expect(sent.rally).toMatchObject({ hitter: 'player', serve: { type: 'struck' } });
    expect(sent.sides.player).toMatchObject({ target: aim, action: { type: 'ready' } });
    expect(sent.rally.shot).toEqual({ stroke, power: 1 });
    // Topspin turns towards the net, slice away from it.
    const { velocity, spin } = sent.ball;
    expect(Math.sign(spin.x)).toBe(stroke === 'slice' ? 1 : -1);
    expect(Math.hypot(spin.x, spin.z)).toBeCloseTo(Math.abs(STYLES[stroke].spin));
    expect(Math.hypot(velocity.x, velocity.z)).toBeLessThanOrEqual(SERVE_SPEEDS[stroke]);
    const landed = untilBounced(sent);
    expect(landed.rally).toMatchObject({ serve: { type: 'crossing' }, netTouched: false });
    expectOnZone(landed, 'player', aim);
  });

  it('starts from the start position, where the player walks back first', () => {
    const corner = { x: PLAYER_AREA.maxX, y: 0, z: PLAYER_AREA.maxZ };
    const { player, bot } = playerServes.sides;
    const away = { ...playerServes, sides: { player: { ...player, position: corner }, bot } };
    const walking = play(away, { ...IDLE, stroke: 'drive' }, 0.1);
    const { x, z } = walking.sides.player.position;
    expect(Math.hypot(corner.x - x, corner.z - z)).toBeCloseTo(PLAYER_SPEED * 0.1);
    expect(walking.rally.serve?.type).toBe('held');

    // The key pressed on the way serves on arrival, towards the zone held then.
    const aim = { side: 'right', depth: 'long' } as const;
    const served = play(walking, { ...IDLE, aim }, 0.6);
    expect(served.rally.serve?.type).not.toBe('held');
    expectOnZone(untilBounced(served), 'player', aim);
  });
});

describe.each(['player', 'bot'] as const)('R15: the ball held by the %s', (side) => {
  it('follows the server who walks back to the start position', () => {
    const state = side === 'player' ? playerServes : botServes;
    const position = seenFrom(side, { x: PLAYER_AREA.maxX, y: 0, z: PLAYER_AREA.maxZ });
    const sides = { ...state.sides, [side]: { ...state.sides[side], position } };
    const walking = play({ ...state, sides }, IDLE, 0.1);
    const feet = seenFrom(side, walking.sides[side].position);
    expect(feet.x).toBeGreaterThan(START_POSITION.x + 0.5);
    expect(walking.ball).toEqual(turned(side, ballInHand(feet)));
  });
});

describe('R15: the serve of the bot', () => {
  it('starts by itself after a short pause, whatever the inputs', () => {
    const input: PlayerInput = { ...IDLE, stroke: 'drive' };
    const waiting = play(botServes, input, BOT_SERVE.delay - 2 * STEP);
    expect(waiting.rally).toMatchObject({ hitter: 'bot', serve: { type: 'held' } });
    expect(play(waiting, input, 4 * STEP).rally).toMatchObject({
      hitter: 'bot',
      serve: { type: 'struck' },
    });
  });

  it('is valid, varies, and leaves the time to reach it', () => {
    const random = createRandom(5);
    const seen = new Set<string>();
    for (let i = 0; i < 60; i++) {
      let state = play(botServes, IDLE, BOT_SERVE.delay + STEP, random);
      const { target } = state.sides.bot;
      if (!target) throw new Error('The bot aims at nothing');
      seen.add(`${target.side} ${target.depth} ${state.ball.spin.x}`);
      state = untilBounced(state);
      expectOnZone(state, 'bot', target);

      // The player starts to walk at the bounce, and must be able to hit the ball before the end.
      const reachable = () => {
        const { x, y, z } = state.ball.position;
        return [PLAYER_AREA.minZ, START_POSITION.z, PLAYER_AREA.maxZ].some((feet) =>
          withinReach({ x: 0, y: 0, z: feet }, { x: Math.max(Math.abs(x) - walked, 0), y, z }),
        );
      };
      let walked = 0;
      while (!reachable()) {
        state = play(state, IDLE);
        walked += PLAYER_SPEED * STEP;
        expect(state.rally.end).toBeNull();
      }
    }
    // Each stroke and each zone.
    expect(seen.size).toBeGreaterThan(12);
  });
});
