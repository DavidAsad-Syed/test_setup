import type { PerspectiveCamera, Scene } from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { zoneCentre } from '../core/zones';
import { createScene } from './scene';

// Only the WebGL renderer is replaced: it needs a browser. It keeps what it is asked to draw.
const renderer = vi.hoisted(() => ({ domElement: {}, setSize: vi.fn(), render: vi.fn() }));
vi.mock('three', async (importOriginal) => ({
  ...(await importOriginal<typeof import('three')>()),
  WebGLRenderer: function () {
    return renderer;
  },
}));

const page = Object.assign(new EventTarget(), { innerWidth: 1600, innerHeight: 900 });
const container = { append: vi.fn() } as unknown as HTMLElement;

beforeEach(() => vi.stubGlobal('window', page));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function lastDrawing(): [Scene, PerspectiveCamera] {
  const call = renderer.render.mock.lastCall;
  if (!call) throw new Error('Nothing was drawn');
  return call as [Scene, PerspectiveCamera];
}

/** The bot does not move in these tests, and nothing is charged. */
const bot = { bot: { x: 0.3, y: 0, z: -2 }, botSwinging: false, charge: 0 };

it('draws the player, the ball and the zone it receives, each time', () => {
  const { draw } = createScene(container);
  const views = [
    { player: { x: 1, y: 0, z: 2 }, ball: { x: 0.2, y: 1, z: -1 }, swinging: false, zone: null },
    {
      player: { x: -1, y: 0, z: 2.5 },
      ball: { x: -0.4, y: 1.4, z: 0.6 },
      swinging: true,
      zone: { side: 'right', depth: 'short' },
    },
  ] as const;

  for (const view of views) {
    draw({ ...view, ...bot });
    const [scene, camera] = lastDrawing();
    expect(scene.getObjectByName('player')?.position).toMatchObject(view.player);
    expect(scene.getObjectByName('ball')?.position).toMatchObject(view.ball);
    expect(scene.getObjectByName('zone')?.visible).toBe(view.zone !== null);
    if (view.zone) {
      expect(scene.getObjectByName('zone')?.position).toMatchObject(zoneCentre(view.zone));
    }
    expect(camera.position.x).toBe(view.player.x);
  }
});

it('follows the size of the window', () => {
  const { draw } = createScene(container);
  Object.assign(page, { innerWidth: 800, innerHeight: 600 });
  page.dispatchEvent(new Event('resize'));
  const view = { player: { x: 0, y: 0, z: 2 }, ball: { x: 0, y: 1, z: 0 }, swinging: false };
  draw({ ...view, ...bot, zone: null });

  expect(renderer.setSize).toHaveBeenLastCalledWith(800, 600);
  expect(lastDrawing()[1].aspect).toBeCloseTo(4 / 3);
});
