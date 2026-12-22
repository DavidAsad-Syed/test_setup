import { describe, expect, it } from 'vitest';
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

const IDLE = { move: { x: 0, z: 0 }, aim: { side: 'centre', depth: 'middle' }, stroke: null };

describe('R10: the arrows move and aim', () => {
  it('asks for nothing when no key is pressed', () => {
    expect(setup().keyboard.read()).toEqual(IDLE);
  });

  it.each([
    ['ArrowLeft', { x: -1, z: 0 }, { side: 'left', depth: 'middle' }],
    ['ArrowRight', { x: 1, z: 0 }, { side: 'right', depth: 'middle' }],
    ['ArrowUp', { x: 0, z: -1 }, { side: 'centre', depth: 'long' }],
    ['ArrowDown', { x: 0, z: 1 }, { side: 'centre', depth: 'short' }],
  ])('%s gives a direction and a target until released', (code, move, aim) => {
    const { keyboard, down, up } = setup();
    down(code);
    expect(keyboard.read()).toEqual({ move, aim, stroke: null });
    expect(keyboard.read()).toEqual({ move, aim, stroke: null });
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

  it('R10: gives the aim held at the read, not the one held at the press', () => {
    const { keyboard, down, up } = setup();
    down('ArrowLeft');
    down('KeyF');
    up('ArrowLeft');
    down('ArrowUp');
    expect(keyboard.read()).toEqual({
      move: { x: 0, z: -1 },
      aim: { side: 'centre', depth: 'long' },
      stroke: 'topspin',
    });
  });

  it('delivers two quick presses in order, one per read', () => {
    const { keyboard, down } = setup();
    down('KeyS');
    down('KeyD');
    expect([1, 2, 3].map(() => keyboard.read().stroke)).toEqual(['slice', 'drive', null]);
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
