import { describe, expect, it } from 'vitest';
import { IDLE } from '../core/input';
import { createKeyboard } from './keyboard';

function setup() {
  const target = new EventTarget();
  const keyboard = createKeyboard(target);
  const send = (type: string, code: string, init: Partial<KeyboardEvent> = {}) => {
    const event = Object.assign(new Event(type, { cancelable: true }), { code, ...init });
    target.dispatchEvent(event);
    return event;
  };
  return {
    keyboard,
    down: (code: string, init?: Partial<KeyboardEvent>) => send('keydown', code, init),
    up: (code: string, init?: Partial<KeyboardEvent>) => send('keyup', code, init),
    blur: () => target.dispatchEvent(new Event('blur')),
  };
}

const SHIFT = { shiftKey: true };
const ARROWS = [
  ['ArrowLeft', { x: -1, z: 0 }, { side: 'left', depth: 'middle' }],
  ['ArrowRight', { x: 1, z: 0 }, { side: 'right', depth: 'middle' }],
  ['ArrowUp', { x: 0, z: -1 }, { side: 'centre', depth: 'long' }],
  ['ArrowDown', { x: 0, z: 1 }, { side: 'centre', depth: 'short' }],
] as const;

describe('R10: the arrows alone', () => {
  it('ask for nothing when none is pressed', () => {
    expect(setup().keyboard.read()).toEqual(IDLE);
  });

  it.each(ARROWS)('%s moves without aiming until released', (code, move) => {
    const { keyboard, down, up } = setup();
    down(code);
    expect(keyboard.read()).toEqual({ ...IDLE, move });
    expect(keyboard.read()).toEqual({ ...IDLE, move });
    up(code);
    expect(keyboard.read()).toEqual(IDLE);
  });

  it.each([
    ['ArrowLeft', 'ArrowRight'],
    ['ArrowUp', 'ArrowDown'],
  ])('cancels %s and %s', (first, second) => {
    const { keyboard, down } = setup();
    down(first);
    down(second);
    expect(keyboard.read()).toEqual(IDLE);
  });
});

describe('R10: the arrows with Shift', () => {
  const LEFT_LONG = { side: 'left', depth: 'long' };

  it.each(ARROWS)('%s aims without moving', (code, _, aim) => {
    const { keyboard, down, up } = setup();
    down('ShiftLeft', SHIFT);
    expect(keyboard.read()).toEqual(IDLE);
    down(code, SHIFT);
    expect(keyboard.read()).toEqual({ ...IDLE, aim });
    up(code, SHIFT);
    expect(keyboard.read()).toEqual(IDLE);
  });

  it.each(ARROWS)(
    '%s held before Shift stops moving and aims, then moves again',
    (code, move, aim) => {
      const { keyboard, down, up } = setup();
      down(code);
      down('ShiftRight', SHIFT);
      expect(keyboard.read()).toEqual({ ...IDLE, aim });
      up('ShiftRight');
      expect(keyboard.read()).toEqual({ ...IDLE, move });
      up(code);
      expect(keyboard.read()).toEqual(IDLE);
    },
  );

  it.each(['ArrowLeft', 'ArrowUp'])('keeps a diagonal when %s is released first', (first) => {
    const { keyboard, down, up } = setup();
    const last = first === 'ArrowLeft' ? 'ArrowUp' : 'ArrowLeft';
    down('ArrowLeft', SHIFT);
    down('ArrowUp', SHIFT);
    up(first, SHIFT);
    down(last, { ...SHIFT, repeat: true });
    expect(keyboard.read().aim).toEqual(LEFT_LONG);
    up(last, SHIFT);
    expect(keyboard.read()).toEqual(IDLE);
  });

  it('follows the arrow that stays when the opposite one is released', () => {
    const { keyboard, down, up } = setup();
    down('ArrowLeft', SHIFT);
    down('ArrowRight', SHIFT);
    expect(keyboard.read().aim).toEqual({ side: 'centre', depth: 'middle' });
    up('ArrowLeft', SHIFT);
    expect(keyboard.read().aim).toEqual({ side: 'right', depth: 'middle' });
  });

  it('keeps a tap between two reads', () => {
    const { keyboard, down, up } = setup();
    down('ArrowLeft', SHIFT);
    up('ArrowLeft', SHIFT);
    up('ShiftLeft');
    expect(keyboard.read()).toEqual({ ...IDLE, aim: { side: 'left', depth: 'middle' } });
    expect(keyboard.read()).toEqual(IDLE);
  });

  it('is not stuck when one of two Shift keys is released without an event', () => {
    const { keyboard, down, up } = setup();
    down('ShiftLeft', SHIFT);
    down('ShiftRight', SHIFT);
    up('ShiftRight');
    down('ArrowLeft');
    expect(keyboard.read()).toEqual({ ...IDLE, move: { x: -1, z: 0 } });
  });

  it('is released with the arrows when the window loses the focus', () => {
    const { keyboard, down, blur } = setup();
    down('ArrowLeft', SHIFT);
    blur();
    expect(keyboard.read()).toEqual({ ...IDLE, charge: 'empty' });
    down('ArrowUp');
    expect(keyboard.read()).toEqual({ ...IDLE, move: { x: 0, z: -1 } });
  });
});

