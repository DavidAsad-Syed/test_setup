import * as THREE from 'three';

export const PLAYER_HEIGHT = 1.7;

const HEAD_RADIUS = 0.12;
const UP = new THREE.Vector3(0, 1, 0);

type Point = [x: number, y: number, z: number];

/**
 * A right-handed character made of simple shapes. Its origin is on the floor and it faces -z.
 * The body is see-through, so that it does not hide a ball coming at it (R23).
 */
export function createPlayer(): THREE.Group {
  const shirt = seeThrough(0xf2f4f7);
  const shorts = seeThrough(0x2b3a55);
  const skin = seeThrough(0xd9a07a);
  const rubber = new THREE.MeshStandardMaterial({ color: 0xd62839 });

  const head = new THREE.Mesh(new THREE.SphereGeometry(HEAD_RADIUS), skin);
  head.position.y = PLAYER_HEIGHT - HEAD_RADIUS;

  // The right arm reaches forward and outward, so that the body does not hide the paddle.
  const hand: Point = [0.48, 1.08, -0.2];
  const paddle = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.015, 24), rubber);
  paddle.position.set(0.56, 1.18, -0.24);
  paddle.name = 'paddle';
  paddle.rotation.x = Math.PI / 2;

  return new THREE.Group().add(
    head,
    createLimb([0, 0.95, 0], [0, 1.3, 0], 0.16, shirt),
    createLimb([-0.09, 0.07, 0], [-0.09, 0.85, 0], 0.07, shorts),
    createLimb([0.09, 0.07, 0], [0.09, 0.85, 0], 0.07, shorts),
    createLimb([-0.19, 1.36, 0], [-0.32, 0.9, -0.05], 0.045, skin),
    createLimb([0.19, 1.36, 0], hand, 0.045, skin),
    createLimb(hand, paddle.position.toArray(), 0.015, shorts),
    paddle,
  );
}

function seeThrough(color: number): THREE.Material {
  return new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.35 });
}

/** A rounded bar between two points. */
function createLimb(from: Point, to: Point, radius: number, material: THREE.Material): THREE.Mesh {
  const start = new THREE.Vector3(...from);
  const along = new THREE.Vector3(...to).sub(start);
  const limb = new THREE.Mesh(new THREE.CapsuleGeometry(radius, along.length(), 8, 20), material);
  limb.position.copy(start).addScaledVector(along, 0.5);
  limb.quaternion.setFromUnitVectors(UP, along.normalize());
  return limb;
}
