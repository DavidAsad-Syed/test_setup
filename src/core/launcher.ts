import type { Ball } from './ball';
import type { Random } from './random';
import { aimShot, dropBall } from './shot';
import { LAUNCHER } from './tuning';

/**
 * A ball from the far end that bounces once on the player's side. It starts the rallies in place of
 * the bot.
 */
export function launchBall(random: Random): Ball {
  const pick = ([min, max]: readonly [number, number]) => min + random() * (max - min);
  const from = { x: pick(LAUNCHER.x), y: LAUNCHER.height, z: LAUNCHER.z };
  const target = { x: pick(LAUNCHER.targetX), z: pick(LAUNCHER.targetZ) };
  return aimShot(from, target, { speed: pick(LAUNCHER.speed), spin: 0 }) ?? dropBall(from);
}
