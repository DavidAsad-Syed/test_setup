import * as THREE from 'three';
import { TABLE } from '../core/table';

/** Draws the table seen from behind the player. Throws when WebGL is not available. */
export function createScene(container: HTMLElement): { draw: () => void } {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x16202b);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 3));

  const top = new THREE.Mesh(
    new THREE.BoxGeometry(TABLE.width, 0.03, TABLE.length),
    new THREE.MeshStandardMaterial({ color: 0x1f5fa8 }),
  );
  top.position.y = TABLE.height - 0.015;

  const net = new THREE.Mesh(
    new THREE.BoxGeometry(TABLE.width, TABLE.netHeight, 0.01),
    new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 }),
  );
  net.position.y = TABLE.height + TABLE.netHeight / 2;
  scene.add(top, net);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 50);
  camera.position.set(0, 2.2, 4);
  camera.lookAt(0, TABLE.height, 0);

  const resize = () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  return { draw: () => renderer.render(scene, camera) };
}
