import { opponent, stepBall, type Ball, type BallEvent, type Side, type Vec3 } from './ball';
import type { Inputs, PlayerInput, Stroke } from './input';
import { launchBall } from './launcher';
import type { Random } from './random';
import { strike, withinReach } from './stroke';
import { PLAYER_AREA, seenFrom, START_POSITION } from './table';
import { NEXT_BALL_DELAY, PLAYER_SPEED, PREPARATION_TIME, RECOVERY_TIME } from './tuning';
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
   * The zone this side aims at while it prepares a stroke, then the target of its ball until the other
   * side hits it or the rally is over.
   */
  target: Zone | null;
}>;

/** Who lost the rally and why (R6). `timeLeft` is the pause before the next ball. */
export type RallyEnd = Readonly<{
  loser: Side;
  reason: 'net' | 'out' | 'double bounce' | 'missed';
  timeLeft: number;
}>;

export type Rally = Readonly<{
  /** The side that sent the ball. The launcher sends it for the bot. */
  hitter: Side;
  /** Whether that shot has bounced on the other side, which can then hit it. */
  bounced: boolean;
  /** Whether that shot touched the net before it bounced there. */
  netTouched: boolean;
  /** Null while the ball is in play. */
  end: RallyEnd | null;
}>;

export type MatchState = Readonly<{
  sides: Readonly<Record<Side, SideState>>;
  ball: Ball;
  rally: Rally;
}>;

const READY: Action = { type: 'ready' };

/** Whether `side` is hitting the ball, just did, or is about to. */
export function isSwinging({ sides, rally }: MatchState, side: Side): boolean {
  if (rally.end) return false;
  if (rally.hitter === side) return !rally.bounced;
  return rally.bounced && sides[side].action.type === 'preparing';
}

export function createMatch(random: Random): MatchState {
  const start = (side: Side): SideState => ({
    position: seenFrom(side, START_POSITION),
    action: READY,
    target: null,
  });
  return {
    sides: { player: start('player'), bot: start('bot') },
    ball: launchBall(random),
    rally: shotBy('bot'),
  };
}

/** The state after `dt` seconds. */
export function step(state: MatchState, inputs: Inputs, dt: number, random: Random): MatchState {
  const { sides, ball, rally } = moveBall(state, dt, random);
  const moved = {
    player: moveSide('player', sides.player, inputs.player, dt),
    bot: moveSide('bot', sides.bot, inputs.bot, dt),
  };
  return hitWhenPossible({ sides: moved, ball, rally }, inputs);
}

function moveSide(side: Side, state: SideState, input: PlayerInput, dt: number): SideState {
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

function moveBall(state: MatchState, dt: number, random: Random): MatchState {
  const { sides, rally } = state;
  if (rally.end) {
    const timeLeft = rally.end.timeLeft - dt;
    if (timeLeft <= 0) return { sides, ball: launchBall(random), rally: shotBy('bot') };
    const ball = stepBall(state.ball, dt).ball;
    return { sides, ball, rally: { ...rally, end: { ...rally.end, timeLeft } } };
  }
  const { ball, events } = stepBall(state.ball, dt);
  const next = events.reduce((before, event) => afterEvent(before, event, ball), rally);
  if (!next.end) return { sides, ball, rally: next };
  const player = { ...sides.player, target: null };
  return { sides: { player, bot: { ...sides.bot, target: null } }, ball, rally: next };
}

const shotBy = (hitter: Side): Rally => ({
  hitter,
  bounced: false,
  netTouched: false,
  end: null,
});

/** `ball` is the ball after the event. */
function afterEvent(rally: Rally, event: BallEvent, ball: Ball): Rally {
  if (rally.end) return rally;
  const { hitter, bounced } = rally;
  if (event.type === 'net') return bounced ? rally : { ...rally, netTouched: true };
  const onReceiverSide = event.type === 'bounce' && event.side !== hitter;
  if (onReceiverSide && !bounced) return { ...rally, bounced: true };

  const end = (loser: Side, reason: RallyEnd['reason']): Rally => ({
    ...rally,
    end: { loser, reason, timeLeft: NEXT_BALL_DELAY },
  });
  if (bounced) return end(opponent(hitter), onReceiverSide ? 'double bounce' : 'missed');
  // A ball that clips the net, crosses it and lands too far is out.
  const crossed = seenFrom(hitter, ball.position).z < 0;
  return end(hitter, rally.netTouched && !crossed ? 'net' : 'out');
}

/** R7, R9: a prepared stroke hits the ball once it has bounced on its side and is in reach. */
function hitWhenPossible(state: MatchState, inputs: Inputs): MatchState {
  const { sides, rally } = state;
  const side = opponent(rally.hitter);
  const { position, action } = sides[side];
  const contact = seenFrom(side, state.ball.position);
  const canHit =
    action.type === 'preparing' &&
    rally.bounced &&
    !rally.end &&
    withinReach(seenFrom(side, position), contact);
  if (!canHit) return state;

  const sent = strike(contact, action.stroke, inputs[side].aim);
  const other = sides[rally.hitter];
  // The ball no longer goes to the target of the other side, which can already aim its next stroke.
  const otherTarget = other.action.type === 'preparing' ? other.target : null;
  return {
    sides: {
      ...sides,
      [side]: { ...sides[side], action: READY },
      [rally.hitter]: { ...other, target: otherTarget },
    },
    ball: {
      position: seenFrom(side, sent.position),
      velocity: seenFrom(side, sent.velocity),
      spin: seenFrom(side, sent.spin),
    },
    rally: shotBy(side),
  };
}
