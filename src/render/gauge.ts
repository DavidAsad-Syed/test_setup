import * as THREE from 'three';
import type { Vec3 } from '../core/ball';
import { CHARGE } from '../core/tuning';

const LENGTH = 1.1;
/** The red part is also wider than the safe one, so that it is not told by its colour alone. */
const SAFE_WIDTH = 0.12;
const RED_WIDTH = 0.2;
const LIMIT_WIDTH = 0.02;
/** From the feet of the player to the gauge: the camera does not see nearer, and the table hides what is further. */
const AHEAD = 0.76;
/** Over the lines of the floor, under the shadow of the ball. */
const TRACK_LIFT = 0.002;
const FILL_LIFT = 0.003;

/**
 * The gauge of the charge, painted on the floor in front of the player: so it never covers the ball or
 * the table. Empty, it is not drawn. It fills from left to right.
 */
export function createGauge(): {
  gauge: THREE.Group;
  show: (player: Vec3, level: number) => void;
} {
  const gauge = new THREE.Group();
  gauge.name = 'gauge';
  /** A bar on the floor. The function it returns stretches it between two levels. */
  const addBar = (name: string, color: number, width: number, lift: number) => {
    const plane = new THREE.PlaneGeometry(1, width).rotateX(-Math.PI / 2);
    const bar = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ color }));
    bar.name = name;
    gauge.add(bar);
    return (from: number, to: number) => {
      bar.visible = to > from;
      bar.scale.x = Math.max(to - from, Number.EPSILON) * LENGTH;
      bar.position.set(((from + to) / 2 - 0.5) * LENGTH, lift, 0);
    };
  };
  const { safe } = CHARGE;
  addBar('safe track', 0x10161d, SAFE_WIDTH, TRACK_LIFT)(0, safe);
  addBar('red track', 0x4a0d12, RED_WIDTH, TRACK_LIFT)(safe, 1);
  const fillSafe = addBar('safe fill', 0x7ee787, SAFE_WIDTH, FILL_LIFT);
  const fillRed = addBar('red fill', 0xff3b30, RED_WIDTH, FILL_LIFT);
  const limit = LIMIT_WIDTH / LENGTH;
  addBar('limit', 0xffffff, RED_WIDTH, FILL_LIFT)(safe - limit, safe);

  return {
    gauge,
    show({ x, y, z }, level) {
      gauge.visible = level > 0;
      gauge.position.set(x, y, z - AHEAD);
      fillSafe(0, Math.min(level, safe - limit));
      fillRed(safe, level);
    },
  };
}
