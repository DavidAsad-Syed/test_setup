import { describe, expect, it, vi } from 'vitest';
import type { PlayerInput } from './core/input';
import { createRandom } from './core/random';
import { createKeyboard } from './input/keyboard';
import { createLoop } from './loop';

const IDLE: PlayerInput = {
  move: { x: 0, z: 0 },
  aim: { side: 'centre', depth: 'middle' },
  stroke: null,
};

describe('R24: the game does not depend on the refresh rate', () => {
  /** Plays 5 seconds: walks to the left, then keeps a topspin ready with the arrow still held. */
  function play(framesPerSecond: number) {
    let seconds = 0;
    const read = (): PlayerInput => ({
      move: { x: seconds <= 0.25 ? -1 : 0, z: 0 },
      aim: { side: 'left', depth: 'long' },
      stroke: seconds > 0.5 ? 'topspin' : null,
    });
    const tick = createLoop({ read, forget: vi.fn() }, createRandom(3));
    const phases = new Set<string>();
    let state = tick(0);
    for (let frame = 1; frame <= 5 * framesPerSecond; frame++) {
      seconds = frame / framesPerSecond;
      state = tick(seconds * 1000);
      phases.add(state.phase.type);
    }
    return { state, phases };
  }

  it('gives the same result at 60 and 144 frames per second', () => {
    const slow = play(60);
    expect(slow.phases).toContain('landed');
    expect(slow.state.player.position.x).toBeLessThan(-0.5);
    expect(play(144)).toEqual(slow);
  });
});

describe('stroke presses', () => {
  function setup() {
    const target = new EventTarget();
    const tick = createLoop(createKeyboard(target), createRandom(3));
    tick(0);
    const press = () => target.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyD' }));
    return { tick, press };
  }

  it('starts a stroke at the next frame', () => {
    const { tick, press } = setup();
    press();
    expect(tick(16).player.action.type).toBe('preparing');
  });

  it('are not lost on a frame too short for a step', () => {
    const { tick, press } = setup();
    press();
    expect(tick(1).player.action.type).toBe('ready');
    expect(tick(8).player.action.type).toBe('preparing');
  });

  it('are dropped when the page was frozen or hidden meanwhile', () => {
    const { tick, press } = setup();
    press();
    press();
    expect(tick(3000).player.action.type).toBe('ready');
    expect(tick(3016).player.action.type).toBe('ready');
    press();
    expect(tick(3032).player.action.type).toBe('preparing');
  });
});

it('draws a first frame without moving anything', () => {
  const tick = createLoop({ read: () => IDLE, forget: vi.fn() }, createRandom(3));
  expect(tick(123_456)).toEqual(tick(123_456));
});
