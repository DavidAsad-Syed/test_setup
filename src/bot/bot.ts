import { stepBall, type Vec3 } from '../core/ball';
import { STEP } from '../core/clock';
import { IDLE, type PlayerInput, type Stroke } from '../core/input';
import type { Random } from '../core/random';
import type { MatchState } from '../core/step';
import { withinReach } from '../core/stroke';
import { PLAYER_AREA, seenFrom, START_POSITION } from '../core/table';
import { PLAYER_SPEED } from '../core/tuning';
import { ZONES } from '../core/zones';
import {
  COMFORTABLE_FRONT,
  COMFORTABLE_SIDE,
  LONGEST_LOOK,
  PREPARE_AHEAD,
  PREPARE_RUNNING,
  type Level,
} from './tuning';

// Every position here is as the bot sees it: `seenFrom` turns the coordinates of the table.

/** Where the ball is `time` seconds after it started to come. */
type Point = Readonly<{ time: number; position: Vec3 }>;

/** What the bot decides, once, for a ball that comes. */
type Plan = Readonly<{
  /** Where it thinks that it can hit the ball. */
  path: readonly Point[];
  /** Where it goes to hit it. */
  spot: Vec3;
  stroke: Stroke;
  aim: PlayerInput['aim'];
}>;

/** A bot for one match. The function it returns gives its input for a step of `dt` seconds. */
export function createBot(
  level: Level,
): (state: MatchState, dt: number, random: Random) => PlayerInput {
  /** Time since the ball started to come, or null when it does not come. */
  let elapsed: number | null = null;
  let plan: Plan | null = null;
  /** Part of a step that a slow level has not walked yet. */
  let stride = 0;

  return (state, dt, random) => {
    const feet = seenFrom('bot', state.sides.bot.position);
    // Only the flight counts, so a serve is a ball like any other.
    if (state.rally.end || seenFrom('bot', state.ball.velocity).z <= 0) {
      elapsed = null;
      plan = null;
    } else {
      elapsed = elapsed === null ? 0 : elapsed + dt;
      if (elapsed >= level.reactionTime) plan ??= makePlan(level, state, feet, elapsed, random);
    }

    stride += level.speed;
    const walks = stride >= 1;
    if (walks) stride -= 1;
    const way = towards(feet, plan?.spot ?? START_POSITION, dt);
    const move = walks ? way : IDLE.move;
    if (!plan || elapsed === null) return { ...IDLE, move };
    const now = elapsed;
    const arrived = way.x === 0 && way.z === 0;
    const ahead = arrived ? PREPARE_AHEAD : PREPARE_RUNNING;
    const soon = plan.path.some(
      ({ time, position }) => time >= now && time <= now + ahead && withinReach(feet, position),
    );
    return { move, aim: plan.aim, stroke: soon ? plan.stroke : null };
  };
}

function makePlan(level: Level, state: MatchState, feet: Vec3, now: number, random: Random): Plan {
  const error = (2 * random() - 1) * level.aimingError;
  const path = followBall(state, now).map(({ time, position }) => ({
    time,
    position: { ...position, x: position.x + error },
  }));
  return {
    path,
    spot: chooseSpot(path, feet, now, PLAYER_SPEED * level.speed),
    stroke: pickStroke(level.strokes, random),
    aim: ZONES[Math.floor(random() * ZONES.length)] ?? IDLE.aim,
  };
}

/** The flight of the ball while the bot may hit it: from its bounce on this side to the next one. */
function followBall({ ball, rally }: MatchState, now: number): Point[] {
  const path: Point[] = [];
  let { bounced } = rally;
  for (let ahead = STEP; ahead < LONGEST_LOOK; ahead += STEP) {
    const next = stepBall(ball, STEP);
    ball = next.ball;
    for (const event of next.events) {
      const onThisSide = event.type === 'bounce' && event.side === 'bot';
      if (event.type === 'floor' || (onThisSide && bounced)) return path;
      bounced ||= onThisSide;
    }
    if (bounced) path.push({ time: now + ahead, position: seenFrom('bot', ball.position) });
  }
  return path;
}

/**
 * The closest place where the bot can be in time for the ball. If it is late everywhere, the place
 * where it is the least late. If the ball never comes in reach, as close as it can get.
 */
function chooseSpot(path: readonly Point[], feet: Vec3, now: number, speed: number): Vec3 {
  const { minX, maxX, minZ, maxZ } = PLAYER_AREA;
  const places = path.map(({ time, position: { x, y, z } }) => {
    const spot = {
      x: clamp(clamp(feet.x, x - COMFORTABLE_SIDE, x + COMFORTABLE_SIDE), minX, maxX),
      y: feet.y,
      z: clamp(z + COMFORTABLE_FRONT, minZ, maxZ),
    };
    const walk = walkTime(feet, spot, speed);
    const late = Math.max(walk - (time - now), 0);
    return { spot, walk, late, inReach: withinReach(spot, { x, y, z }) };
  });
  const [best] = places
    .filter(({ inReach }) => inReach)
    .toSorted((a, b) => a.late - b.late || a.walk - b.walk);
  return (best ?? places.at(-1))?.spot ?? START_POSITION;
}

/** It walks in diagonal first, then straight: `move` has no other direction. */
function walkTime(from: Vec3, to: Vec3, speed: number): number {
  const x = Math.abs(to.x - from.x);
  const z = Math.abs(to.z - from.z);
  return (Math.max(x, z) + (Math.SQRT2 - 1) * Math.min(x, z)) / speed;
}

/** Stops less than one step away from the place, so that it never goes back and forth around it. */
function towards(from: Vec3, to: Vec3, dt: number): PlayerInput['move'] {
  const direction = (distance: number) =>
    Math.abs(distance) < PLAYER_SPEED * dt ? 0 : distance > 0 ? 1 : -1;
  return { x: direction(to.x - from.x), z: direction(to.z - from.z) };
}

function pickStroke(weights: Level['strokes'], random: Random): Stroke {
  const { drive, topspin, slice } = weights;
  const pick = random() * (drive + topspin + slice);
  if (pick < drive) return 'drive';
  return pick < drive + topspin ? 'topspin' : 'slice';
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
