import * as THREE from 'three';
import { aimCamera } from './camera';
import { createWorld, type View } from './world';

/** Draws the game in `container`. Throws when WebGL is not available. */
export function createScene(container: HTMLElement): { draw: (view: View) => void } {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  container.append(renderer.domElement);
  const world = createWorld();
  const camera = new THREE.PerspectiveCamera();

  const resize = () => renderer.setSize(window.innerWidth, window.innerHeight);
  window.addEventListener('resize', resize);
  resize();

  return {
    draw(view) {
      world.update(view);
      aimCamera(camera, view.player, window.innerWidth, window.innerHeight);
      renderer.render(world.scene, camera);
    },
  };
}
