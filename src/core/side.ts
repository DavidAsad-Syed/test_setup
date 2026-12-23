import type { Side, Vec3 } from './ball';
import { nextCharge, NO_CHARGE, type Charge } from './charge';
import type { PlayerInput, Stroke } from './input';
import { PLAYER_AREA, seenFrom, START_POSITION } from './table';
import { PLAYER_SPEED, RECOVERY_TIME } from './tuning';
import { CENTRE, type Zone } from './zones';

export type Action =
  | { type: 'ready' }
  | { type: 'preparing'; stroke: Stroke }
  /** `next` is the stroke asked for meanwhile: it is prepared at the end. */
  | { type: 'recovering'; timeLeft: number; next: Stroke | null };

export type SideState = Readonly<{
  /** Where the feet are. */
  position: Vec3;
  action: Action;
  /** It no longer changes once a stroke is chosen, so it is the power of that stroke. */
  charge: Charge;
  /** The zone chosen for the next stroke, kept until that stroke is played (R10). */
  aim: Zone | null;
  /** The target of the ball it sent, until the other side hits it or the rally is over. */
  target: Zone | null;
}>;

export const READY: Action = { type: 'ready' };

/** A side after `dt` seconds: it walks, and prepares a stroke or recovers meanwhile (R9). */
export function moveSide(side: Side, state: SideState, input: PlayerInput, dt: number): SideState {
  const action = nextAction(state.action, input.stroke, dt);
  const chosen =
    state.action.type === 'preparing' || (state.action.type === 'recovering' && state.action.next);
  return {
    ...state,
    position: seenFrom(side, walk(seenFrom(side, state.position), input.move, dt)),
    action,
    charge: chosen ? state.charge : nextCharge(state.charge, input.charge, dt),
    aim: input.aim ?? state.aim ?? (action.type === 'preparing' ? CENTRE : null),
  };
}

function nextAction(action: Action, asked: Stroke | null, dt: number): Action {
  if (action.type === 'preparing') return action;
  let stroke = asked;
  if (action.type === 'recovering') {
    stroke = action.next ?? asked;
    const timeLeft = action.timeLeft - dt;
    if (timeLeft > 0) return { ...action, timeLeft, next: stroke };
  }
  return stroke ? { type: 'preparing', stroke } : READY;
}

/**
 * A side when the rally ends: a stroke still prepared is a swing in the air, which uses its aim (R9). The
 * charge is lost in any case (R25).
 */
export function endRally(side: SideState): SideState {
  const state = { ...side, charge: NO_CHARGE, target: null };
  if (state.action.type !== 'preparing') return state;
  const action: Action = { type: 'recovering', timeLeft: RECOVERY_TIME, next: null };
  return { ...state, action, aim: null };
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
