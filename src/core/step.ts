import { opponent, stepBall, type Ball, type Side } from './ball';
import { NO_CHARGE, powerOf } from './charge';
import { IDLE, type Inputs } from './input';
import { afterEvent, shotBy, type Rally, type Serve, type Shot } from './rally';
import type { Random } from './random';
import { addPoint, newSet, serverOf, winnerOf, type Score } from './score';
import { ballInHand, drawBotServe, strikeServe } from './serve';
import { endRally, moveSide, READY, walkToStart, type SideState } from './side';
import { strike, withinReach } from './stroke';
import { seenFrom, START_POSITION } from './table';
import { BOT_SERVE, NEXT_SERVE_DELAY, POWER } from './tuning';
import { CENTRE } from './zones';

export type MatchState = Readonly<{
  sides: Readonly<Record<Side, SideState>>;
  ball: Ball;
  rally: Rally;
  /** It also gives the server and the winner: no rally starts once there is one. */
  score: Score;
}>;

/** Whether `side` is hitting the ball, just did, or is about to. */
export function isSwinging({ sides, rally }: MatchState, side: Side): boolean {
  if (rally.end || rally.serve?.type === 'held') return false;
  if (rally.hitter === side) return !rally.bounced;
  return rally.bounced && sides[side].action.type === 'preparing';
}

/** A set that starts at `score`: the first server holds the ball. */
export function createMatch(score = newSet()): MatchState {
  const start = (side: Side): SideState => ({
    position: seenFrom(side, START_POSITION),
    action: READY,
    charge: NO_CHARGE,
    aim: null,
    target: null,
  });
  return startRally({ player: start('player'), bot: start('bot') }, score);
}

/**
 * Gives the ball to the server, whose stroke prepared before does not count, or it would serve at once
 * (R15). The other side keeps its own, to return the serve (R9).
 */
function startRally(before: MatchState['sides'], score: Score): MatchState {
  const server = serverOf(score);
  const sides = { ...before, [server]: { ...before[server], action: READY } };
  const ball = turned(server, ballInHand(seenFrom(server, sides[server].position)));
  return { sides, ball, rally: shotBy(server, null, { type: 'held', time: 0 }), score };
}

/** The state after `dt` seconds. */
export function step(before: MatchState, inputs: Inputs, dt: number, random: Random): MatchState {
  const pauseIsOver = (before.rally.end?.age ?? 0) >= NEXT_SERVE_DELAY;
  const startsRally = pauseIsOver && !winnerOf(before.score);
  const state = startsRally ? startRally(before.sides, before.score) : before;
  const { serve } = state.rally;
  if (serve?.type === 'held') return holdServe(state, serve.time + dt, inputs, dt, random);
  const { sides, ball, rally, score } = moveBall(state, dt);
  const moved = {
    player: moveSide('player', sides.player, inputs.player, dt),
    bot: moveSide('bot', sides.bot, inputs.bot, dt),
  };
  return hitWhenPossible({ sides: moved, ball, rally, score });
}

/**
 * R15: the server goes back to the start position with the ball in hand, and serves from there with the
 * first stroke asked for, without any charge. The bot's serve is drawn here, whatever its input.
 */
function holdServe(
  state: MatchState,
  time: number,
  inputs: Inputs,
  dt: number,
  random: Random,
): MatchState {
  const side = state.rally.hitter;
  const receiver = opponent(side);
  let input = inputs[side];
  if (side === 'bot') input = time < BOT_SERVE.delay ? IDLE : drawBotServe(random);

  const from = seenFrom(side, state.sides[side].position);
  const position = walkToStart(from, dt);
  const moved = moveSide(side, state.sides[side], { ...input, charge: 'empty' }, dt);
  const { action } = moved;
  const aim = moved.aim ?? CENTRE;
  const server = { ...moved, position: seenFrom(side, position), aim };
  const held = ballInHand(position);
  const waiting: MatchState = {
    ...state,
    sides: {
      ...state.sides,
      [side]: server,
      [receiver]: moveSide(receiver, state.sides[receiver], inputs[receiver], dt),
    },
    ball: turned(side, held),
    rally: shotBy(side, null, { type: 'held', time }),
  };
  const inPlace = position.x === START_POSITION.x && position.z === START_POSITION.z;
  if (action.type !== 'preparing' || !inPlace) return waiting;
  const shot = { stroke: action.stroke, power: POWER.neutral };
  const sent = strikeServe(held.position, shot.stroke, aim);
  return send(waiting, side, sent, shot, { type: 'struck' });
}

/** Moves the ball, and gives the point when the rally ends. */
function moveBall(state: MatchState, dt: number): MatchState {
  const { sides, rally, score } = state;
  if (rally.end) {
    const age = rally.end.age + dt;
    const { ball } = stepBall(state.ball, dt);
    return { sides, ball, rally: { ...rally, end: { ...rally.end, age } }, score };
  }
  const { ball, events } = stepBall(state.ball, dt);
  const next = events.reduce((before, event) => afterEvent(before, event, ball), rally);
  if (!next.end) return { sides, ball, rally: next, score };
  const { loser } = next.end;
  return {
    sides: { player: endRally(sides.player), bot: endRally(sides.bot) },
    ball,
    rally: next,
    score: loser ? addPoint(score, opponent(loser)) : score,
  };
}

/** R7, R9: a prepared stroke hits the ball once it has bounced on its side and is in reach. */
function hitWhenPossible(state: MatchState): MatchState {
  const { sides, rally } = state;
  const side = opponent(rally.hitter);
  const { position, action, charge, aim } = sides[side];
  const contact = seenFrom(side, state.ball.position);
  const canHit =
    action.type === 'preparing' &&
    aim &&
    rally.bounced &&
    !rally.end &&
    withinReach(seenFrom(side, position), contact);
  if (!canHit) return state;

  const shot = { stroke: action.stroke, power: powerOf(charge) };
  return send(state, side, strike(contact, shot.stroke, aim, shot.power), shot);
}

/** `side` sends the ball: `sent` is as that side sees it. */
function send(
  state: MatchState,
  side: Side,
  sent: Ball,
  shot: Shot,
  serve: Serve | null = null,
): MatchState {
  const { sides } = state;
  const receiver = opponent(side);
  return {
    ...state,
    sides: {
      ...sides,
      // The aim is used (R10): it becomes the target of the ball, which leaves the one of the other side.
      [side]: {
        ...sides[side],
        action: READY,
        charge: NO_CHARGE,
        aim: null,
        target: sides[side].aim,
      },
      [receiver]: { ...sides[receiver], target: null },
    },
    ball: turned(side, sent),
    rally: shotBy(side, shot, serve),
  };
}

/** A ball as `side` sees it, or back in the coordinates of the table. */
export const turned = (side: Side, { position, velocity, spin }: Ball): Ball => ({
  position: seenFrom(side, position),
  velocity: seenFrom(side, velocity),
  spin: seenFrom(side, spin),
});
