import type { PlayerInput, Stroke } from '../core/input';
import { MAX_PRESS_AGE } from '../core/tuning';

const ARROWS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

const ENTER = new Set(['Enter', 'NumpadEnter']);

// Physical positions (event.code), so that AZERTY, QWERTZ and QWERTY work the same.
const STROKES = new Map<string, Stroke>([
  ['KeyD', 'drive'],
  ['KeyS', 'slice'],
  ['KeyF', 'topspin'],
]);

function aimFor({ x, z }: PlayerInput['move']): PlayerInput['aim'] {
  return {
    side: x < 0 ? 'left' : x > 0 ? 'right' : 'centre',
    depth: z < 0 ? 'long' : z > 0 ? 'short' : 'middle',
  };
}

/**
 * Listens to `target` (the window in the game). `read` gives the input of one step. `takeEnter` says
 * whether Enter was pressed since it was last asked: it is not part of the input of a side. `clock` gives the
 * real time in milliseconds, like `timeStamp` in the events: the time of a frame can be old.
 */
export function createKeyboard(
  target: EventTarget,
  clock = () => performance.now(),
): {
  read(): PlayerInput;
  takeEnter(): boolean;
  dispose(): void;
} {
  const held = new Set<string>();
  // Presses not read yet: a quick tap is not lost.
  const presses: { stroke: Stroke; time: number }[] = [];
  let enter = false;
  const listeners = new AbortController();

  const axis = (negative: string, positive: string) =>
    (Number(held.has(positive)) - Number(held.has(negative))) as -1 | 0 | 1;
  const move = () => ({
    x: axis('ArrowLeft', 'ArrowRight'),
    z: axis('ArrowUp', 'ArrowDown'),
  });

  const listen = (type: string, listener: (event: KeyboardEvent) => void) =>
    target.addEventListener(type, (event) => listener(event as KeyboardEvent), {
      signal: listeners.signal,
    });

  listen('keydown', (event) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (ARROWS.has(event.code)) {
      event.preventDefault();
      held.add(event.code);
    }
    const stroke = STROKES.get(event.code);
    if (stroke && !event.repeat) presses.push({ stroke, time: event.timeStamp });
    if (ENTER.has(event.code) && !event.repeat) enter = true;
  });
  listen('keyup', ({ code }) => held.delete(code));
  const release = () => {
    held.clear();
    presses.length = 0;
    enter = false;
  };
  /** The oldest press not read yet, without those that are too old to be played. */
  const nextStroke = () => {
    const oldest = clock() - MAX_PRESS_AGE * 1000;
    let press = presses.shift();
    while (press && press.time < oldest) press = presses.shift();
    return press?.stroke ?? null;
  };
  listen('blur', release);

  return {
    read() {
      const current = move();
      return { move: current, aim: aimFor(current), stroke: nextStroke() };
    },
    takeEnter() {
      const asked = enter;
      enter = false;
      return asked;
    },
    dispose() {
      listeners.abort();
      release();
    },
  };
}
