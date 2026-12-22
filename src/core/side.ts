import type { Side, Vec3 } from './ball';
import type { PlayerInput, Stroke } from './input';
import { PLAYER_AREA, seenFrom, START_POSITION } from './table';
import { PLAYER_SPEED, PREPARATION_TIME, RECOVERY_TIME } from './tuning';
import type { Zone } from './zones';

export type Action =
  | { type: 'ready' }
  | { type: 'preparing'; stroke: Stroke; timeLeft: number }
  | { type: 'recovering'; timeLeft: number };

export type SideState = Readonly<{
  /** Where the feet are. */
  position: Vec3;
  action: Action;
  /**
   * The zone this side aims at while it holds the serve or prepares a stroke, then the target of its
   * ball until the other side hits it or the rally is over.
   */
  target: Zone | null;
}>;

export const READY: Action = { type: 'ready' };

/** A side after `dt` seconds: it walks, prepares a stroke or recovers. */
export function moveSide(side: Side, state: SideState, input: PlayerInput, dt: number): SideState {
  let action = afterTime(state.action, dt);
  if (action.type === 'ready' && input.stroke) {
    action = { type: 'preparing', stroke: input.stroke, timeLeft: PREPARATION_TIME };
  }
  if (action.type === 'preparing') return { ...state, action, target: input.aim };
  const swungInTheAir = state.action.type === 'preparing';
  return {
    position: seenFrom(side, walk(seenFrom(side, state.position), input.move, dt)),
    action,
    target: swungInTheAir ? null : state.target,
  };
}

function afterTime(action: Action, dt: number): Action {
  if (action.type === 'ready') return action;
  const timeLeft = action.timeLeft - dt;
  if (timeLeft > 0) return { ...action, timeLeft };
  return action.type === 'preparing' ? { type: 'recovering', timeLeft: RECOVERY_TIME } : READY;
}

/** `position` is as the side that walks sees it, like `move`. */
function walk({ x, y, z }: Vec3, move: PlayerInput['move'], dt: number): Vec3 {
  // Not faster in diagonal.
  const distance = (PLAYER_SPEED * dt) / Math.max(1, Math.hypot(move.x, move.z));
  const { minX, maxX, minZ, maxZ } = PLAYER_AREA;
  return {
    x: Math.min(Math.max(x + move.x * distance, minX), maxX),
    y,
    z: Math.min(Math.max(z + move.z * distance, minZ), maxZ),
  };
}

/** One step of the walk to the start position, both as the side that walks sees them. */
export function walkToStart({ x, y, z }: Vec3, dt: number): Vec3 {
  const across = START_POSITION.x - x;
  const along = START_POSITION.z - z;
  const share = (PLAYER_SPEED * dt) / Math.hypot(across, along);
  // In place, the distance is 0 and the share is infinite.
  return share < 1 ? { x: x + across * share, y, z: z + along * share } : START_POSITION;
}
