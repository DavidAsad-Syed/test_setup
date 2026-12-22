import { createBot } from './bot/bot';
import { NORMAL } from './bot/tuning';
import { createRandom } from './core/random';
import { isSwinging } from './core/step';
import { createKeyboard } from './input/keyboard';
import { createLoop } from './loop';
import { createScene } from './render/scene';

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
  const tick = createLoop(createKeyboard(window), createBot(NORMAL), createRandom(Date.now()));
  const frame = (now: number) => {
    const state = tick(now);
    const { position, target } = state.sides.player;
    draw({
      player: position,
      swinging: isSwinging(state, 'player'),
      bot: state.sides.bot.position,
      botSwinging: isSwinging(state, 'bot'),
      ball: state.ball.position,
      zone: target,
    });
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

start();
