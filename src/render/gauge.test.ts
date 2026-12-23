import { Box3, PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createMatch } from '../core/step';
import { PLAYER_AREA } from '../core/table';
import { CHARGE } from '../core/tuning';
import { aimCamera } from './camera';
import { createWorld, viewOf } from './world';

const match = createMatch();
const { minX, maxX, minZ, maxZ } = PLAYER_AREA;

/** The world when the player, at `position`, has a charge of `level`. */
function charged(level: number, position = match.sides.player.position) {
  const player = { ...match.sides.player, position, charge: { level, idle: 0 } };
  const { scene, update } = createWorld();
  update(viewOf({ ...match, sides: { ...match.sides, player } }));
  scene.updateMatrixWorld();
  const find = (name: string) => {
    const object = scene.getObjectByName(name);
    if (!object) throw new Error(`No object named ${name}`);
    return object;
  };
  return { scene, find, sizeOf: (name: string) => new Box3().setFromObject(find(name)) };
}

describe('R25: the gauge', () => {
  it('is drawn only when the player has a charge', () => {
    expect(charged(0).find('gauge').visible).toBe(false);
    expect(charged(0.01).find('gauge').visible).toBe(true);
  });

  it('fills up to the limit, then its red part, which is wider: not told by its colour alone', () => {
    const [low, more, red, full] = [0.2, 0.4, 0.8, 1].map((level) => charged(level));
    const end = (at: typeof low, name: string) => at?.sizeOf(name).max.x ?? NaN;
    expect(low?.find('red fill').visible).toBe(false);
    expect(end(more, 'safe fill')).toBeGreaterThan(end(low, 'safe fill'));
    expect(end(more, 'safe fill')).toBeLessThan(end(red, 'limit'));
    expect(red?.find('red fill').visible).toBe(true);
    expect(end(full, 'red fill')).toBeGreaterThan(end(red, 'red fill'));
    expect(end(full, 'red fill')).toBeCloseTo(end(full, 'red track'));
    const share = (at: typeof low, name: string) => at?.sizeOf(name).getSize(new Vector3());
    expect(share(full, 'red fill')?.z).toBeGreaterThan(1.5 * (share(full, 'safe fill')?.z ?? NaN));
    const track = charged(1).sizeOf('gauge');
    const { max } = charged(CHARGE.safe).sizeOf('limit');
    expect((max.x - track.min.x) / (track.max.x - track.min.x)).toBeCloseTo(CHARGE.safe);
  });

  const places = [minX, 0, maxX].flatMap((x) => [minZ, 2, maxZ].map((z) => ({ x, y: 0, z })));

  it.each([
    ['16:9', 1600, 900],
    ['4:3', 1200, 900],
  ])('is whole in the picture at %s, and never over the table or a ball', (_, width, height) => {
    for (const player of places) {
      const { scene, sizeOf } = charged(1, player);
      const { min, max } = sizeOf('gauge');
      const camera = new PerspectiveCamera();
      aimCamera(camera, player, width, height);
      camera.updateMatrixWorld();
      for (const x of [min.x, (min.x + max.x) / 2, max.x]) {
        for (const z of [min.z, max.z]) {
          const corner = new Vector3(x, max.y, z);
          const { x: across, y: up } = corner.clone().project(camera);
          expect(Math.abs(across)).toBeLessThan(1);
          expect(Math.abs(up)).toBeLessThan(1);
          // The table does not hide it either.
          const ray = new Raycaster(camera.position, corner.sub(camera.position).normalize());
          const top = scene.getObjectByName('table top');
          expect(top && ray.intersectObject(top)).toEqual([]);
        }
      }
      // On the floor, under everything that is played, and under the shadow of the ball.
      expect(max.y).toBeLessThan(0.004);
    }
  });
});
