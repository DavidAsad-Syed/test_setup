import { createScene } from './render/scene';
import type { View } from './render/world';

/** A fixed picture, until the game moves the player and the ball. */
const VIEW: View = {
  player: { x: 0, y: 0, z: 2 },
  ball: { x: 0.3, y: 1.1, z: 0.3 },
  zone: { side: 'left', depth: 'long' },
};

function showError(message: string): void {
  const box = document.querySelector<HTMLElement>('#error');
  if (!box) return;
  box.textContent = message;
  box.hidden = false;
}

function start(): void {
  let scene;
  try {
    scene = createScene(document.body);
  } catch {
    showError('This game needs WebGL. Turn on hardware acceleration or try another browser.');
    return;
  }
  const { draw } = scene;
  const frame = () => {
    draw(VIEW);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

start();
