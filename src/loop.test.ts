import { describe, expect, it, vi } from 'vitest';
import { STEP } from './core/clock';
import { IDLE, type PlayerInput, type Stroke } from './core/input';
import { createRandom } from './core/random';
import { winnerOf } from './core/score';
import type { MatchState } from './core/step';
import { CHARGE } from './core/tuning';
import { createKeyboard } from './input/keyboard';
import { createLoop } from './loop';

const stillBot = () => IDLE;
const takeEnter = () => false;

describe('R24: the game does not depend on the refresh rate', () => {
  /** Plays 5 seconds: serves a topspin, then charges and walks to the left. Nobody returns the serve. */
  function play(framesPerSecond: number) {
    let seconds = 0;
    // Only one stroke: a second one would be prepared, and fix the charge.
    const strokes: Stroke[] = ['topspin'];
    const read = (): PlayerInput => ({
      move: { x: seconds > 0.25 ? -1 : 0, z: 0 },
      aim: { side: 'left', depth: 'long' },
      stroke: strokes.pop() ?? null,
      charge: seconds > 0.25 && seconds <= 0.75 ? 'fill' : null,
    });
    const tick = createLoop({ read, takeEnter }, stillBot, createRandom(3));
    let landed = false;
    let leftmost = 0;
    let charge = 0;
    let state = tick(0);
    for (let frame = 1; frame <= 5 * framesPerSecond; frame++) {
      seconds = frame / framesPerSecond;
      state = tick(seconds * 1000);
      landed ||= state.rally.hitter === 'player' && state.rally.bounced;
      leftmost = Math.min(leftmost, state.sides.player.position.x);
      charge = Math.max(charge, state.sides.player.charge.level);
    }
    return { state, landed, leftmost, charge };
  }

  it('gives the same result at 60 and 144 frames per second', () => {
    const slow = play(60);
    expect(slow.landed).toBe(true);
    expect(slow.leftmost).toBeLessThan(-0.5);
    expect(slow.charge).toBeCloseTo(0.5 / CHARGE.time);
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
  const tick = createLoop({ read: () => IDLE, takeEnter }, stillBot, createRandom(3));
  expect(tick(123_456)).toEqual(tick(123_456));
});

it('R15: the arrows aim without Shift during the serve of the player, then move them', () => {
  const target = new EventTarget();
  const press = (code: string) =>
    target.dispatchEvent(Object.assign(new Event('keydown'), { code }));
  const tick = createLoop(createKeyboard(target), stillBot, createRandom(3));
  tick(0);
  press('ArrowLeft');
  const aiming = tick(50).sides.player;
  expect(aiming).toMatchObject({ position: { x: 0 }, aim: { side: 'left', depth: 'middle' } });
  press('KeyD');
  const served = tick(100).sides.player;
  expect(served.target).toEqual(aiming.aim);
  expect(served.position.x).toBeLessThan(0);
  expect(served.aim).toBeNull();
});

it('R25: Space held since the serve charges after it, until the window loses the focus', () => {
  const target = new EventTarget();
  const send = (type: string, code = '') =>
    target.dispatchEvent(Object.assign(new Event(type), { code }));
  const tick = createLoop(createKeyboard(target), stillBot, createRandom(3));
  const level = (now: number) => tick(now).sides.player.charge.level;
  tick(0);
  send('keydown', 'Space');
  expect(level(50)).toBe(0);
  send('keydown', 'KeyD');
  expect(level(100)).toBeGreaterThan(0);
  expect(level(150)).toBeGreaterThan(0.05);
  send('blur');
  expect(level(200)).toBe(0);
  expect(level(250)).toBe(0);
});

it('R18: gives each side its own input, and the bot the state it plays in', () => {
  // The arrows move the player only once the serve is struck.
  const serve: PlayerInput = { ...IDLE, stroke: 'drive' };
  const left: PlayerInput = { ...IDLE, move: { x: -1, z: 0 } };
  const read = vi.fn(() => left).mockReturnValueOnce(serve);
  const back: PlayerInput = { ...IDLE, move: { x: 0, z: 1 } };
  const random = createRandom(3);
  const bot = vi.fn(() => back);
  const tick = createLoop({ read, takeEnter }, bot, random);
  const first = tick(0);
  const { player, bot: other } = tick(50).sides;

  expect(bot).toHaveBeenNthCalledWith(1, first, STEP, random);
  expect(player.position.x).toBeLessThan(0);
  expect(player.position.z).toBe(first.sides.player.position.z);
  expect(other.position.x).toBe(0);
  expect(other.position.z).toBeLessThan(first.sides.bot.position.z);
});

describe('R3: play again', () => {
  /** A match won by the player, who strikes at every step while the bot never does. */
  function playSet() {
    let entered = false;
    let seconds = 0;
    const source = {
      read: (): PlayerInput => ({ ...IDLE, stroke: 'drive' }),
      takeEnter: () => {
        const asked = entered;
        entered = false;
        return asked;
      },
    };
    const tick = createLoop(source, stillBot, createRandom(3));
    tick(0);
    const next = () => tick((seconds += 0.1) * 1000);
    return {
      next,
      enter: () => ((entered = true), next()),
      finish() {
        let state = next();
        for (let frame = 0; !winnerOf(state.score) && frame < 5000; frame++) state = next();
        return state;
      },
    };
  }

  it('starts a new set at 0-0, served by the other side', () => {
    const { finish, enter, next } = playSet();
    expect(winnerOf(finish().score)).toBeDefined();
    expect(next().score.points).not.toEqual({ player: 0, bot: 0 });
    const { score, rally } = enter();
    expect(score).toEqual({ points: { player: 0, bot: 0 }, firstServer: 'bot' });
    expect(rally).toMatchObject({ hitter: 'bot', serve: { type: 'held' }, end: null });
  });

  it('does nothing during a set', () => {
    const asked = playSet();
    const untouched = playSet();
    for (let i = 0; i < 20; i++) expect(asked.enter()).toEqual(untouched.next());
    expect(asked.finish()).toEqual(untouched.finish());
    expect(winnerOf(asked.next().score)).toBeDefined();
  });
});
