import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { opponent, type Side } from '../core/ball';
import { STEP } from '../core/clock';
import { IDLE, type Stroke } from '../core/input';
import { shotBy } from '../core/rally';
import { createRandom } from '../core/random';
import { createMatch, isSwinging, step, turned, type MatchState } from '../core/step';
import { strike } from '../core/stroke';
import { PLAYER_AREA, seenFrom } from '../core/table';
import { ZONES } from '../core/zones';
import { createWorld } from './world';

const STROKES: Stroke[] = ['drive', 'topspin', 'slice'];
const { minX, maxX, minZ, maxZ } = PLAYER_AREA;
const PLACES = [minX, -0.5, 0, 0.5, maxX].flatMap((x) =>
  [minZ, 1.7, 2, maxZ].map((z) => ({ x, y: 0, z })),
);
const start = createMatch();
const random = createRandom(1);

/** The first state where `side`, ready early at `feet`, has hit the ball, or null if it misses. */
function untilHit(side: Side, feet: (typeof PLACES)[number], sent: MatchState['ball']) {
  const other = opponent(side);
  const position = seenFrom(side, feet);
  let state: MatchState = {
    ...start,
    sides: { ...start.sides, [side]: { ...start.sides[side], position } },
    ball: turned(other, sent),
    rally: shotBy(other),
  };
  const inputs = { player: IDLE, bot: IDLE, [side]: { ...IDLE, stroke: 'drive' } };
  while (!state.rally.end) {
    state = step(state, inputs, STEP, random);
    if (state.rally.hitter === side) return state;
  }
  return null;
}

describe.each(['player', 'bot'] as const)('R23: the paddle of the %s', (side) => {
  const world = createWorld();
  const paddle = world.scene.getObjectByName(side)?.getObjectByName('paddle');

  it.each(ZONES)('is on the ball when it hits one sent to $side $depth', (zone) => {
    let hits = 0;
    for (const stroke of STROKES) {
      const sent = strike({ x: 0.3, y: 1, z: 1.6 }, stroke, zone);
      for (const feet of PLACES) {
        const state = untilHit(side, feet, sent);
        if (!state) continue;
        hits++;
        const { player, bot } = state.sides;
        const ball = state.ball.position;
        world.update({
          player: player.position,
          swinging: isSwinging(state, 'player'),
          bot: bot.position,
          botSwinging: isSwinging(state, 'bot'),
          ball,
          zone: null,
          charge: 0,
        });
        const place = paddle?.getWorldPosition(new Vector3());
        expect(place?.distanceTo(new Vector3().copy(ball))).toBeLessThan(0.05);
      }
    }
    expect(hits).toBeGreaterThan(0);
  });
});
