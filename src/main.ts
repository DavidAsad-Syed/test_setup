import { createBot } from './bot/bot';
import { NORMAL } from './bot/tuning';
import { createRandom } from './core/random';
import { createKeyboard } from './input/keyboard';
import { createLoop } from './loop';
import { createHud } from './render/hud';
import { createScene } from './render/scene';
import { viewOf } from './render/world';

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
  const showText = createHud(document.body, 'Normal');
  const tick = createLoop(createKeyboard(window), createBot(NORMAL), createRandom(Date.now()));
  const frame = (now: number) => {
    const state = tick(now);
    draw(viewOf(state));
    showText(state);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

start();
