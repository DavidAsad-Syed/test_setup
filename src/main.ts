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
  const frame = () => {
    draw();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

start();
