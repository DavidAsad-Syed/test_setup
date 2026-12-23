import { Box3, Material, Mesh, PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createMatch, type MatchState } from '../core/step';
import { PLAYER_AREA, TABLE } from '../core/table';
import { REACH } from '../core/tuning';
import { zoneCentre } from '../core/zones';
import { aimCamera } from './camera';
import { PLAYER_HEIGHT } from './player';
import { createWorld, viewOf, type View } from './world';

const view: View = {
  player: { x: 0.4, y: 0, z: 2 },
  ball: { x: 0.2, y: 1.3, z: -0.5 },
  swinging: false,
  bot: { x: -0.5, y: 0, z: -2 },
  botSwinging: false,
  zone: null,
  charge: 0,
};

function show(change: Partial<View>) {
  const world = createWorld();
  world.update({ ...view, ...change });
  world.scene.updateMatrixWorld();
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

describe('R23: the character does not hide a ball coming at them', () => {
  const player = { x: 0, y: 0, z: PLAYER_AREA.minZ };
  const ball = { x: 0, y: TABLE.height + 0.05, z: 0.9 };

  it.each([
    ['ball', ball],
    ['shadow', { ...ball, y: TABLE.height }],
  ])('lets the %s show through the body', (_, target) => {
    const find = show({ player, ball });
    const character = find('player');
    const camera = new PerspectiveCamera();
    aimCamera(camera, player, 1600, 900);
    const towards = new Vector3().copy(target).sub(camera.position).normalize();
    const inFront = new Raycaster(camera.position, towards).intersectObject(character);

    expect(inFront.length).toBeGreaterThan(0);
    for (const { object } of inFront) {
      const material = (object as Mesh).material as Material;
      expect(material.transparent).toBe(true);
      expect(material.opacity).toBeLessThanOrEqual(0.5);
    }
  });

  it('paints the character last, over the shadow', () => {
    const find = show({ player, ball });
    expect(find('player').renderOrder).toBeGreaterThan(find('shadow').renderOrder);
  });
});

describe('the height is readable', () => {
  const boxOf = (name: string) => new Box3().setFromObject(show({})(name));

  it('has a floor at height 0 under the table and wherever the player can stand', () => {
    const { min, max } = boxOf('floor');
    expect(min.y).toBeCloseTo(0);
    expect(max.y).toBeCloseTo(0, 2);
    expect(min.x).toBeLessThan(PLAYER_AREA.minX);
    expect(max.x).toBeGreaterThan(PLAYER_AREA.maxX);
    expect(min.z).toBeLessThan(-TABLE.length / 2);
    expect(max.z).toBeGreaterThan(PLAYER_AREA.maxZ);
  });

  it('has four legs from the floor to the table top, inside its edges', () => {
    const legs = boxOf('legs');
    expect(show({})('legs').children).toHaveLength(4);
    expect(legs.min.y).toBeCloseTo(0);
    expect(legs.max.y).toBeCloseTo(boxOf('table top').min.y);
    expect(boxOf('table top').max.y).toBeCloseTo(TABLE.height);
    expect(legs.max.x).toBeLessThan(TABLE.width / 2);
    expect(legs.max.z).toBeLessThan(TABLE.length / 2);
  });
});

it('gives the player a paddle in front of them', () => {
  const paddle = new Box3().setFromObject(show({})('paddle'));
  expect(paddle.max.z).toBeLessThan(view.player.z);
});

describe('the paddle', () => {
  const paddleFor = (change: Partial<View>) => show(change)('paddle').position;
  /** A ball at the front of the reach, on the left of the player. */
  const contact = { x: view.player.x - 0.3, y: 1.2, z: view.player.z - REACH.front };
  const rest = paddleFor({});

  it('meets the ball at the point of contact, then goes back with it out of reach', () => {
    const { x, y, z } = paddleFor({ swinging: true, ball: contact });
    expect(x).toBeCloseTo(-0.3);
    expect(y).toBeCloseTo(1.2);
    expect(z).toBeCloseTo(-REACH.front);
    expect(paddleFor({ swinging: true, ball: { ...contact, z: 0 } })).toMatchObject(rest);
  });

  it('stays at rest when no stroke is played, and never leaves the reach of the player', () => {
    expect(paddleFor({ ball: contact })).toMatchObject(rest);
    const far = paddleFor({ swinging: true, ball: { ...contact, x: -5 } });
    expect(far.x).toBeCloseTo(-REACH.side);
  });
});

it('draws the player standing on the floor at their position', () => {
  const player = show({})('player');
  expect(player.position).toMatchObject(view.player);
  const box = new Box3().setFromObject(player);
  expect(box.min.y).toBeCloseTo(0);
  expect(box.max.y).toBeCloseTo(PLAYER_HEIGHT);
});

describe('the bot', () => {
  it('stands on its side and faces the player', () => {
    const bot = show({})('bot');
    expect(bot.position).toMatchObject(view.bot);
    expect(new Box3().setFromObject(bot).max.z).toBeGreaterThan(view.bot.z + 0.2);
  });

  it('meets the ball with its own paddle, not with the one of the player', () => {
    const ball = { x: view.bot.x + 0.3, y: 1.2, z: view.bot.z + REACH.front };
    const find = show({ botSwinging: true, ball });
    const paddle = find('bot').getObjectByName('paddle')?.getWorldPosition(new Vector3());
    expect(paddle?.distanceTo(new Vector3().copy(ball))).toBeCloseTo(0);
    expect(find('paddle').position).toMatchObject(show({})('paddle').position);
  });
});

describe('the view of a match', () => {
  const match = createMatch();
  const { player, bot } = match.sides;

  it('shows each side where it is, and the zone of the player only: the next aim, or else the target', () => {
    const zone = { side: 'left', depth: 'long' } as const;
    const state: MatchState = {
      ...match,
      sides: { player: { ...player, target: zone }, bot: { ...bot, target: null } },
    };
    const again = { side: 'right', depth: 'short' } as const;
    const aiming = { ...state.sides, player: { ...state.sides.player, aim: again } };
    expect(viewOf({ ...state, sides: aiming }).zone).toEqual(again);
    expect(viewOf(state)).toEqual({
      player: player.position,
      swinging: false,
      bot: bot.position,
      botSwinging: false,
      ball: match.ball.position,
      zone,
      charge: 0,
    });
  });

  it.each([
    ['player', { swinging: true, botSwinging: false }],
    ['bot', { swinging: false, botSwinging: true }],
  ] as const)('swings the paddle of the %s when it hits', (hitter, swings) => {
    const state: MatchState = { ...match, rally: { ...match.rally, hitter, serve: null } };
    expect(viewOf(state)).toMatchObject(swings);
  });
});
