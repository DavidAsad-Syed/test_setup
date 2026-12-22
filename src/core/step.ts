import { stepBall, type Ball, type BallEvent, type Vec3 } from './ball';
import type { PlayerInput, Stroke } from './input';
import { launchBall } from './launcher';
import type { Random } from './random';
import { strike, withinReach } from './stroke';
import { PLAYER_AREA } from './table';
import { NEXT_BALL_DELAY, PLAYER_SPEED, PREPARATION_TIME, RECOVERY_TIME } from './tuning';
import type { Zone } from './zones';

export type Action =
  | { type: 'ready' }
  | { type: 'preparing'; stroke: Stroke; timeLeft: number }
  | { type: 'recovering'; timeLeft: number };

/**
 * Where the ball is in its life: `incoming` until it bounces on the player's side, `playable` until it
 * is hit, `returned` until it bounces on the far side, `landed` until it touches anything else.
 */
export type BallPhase =
  { type: 'incoming' | 'playable' | 'returned' | 'landed' } | { type: 'over'; timeLeft: number };

export type MatchState = Readonly<{
  /** `position` is where the feet are. */
  player: Readonly<{ position: Vec3; action: Action }>;
  ball: Ball;
  phase: BallPhase;
  /** The aimed zone while a stroke is prepared, then the target of the ball until it is over. */
  target: Zone | null;
}>;

const READY: Action = { type: 'ready' };

/** Whether the player is hitting the ball, just did, or is about to. */
export function isSwinging({ player, phase }: MatchState): boolean {
  if (phase.type === 'playable') return player.action.type === 'preparing';
  return phase.type === 'returned';
}

export function createMatch(random: Random): MatchState {
  return {
    player: { position: { x: 0, y: 0, z: 2 }, action: READY },
    ball: launchBall(random),
    phase: { type: 'incoming' },
    target: null,
  };
}

/** The state after `dt` seconds. */
export function step(
  state: MatchState,
  input: PlayerInput,
  dt: number,
  random: Random,
): MatchState {
  return hitWhenPossible(movePlayer(moveBall(state, dt, random), input, dt), input);
}

function movePlayer(state: MatchState, input: PlayerInput, dt: number): MatchState {
  const { position } = state.player;
  let action = afterTime(state.player.action, dt);
  if (action.type === 'ready' && input.stroke) {
    action = { type: 'preparing', stroke: input.stroke, timeLeft: PREPARATION_TIME };
  }
  if (action.type === 'preparing') {
    return { ...state, player: { position, action }, target: input.aim };
  }
  const swungInTheAir = state.player.action.type === 'preparing';
  return {
    ...state,
    player: { position: walk(position, input.move, dt), action },
    target: swungInTheAir ? null : state.target,
  };
}

function afterTime(action: Action, dt: number): Action {
  if (action.type === 'ready') return action;
  const timeLeft = action.timeLeft - dt;
  if (timeLeft > 0) return { ...action, timeLeft };
  return action.type === 'preparing' ? { type: 'recovering', timeLeft: RECOVERY_TIME } : READY;
}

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

function moveBall(state: MatchState, dt: number, random: Random): MatchState {
  if (state.phase.type === 'over') {
    const timeLeft = state.phase.timeLeft - dt;
    if (timeLeft <= 0) return { ...state, ball: launchBall(random), phase: { type: 'incoming' } };
    return { ...state, ball: stepBall(state.ball, dt).ball, phase: { type: 'over', timeLeft } };
  }
  const { ball, events } = stepBall(state.ball, dt);
  const phase = events.reduce(afterEvent, state.phase);
  return { ...state, ball, phase, target: phase.type === 'over' ? null : state.target };
}

function afterEvent(phase: BallPhase, event: BallEvent): BallPhase {
  if (event.type === 'net' || phase.type === 'over') return phase;
  if (event.type === 'bounce') {
    if (phase.type === 'incoming' && event.side === 'player') return { type: 'playable' };
    if (phase.type === 'returned' && event.side === 'bot') return { type: 'landed' };
  }
  return { type: 'over', timeLeft: NEXT_BALL_DELAY };
}

/** R7, R9: a prepared stroke hits the ball once it has bounced on the player's side and is in reach. */
function hitWhenPossible(state: MatchState, { aim }: PlayerInput): MatchState {
  const { position, action } = state.player;
  const canHit =
    action.type === 'preparing' &&
    state.phase.type === 'playable' &&
    withinReach(position, state.ball.position);
  if (!canHit) return state;
  return {
    ...state,
    player: { position, action: READY },
    ball: strike(state.ball.position, action.stroke, aim),
    phase: { type: 'returned' },
  };
}
