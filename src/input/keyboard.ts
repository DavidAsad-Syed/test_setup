import type { PlayerInput, Stroke } from '../core/input';

const ARROWS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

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

/** Listens to `target` (the window in the game). `read` gives the input of one frame or step. */
export function createKeyboard(target: EventTarget): {
  read(): PlayerInput;
  dispose(): void;
} {
  const held = new Set<string>();
  // Presses not read yet, each with the aim held at that moment: a quick tap is not lost.
  const presses: { stroke: Stroke; aim: PlayerInput['aim'] }[] = [];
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
    if (stroke && !event.repeat) presses.push({ stroke, aim: aimFor(move()) });
  });
  listen('keyup', ({ code }) => held.delete(code));
  listen('blur', () => held.clear());

  return {
    read() {
      const current = move();
      const press = presses.shift();
      return press
        ? { move: current, ...press }
        : { move: current, aim: aimFor(current), stroke: null };
    },
    dispose() {
      listeners.abort();
      held.clear();
      presses.length = 0;
    },
  };
}