describe('stroke keys', () => {
  it.each([
    ['KeyD', 'drive'],
    ['KeyS', 'slice'],
    ['KeyF', 'topspin'],
  ])('reads %s by position as %s, whatever the letter', (code, stroke) => {
    const { keyboard, down } = setup();
    down(code, { key: 'q' });
    expect(keyboard.read().stroke).toBe(stroke);
  });

  it('reports a held key once', () => {
    const { keyboard, down } = setup();
    down('KeyD');
    expect(keyboard.read().stroke).toBe('drive');
    down('KeyD', { repeat: true });
    expect(keyboard.read().stroke).toBeNull();
  });

  it('keeps a stroke pressed and released between two reads', () => {
    const { keyboard, down, up } = setup();
    down('KeyF');
    up('KeyF');
    expect(keyboard.read()).toEqual({ ...IDLE, stroke: 'topspin' });
    expect(keyboard.read()).toEqual(IDLE);
  });

  it('reads a stroke while Shift is held', () => {
    const { keyboard, down } = setup();
    down('KeyF', SHIFT);
    expect(keyboard.read()).toEqual({ ...IDLE, stroke: 'topspin' });
  });

  it('delivers two quick presses in order, one per read', () => {
    const { keyboard, down } = setup();
    down('KeyS');
    down('KeyD');
    expect([1, 2, 3].map(() => keyboard.read().stroke)).toEqual(['slice', 'drive', null]);
  });
});

describe('R25: Space', () => {
  const FILL = { ...IDLE, charge: 'fill' };

  it('charges as long as it is held', () => {
    const { keyboard, down, up } = setup();
    down('Space');
    expect(keyboard.read()).toEqual(FILL);
    down('Space', { repeat: true });
    expect(keyboard.read()).toEqual(FILL);
    up('Space');
    expect(keyboard.read()).toEqual(IDLE);
  });

  it('leaves the arrows, Shift and the stroke keys as they are', () => {
    const { keyboard, down, up } = setup();
    down('Space');
    down('ArrowLeft');
    expect(keyboard.read()).toEqual({ ...FILL, move: { x: -1, z: 0 } });
    up('ArrowLeft');
    down('ShiftLeft', SHIFT);
    down('Space', { ...SHIFT, repeat: true });
    expect(keyboard.read()).toEqual(FILL);
    expect(keyboard.read(true)).toEqual(FILL);
    down('ArrowUp', SHIFT);
    down('KeyS', SHIFT);
    const aim = { side: 'centre', depth: 'long' };
    expect(keyboard.read()).toEqual({ ...FILL, aim, stroke: 'slice' });
  });

  it('empties the charge once when the window loses the focus, even if pressed again at once', () => {
    const { keyboard, down, blur } = setup();
    down('Space');
    blur();
    down('Space');
    expect(keyboard.read()).toEqual({ ...IDLE, charge: 'empty' });
    expect(keyboard.read()).toEqual(FILL);
  });

  it('neither scrolls the page nor presses a button', () => {
    const { down, up } = setup();
    expect(down('Space').defaultPrevented).toBe(true);
    expect(down('Space', { repeat: true }).defaultPrevented).toBe(true);
    expect(up('Space').defaultPrevented).toBe(true);
    expect(up('KeyD').defaultPrevented).toBe(false);
  });
});

describe('R3: the Enter key', () => {
  it.each(['Enter', 'NumpadEnter'])('reports %s once, apart from the input of a side', (code) => {
    const { keyboard, down } = setup();
    down(code);
    expect(keyboard.read()).toEqual(IDLE);
    expect(keyboard.takeEnter()).toBe(true);
    expect(keyboard.takeEnter()).toBe(false);
  });

  it('counts a held key only once', () => {
    const { keyboard, down } = setup();
    down('Enter');
    expect(keyboard.takeEnter()).toBe(true);
    down('Enter', { repeat: true });
    expect(keyboard.takeEnter()).toBe(false);
  });

  it('is dropped with the other keys when the window loses the focus', () => {
    const { keyboard, down, blur } = setup();
    down('Enter');
    blur();
    expect(keyboard.takeEnter()).toBe(false);
  });
});

describe('browser behaviour', () => {
  it('stops the arrows from scrolling, also when they repeat', () => {
    const { down } = setup();
    expect(down('ArrowDown').defaultPrevented).toBe(true);
    expect(down('ArrowDown', { repeat: true }).defaultPrevented).toBe(true);
    expect(down('Tab').defaultPrevented).toBe(false);
  });

  it.each(['ctrlKey', 'altKey', 'metaKey'])('leaves shortcuts with %s to the browser', (held) => {
    const { keyboard, down } = setup();
    expect(down('ArrowLeft', { [held]: true }).defaultPrevented).toBe(false);
    down('KeyD', { [held]: true });
    expect(keyboard.read()).toEqual(IDLE);
  });

  it('releases an arrow even if a modifier is down by then', () => {
    const { keyboard, down, up } = setup();
    down('ArrowLeft');
    up('ArrowLeft', { ctrlKey: true });
    expect(keyboard.read()).toEqual(IDLE);
  });

  it('releases every key and drops the presses when the window loses the focus', () => {
    const { keyboard, down, blur } = setup();
    down('KeyD');
    down('ArrowLeft');
    down('ArrowUp');
    blur();
    expect(keyboard.read()).toEqual({ ...IDLE, charge: 'empty' });
    expect(keyboard.read()).toEqual(IDLE);
  });

  it('ignores every key once the listeners are removed', () => {
    const { keyboard, down } = setup();
    down('ArrowRight');
    keyboard.dispose();
    down('KeyD');
    expect(down('ArrowLeft').defaultPrevented).toBe(false);
    expect(keyboard.read()).toEqual(IDLE);
  });
});
