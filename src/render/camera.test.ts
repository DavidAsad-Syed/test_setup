import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../core/ball';
import { PLAYER_AREA, seenFrom, TABLE } from '../core/table';
import { REACH } from '../core/tuning';
import { aimCamera } from './camera';
import { createPlayer, HEAD_RADIUS, PLAYER_HEIGHT } from './player';

const { minX, maxX, minZ, maxZ } = PLAYER_AREA;
const between = (min: number, max: number) =>
  [0, 0.25, 0.5, 0.75, 1].map((t) => min + t * (max - min));
const reachable = between(minX, maxX).flatMap((x) =>
  between(minZ, maxZ).map((z) => ({ x, y: 0, z })),
);
const corners = [-1, 1].flatMap((x) =>
  [-1, 1].map((z) => new Vector3((x * TABLE.width) / 2, TABLE.height, (z * TABLE.length) / 2)),
);

function cameraFor(player: Vec3, width: number, height: number) {
  const camera = new PerspectiveCamera();
  aimCamera(camera, player, width, height);
  camera.updateMatrixWorld();
  return camera;
}

function expectInView(point: Vector3, camera: PerspectiveCamera) {
  const { x, y, z } = point.clone().project(camera);
  for (const value of [x, y, z]) expect(Math.abs(value)).toBeLessThan(1);
}

/** The corners of the box around the paddle, for a player standing at `position`. */
function paddleCorners(position: Vec3): Vector3[] {
  const { figure } = createPlayer(0xffffff);
  figure.position.copy(position);
  figure.updateMatrixWorld();
  const paddle = figure.getObjectByName('paddle');
  if (!paddle) throw new Error('The player has no paddle');
  const { min, max } = new Box3().setFromObject(paddle);
  return [min.x, max.x].flatMap((x) =>
    [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => new Vector3(x, y, z))),
  );
}

describe('R21: the camera shows the whole table from behind the player', () => {
  it.each([
    ['16:9', 1600, 900],
    ['4:3', 1200, 900],
    ['a very narrow window', 100, 900],
  ])('keeps the four corners in view from every position at %s', (_, width, height) => {
    for (const player of reachable) {
      const camera = cameraFor(player, width, height);
      for (const corner of corners) expectInView(corner, camera);
    }
  });

  it.each([
    ['16:9', 1600, 900],
    ['4:3', 1200, 900],
  ])('keeps the whole paddle in view from every position at %s', (_, width, height) => {
    for (const player of reachable) {
      const camera = cameraFor(player, width, height);
      for (const corner of paddleCorners(player)) expectInView(corner, camera);
    }
  });

  it.each([
    ['16:9', 1600, 900],
    ['4:3', 1200, 900],
  ])('R23: shows a ball about to be hit and its shadow on the floor at %s', (_, width, height) => {
    for (const player of reachable) {
      const camera = cameraFor(player, width, height);
      for (const x of [player.x - REACH.side, player.x + REACH.side]) {
        for (const y of [0, REACH.highest]) {
          expectInView(new Vector3(x, y, player.z - REACH.front), camera);
        }
      }
    }
  });

  it.each([
    ['16:9', 1600, 900],
    ['4:3', 1200, 900],
  ])('R22: shows the whole head of the bot, with room for the score above, at %s', (_, w, h) => {
    const bots = reachable.map((place) => seenFrom('bot', place));
    for (const player of reachable) {
      const camera = cameraFor(player, w, h);
      for (const { x, z } of bots) {
        for (const edge of [x - HEAD_RADIUS, x + HEAD_RADIUS]) {
          const top = new Vector3(edge, PLAYER_HEIGHT, z);
          expectInView(top, camera);
          // From -1 at the bottom to 1 at the top: a line of 6% of the height stays free.
          expect(top.project(camera).y).toBeLessThan(0.88);
        }
      }
    }
  });

  it('stays behind and above the player, whose head stays in view', () => {
    for (const player of reachable) {
      const camera = cameraFor(player, 1200, 900);
      expect(camera.position.z).toBeGreaterThan(player.z);
      expect(camera.position.y).toBeGreaterThan(PLAYER_HEIGHT);
      expectInView(new Vector3(player.x, PLAYER_HEIGHT, player.z), camera);
    }
  });

  it.each([
    [0, 0],
    [0, 900],
    [1600, 0],
  ])('gives a usable view for a window of %i x %i', (width, height) => {
    const camera = cameraFor({ x: 0, y: 0, z: minZ }, width, height);
    expect(camera.projectionMatrix.elements.every(Number.isFinite)).toBe(true);
  });
});
