import * as THREE from 'three';
import { BALL_RADIUS, type Vec3 } from '../core/ball';
import { isSwinging, type MatchState } from '../core/step';
import { seenFrom, surfaceBelow, TABLE } from '../core/table';
import { type Zone, ZONE_SIZE, zoneCentre } from '../core/zones';
import { createGauge } from './gauge';
import { createPlayer } from './player';

/** What one frame shows. Positions are in metres, with the origin of `TABLE`. */
export interface View {
  /** Where the player stands: y is the height of their feet. */
  player: Vec3;
  /** Whether the player's paddle goes for the ball. */
  swinging: boolean;
  /** The same for the bot, which faces the player. */
  bot: Vec3;
  botSwinging: boolean;
  ball: Vec3;
  /** The aimed zone, or null when there is none. */
  zone: Zone | null;
  /** How full the gauge of the player is, from 0 to 1. */
  charge: number;
}

const TOP_THICKNESS = 0.03;
const LEG_SIZE = 0.06;
/** Flat marks are lifted a little, in this order, so that they do not flicker on the surface. */
const FLOOR_LINE_LIFT = 0.001;
const ZONE_LIFT = 0.002;
const SHADOW_LIFT = 0.004;

/** What a frame shows of `state`: the zone is the one the player aims at, or else the target of their ball. */
export function viewOf(state: MatchState): View {
  const { player, bot } = state.sides;
  return {
    player: player.position,
    swinging: isSwinging(state, 'player'),
    bot: bot.position,
    botSwinging: isSwinging(state, 'bot'),
    ball: state.ball.position,
    zone: player.aim ?? player.target,
    charge: player.charge.level,
  };
}

/** Everything that is drawn, without the renderer: it can be tested without a browser. */
export function createWorld(): { scene: THREE.Scene; update: (view: View) => void } {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x16202b);
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.position.set(2, 5, 3);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 2), sun);
  scene.add(createFloor(), createTable());

  const { figure: player, swingAt } = createPlayer(0xf2f4f7);
  player.name = 'player';
  // Painted after the ball's shadow, which must show through the body.
  player.renderOrder = 1;
  const { figure: bot, swingAt: botSwingAt } = createPlayer(0xff8c42);
  bot.name = 'bot';
  bot.rotation.y = Math.PI;
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(BALL_RADIUS),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x666666 }),
  );
  ball.name = 'ball';
  const shadow = createMark(new THREE.CircleGeometry(BALL_RADIUS * 1.3), 0x000000, 0.6);
  shadow.name = 'shadow';
  const zone = createMark(
    new THREE.PlaneGeometry(ZONE_SIZE.width, ZONE_SIZE.length),
    0xffd23f,
    0.9,
  );
  zone.name = 'zone';
  // See-through shapes are sorted by distance: without this the zone can cover the shadow.
  zone.renderOrder = -1;
  const { gauge, show: showGauge } = createGauge();
  scene.add(player, bot, ball, shadow, zone, gauge);

  return {
    scene,
    update(view) {
      player.position.copy(view.player);
      ball.position.copy(view.ball);
      swingAt(view.swinging ? ball.position.clone().sub(player.position) : null);
      bot.position.copy(view.bot);
      const fromBot = seenFrom('bot', ball.position.clone().sub(bot.position));
      botSwingAt(view.botSwinging ? new THREE.Vector3().copy(fromBot) : null);
      shadow.position.set(view.ball.x, surfaceBelow(view.ball) + SHADOW_LIFT, view.ball.z);
      showGauge(view.player, view.charge);
      zone.visible = view.zone !== null;
      if (view.zone) {
        const { x, z } = zoneCentre(view.zone);
        zone.position.set(x, TABLE.height + ZONE_LIFT, z);
      }
    },
  };
}

/** A flat, see-through shape lying on a surface. */
function createMark(geometry: THREE.BufferGeometry, color: number, opacity: number): THREE.Mesh {
  geometry.rotateX(-Math.PI / 2);
  return new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
  );
}

function createFloor(): THREE.Group {
  const size = 30;
  const floor = new THREE.Group();
  floor.name = 'floor';
  floor.add(
    new THREE.Mesh(
      new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x5a3a33 }),
    ),
  );
  // One line per metre gives the scale. Thin strips, because the software renderer of the tests
  // does not draw a GridHelper line that starts behind the camera.
  const across = new THREE.PlaneGeometry(size, 0.02).rotateX(-Math.PI / 2);
  const along = new THREE.PlaneGeometry(0.02, size).rotateX(-Math.PI / 2);
  const paint = new THREE.MeshStandardMaterial({ color: 0x7d564a });
  for (let metre = -size / 2; metre <= size / 2; metre++) {
    const row = new THREE.Mesh(across, paint);
    row.position.set(0, FLOOR_LINE_LIFT, metre);
    const column = new THREE.Mesh(along, paint);
    column.position.set(metre, FLOOR_LINE_LIFT, 0);
    floor.add(row, column);
  }
  return floor;
}

function createTable(): THREE.Group {
  const top = new THREE.Mesh(
    new THREE.BoxGeometry(TABLE.width, TOP_THICKNESS, TABLE.length),
    new THREE.MeshStandardMaterial({ color: 0x1f5fa8 }),
  );
  top.name = 'table top';
  top.position.y = TABLE.height - TOP_THICKNESS / 2;

  const net = new THREE.Mesh(
    new THREE.BoxGeometry(TABLE.width, TABLE.netHeight, 0.01),
    new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 }),
  );
  net.position.y = TABLE.height + TABLE.netHeight / 2;

  const legs = new THREE.Group();
  legs.name = 'legs';
  const legHeight = TABLE.height - TOP_THICKNESS;
  const leg = new THREE.BoxGeometry(LEG_SIZE, legHeight, LEG_SIZE);
  const metal = new THREE.MeshStandardMaterial({ color: 0x9aa5b1 });
  for (const x of [-0.6, 0.6]) {
    for (const z of [-1.1, 1.1]) {
      const mesh = new THREE.Mesh(leg, metal);
      mesh.position.set(x, legHeight / 2, z);
      legs.add(mesh);
    }
  }
  return new THREE.Group().add(top, net, legs);
}
