import * as THREE from 'three';
import { REACH } from '../core/tuning';

export const PLAYER_HEIGHT = 1.7;

export const HEAD_RADIUS = 0.12;
const UP = new THREE.Vector3(0, 1, 0);

type Point = [x: number, y: number, z: number];

// The right arm reaches forward and outward, so that the body does not hide the paddle.
const SHOULDER = new THREE.Vector3(0.19, 1.36, 0);
const PADDLE_AT_REST = new THREE.Vector3(0.56, 1.18, -0.24);
const HAND_TO_PADDLE = new THREE.Vector3(0.08, 0.1, -0.04);
/** The paddle leaves its rest position when the ball is this close to the reach, where it meets it. */
const SWING_LENGTH = 0.7;

export interface Player {
  figure: THREE.Group;
  /** Brings the paddle to a ball, given from the player's feet, or back to rest without one. */
  swingAt: (ball: THREE.Vector3 | null) => void;
}

/**
 * A right-handed character made of simple shapes. Its origin is on the floor and it faces -z.
 * The body is see-through, so that it does not hide a ball coming at it (R23).
 */
export function createPlayer(shirtColor: number): Player {
  const shirt = seeThrough(shirtColor);
  const shorts = seeThrough(0x2b3a55);
  const skin = seeThrough(0xd9a07a);
  const rubber = new THREE.MeshStandardMaterial({ color: 0xd62839 });

  const head = new THREE.Mesh(new THREE.SphereGeometry(HEAD_RADIUS), skin);
  head.position.y = PLAYER_HEIGHT - HEAD_RADIUS;

  const paddle = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.015, 24), rubber);
  paddle.name = 'paddle';
  paddle.rotation.x = Math.PI / 2;

  const arm = createLimb([0, 0, 0], [0, 1, 0], 0.045, skin);
  const handle = createLimb([0, 0, 0], HAND_TO_PADDLE.toArray(), 0.015, shorts);
  const swingAt = (ball: THREE.Vector3 | null) => {
    paddle.position.copy(PADDLE_AT_REST);
    if (ball) {
      const contact = new THREE.Vector3(
        THREE.MathUtils.clamp(ball.x, -REACH.side, REACH.side),
        THREE.MathUtils.clamp(ball.y, REACH.lowest, REACH.highest),
        THREE.MathUtils.clamp(ball.z, -REACH.front, REACH.back),
      );
      const closeness = 1 - Math.abs(ball.z - contact.z) / SWING_LENGTH;
      paddle.position.lerp(contact, Math.max(closeness, 0));
    }
    const hand = paddle.position.clone().sub(HAND_TO_PADDLE);
    handle.position.copy(hand).addScaledVector(HAND_TO_PADDLE, 0.5);
    const along = hand.sub(SHOULDER);
    arm.position.copy(SHOULDER).addScaledVector(along, 0.5);
    arm.scale.y = along.length();
    arm.quaternion.setFromUnitVectors(UP, along.normalize());
  };
  swingAt(null);

  const figure = new THREE.Group().add(
    head,
    createLimb([0, 0.95, 0], [0, 1.3, 0], 0.16, shirt),
    createLimb([-0.09, 0.07, 0], [-0.09, 0.85, 0], 0.07, shorts),
    createLimb([0.09, 0.07, 0], [0.09, 0.85, 0], 0.07, shorts),
    createLimb([-0.19, 1.36, 0], [-0.32, 0.9, -0.05], 0.045, skin),
    arm,
    handle,
    paddle,
  );
  return { figure, swingAt };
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
