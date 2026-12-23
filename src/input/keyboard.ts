import type { PlayerInput, Stroke } from '../core/input';
import { MAX_PRESS_AGE } from '../core/tuning';
import type { Zone } from '../core/zones';

const ARROWS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

const ENTER = new Set(['Enter', 'NumpadEnter']);

// Physical positions (event.code), so that AZERTY, QWERTZ and QWERTY work the same.
const STROKES = new Map<string, Stroke>([
  ['KeyD', 'drive'],
  ['KeyS', 'slice'],
  ['KeyF', 'topspin'],
]);

type Direction = PlayerInput['move'];

function aimFor({ x, z }: Direction): Zone {
  return {
    side: x < 0 ? 'left' : x > 0 ? 'right' : 'centre',
    depth: z < 0 ? 'long' : z > 0 ? 'short' : 'middle',
  };
}

/**
 * Listens to `target` (the window in the game). `read` gives the input of one step: the arrows aim while
 * Shift is held or the player is `serving` (R15), and move otherwise (R10). `takeEnter` says
 * whether Enter was pressed since it was last asked: it is not part of the input of a side. `clock` gives the
 * real time in milliseconds, like `timeStamp` in the events: the time of a frame can be old.
 */
export function createKeyboard(
  target: EventTarget,
  clock = () => performance.now(),
): {
  read(serving?: boolean): PlayerInput;
  takeEnter(): boolean;
  dispose(): void;
} {
  const held = new Set<string>();
  // Presses not read yet: a quick tap is not lost.
  const presses: { stroke: Stroke; time: number }[] = [];
  let enter = false;
  // As the last event tells it: with two Shift keys, a release can come without its own event.
  let shift = false;
  let serves = false;
  /** Where the arrows aim, or null when they do not. */
  let chosen: Direction | null = null;
  /** Whether an aim was chosen since the last read: a quick tap is not lost. */
  let tapped = false;
  const listeners = new AbortController();

  const axis = (negative: string, positive: string) =>
    (Number(held.has(positive)) - Number(held.has(negative))) as -1 | 0 | 1;
  const direction = (): Direction => ({
    x: axis('ArrowLeft', 'ArrowRight'),
    z: axis('ArrowUp', 'ArrowDown'),
  });

  const aims = () => shift || serves;

  const listen = (type: string, listener: (event: KeyboardEvent) => void) =>
    target.addEventListener(type, (event) => listener(event as KeyboardEvent), {
      signal: listeners.signal,
    });

  listen('keydown', (event) => {
    shift = event.shiftKey;
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (ARROWS.has(event.code)) {
      event.preventDefault();
      held.add(event.code);
      // The repeat of the arrow still held must not undo a diagonal.
      if (aims() && !event.repeat) {
        chosen = direction();
        tapped = true;
      }
    }
    const stroke = STROKES.get(event.code);
    if (stroke && !event.repeat) presses.push({ stroke, time: event.timeStamp });
    if (ENTER.has(event.code) && !event.repeat) enter = true;
  });
  listen('keyup', ({ code, shiftKey }) => {
    shift = shiftKey;
    if (!held.delete(code) || !aims() || !chosen) return;
    // Two arrows are never released at the same instant: the last one keeps the direction of both.
    const { x, z } = direction();
    chosen = { x: x || chosen.x, z: z || chosen.z };
  });
  const release = () => {
    held.clear();
    chosen = null;
    tapped = false;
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
    read(serving = false) {
      serves = serving;
      const current = direction();
      const aiming = aims() && held.size > 0;
      if (aiming) chosen ??= current;
      const aim = chosen && (aiming || tapped) ? aimFor(chosen) : null;
      tapped = false;
      if (!aiming) chosen = null;
      return { move: aims() ? { x: 0, z: 0 } : current, aim, stroke: nextStroke() };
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
