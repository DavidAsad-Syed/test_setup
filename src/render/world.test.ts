import { Box3 } from 'three';
import { describe, expect, it } from 'vitest';
import { TABLE } from '../core/table';
import { zoneCentre } from '../core/zones';
import { PLAYER_HEIGHT } from './player';
import { createWorld, type View } from './world';

const view: View = {
  player: { x: 0.4, y: 0, z: 2 },
  ball: { x: 0.2, y: 1.3, z: -0.5 },
  zone: null,
};

function show(change: Partial<View>) {
  const world = createWorld();
  world.update({ ...view, ...change });
  return (name: string) => {
    const object = world.scene.getObjectByName(name);
    if (!object) throw new Error(`No object named ${name}`);
    return object;
  };
}

describe('R23: reading the depth of the ball', () => {
  it('draws the ball where it is and its shadow straight below, on the table', () => {
    const find = show({});
    expect(find('ball').position).toMatchObject(view.ball);
    expect(find('shadow').position).toMatchObject({ x: view.ball.x, z: view.ball.z });
    expect(find('shadow').position.y).toBeCloseTo(TABLE.height, 2);
  });

  it('draws the shadow on the floor when the ball is outside the table', () => {
    const find = show({ ball: { x: 1.5, y: 1, z: 2 } });
    expect(find('shadow').position).toMatchObject({ x: 1.5, z: 2 });
    expect(find('shadow').position.y).toBeCloseTo(0, 2);
  });

  it('highlights the aimed zone on the table', () => {
    const zone = { side: 'left', depth: 'long' } as const;
    const find = show({ zone });
    expect(find('zone').visible).toBe(true);
    expect(find('zone').position).toMatchObject(zoneCentre(zone));
    expect(find('zone').position.y).toBeCloseTo(TABLE.height, 2);
  });

  it('paints the zone before the shadow, which stays visible on it', () => {
    const find = show({ zone: { side: 'left', depth: 'long' } });
    expect(find('zone').renderOrder).toBeLessThan(find('shadow').renderOrder);
  });

  it('highlights nothing when no zone is aimed', () => {
    expect(show({ zone: null })('zone').visible).toBe(false);
  });
});

it('draws the player standing on the floor at their position', () => {
  const player = show({})('player');
  expect(player.position).toMatchObject(view.player);
  const box = new Box3().setFromObject(player);
  expect(box.min.y).toBeCloseTo(0);
  expect(box.max.y).toBeCloseTo(PLAYER_HEIGHT);
});
