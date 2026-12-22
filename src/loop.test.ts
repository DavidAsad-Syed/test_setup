import { describe, expect, it, vi } from 'vitest';
import { STEP } from './core/clock';
import { IDLE, type PlayerInput } from './core/input';
import { createRandom } from './core/random';
import type { MatchState } from './core/step';
import { createKeyboard } from './input/keyboard';
import { createLoop } from './loop';

const stillBot = () => IDLE;

describe('R24: the game does not depend on the refresh rate', () => {
  /** Plays 5 seconds: serves a topspin, then walks to the left. Nobody returns the serve. */
  function play(framesPerSecond: number) {
    let seconds = 0;
    const read = (): PlayerInput => ({
      move: { x: seconds > 0.25 ? -1 : 0, z: 0 },
      aim: { side: 'left', depth: 'long' },
      stroke: seconds <= 0.25 ? 'topspin' : null,
    });
    const tick = createLoop({ read }, stillBot, createRandom(3));
    let landed = false;
    let leftmost = 0;
    let state = tick(0);
    for (let frame = 1; frame <= 5 * framesPerSecond; frame++) {
      seconds = frame / framesPerSecond;
      state = tick(seconds * 1000);
      landed ||= state.rally.hitter === 'player' && state.rally.bounced;
      leftmost = Math.min(leftmost, state.sides.player.position.x);
    }
    return { state, landed, leftmost };
  }

  it('gives the same result at 60 and 144 frames per second', () => {
    const slow = play(60);
    expect(slow.landed).toBe(true);
    expect(slow.leftmost).toBeLessThan(-0.5);
    expect(slow.state.score.points).toEqual({ player: 1, bot: 0 });
    expect(play(144)).toEqual(slow);
  });
});

describe('stroke presses', () => {
  /** Whether the player has served: the first stroke of a match does it. */
  const served = (state: MatchState) => state.rally.serve?.type !== 'held';

  function setup() {
    const target = new EventTarget();
    let clock = 0;
    const loop = createLoop(
      createKeyboard(target, () => clock),
      stillBot,
      createRandom(3),
    );
    loop(0);
    return {
      /** A frame that runs at `real`, with the time `now` that the browser gives to it. */
      tick(now: number, real = now) {
        clock = real;
        return loop(now);
      },
      /** A key pressed at `made`. The page hears of it before its next frame. */
      press(made: number) {
        const event = Object.assign(new Event('keydown'), { code: 'KeyD' });
        target.dispatchEvent(Object.defineProperty(event, 'timeStamp', { value: made }));
      },
    };
  }

  it('starts a stroke at the next frame', () => {
    const { tick, press } = setup();
    press(5);
    expect(served(tick(16))).toBe(true);
  });

  it('are not lost on a frame too short for a step', () => {
    const { tick, press } = setup();
    press(0);
    expect(served(tick(1))).toBe(false);
    expect(served(tick(8))).toBe(true);
  });

  it('are dropped when the page was frozen meanwhile', () => {
    const { tick, press } = setup();
    tick(16);
    press(500);
    press(600);
    // As Chromium does: the first frame after the freeze has a time from just after its start.
    expect(served(tick(33, 1500))).toBe(false);
    expect(served(tick(1500, 1510))).toBe(false);
    expect(served(tick(1516))).toBe(false);
    press(1520);
    expect(served(tick(1533))).toBe(true);
  });

  it('are dropped when the page was hidden before it could play them', () => {
    const { tick, press } = setup();
    press(5);
    expect(served(tick(3000))).toBe(false);
    expect(served(tick(3016))).toBe(false);
  });

  it('start a stroke even when every frame is very long', () => {
    const { tick, press } = setup();
    tick(150);
    press(160);
    expect(served(tick(300))).toBe(true);
  });
});

it('draws a first frame without moving anything', () => {
  const tick = createLoop({ read: () => IDLE }, stillBot, createRandom(3));
  expect(tick(123_456)).toEqual(tick(123_456));
});

it('R18: gives each side its own input, and the bot the state it plays in', () => {
  // The arrows move the player only once the serve is struck.
  const serve: PlayerInput = { ...IDLE, stroke: 'drive' };
  const left: PlayerInput = { ...IDLE, move: { x: -1, z: 0 } };
  const read = vi.fn(() => left).mockReturnValueOnce(serve);
  const back: PlayerInput = { ...IDLE, move: { x: 0, z: 1 } };
  const random = createRandom(3);
  const bot = vi.fn(() => back);
  const tick = createLoop({ read }, bot, random);
  const first = tick(0);
  const { player, bot: other } = tick(50).sides;

  expect(bot).toHaveBeenNthCalledWith(1, first, STEP, random);
  expect(player.position.x).toBeLessThan(0);
  expect(player.position.z).toBe(first.sides.player.position.z);
  expect(other.position.x).toBe(0);
  expect(other.position.z).toBeLessThan(first.sides.bot.position.z);
});
