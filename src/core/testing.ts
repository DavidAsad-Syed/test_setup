import { opponent, stepBall, type Ball, type Side, type Vec3 } from './ball';
import { STEP } from './clock';
import { turned, type MatchState } from './step';
import { withinReach } from './stroke';
import { PLAYER_AREA, seenFrom } from './table';
import { REACH } from './tuning';

// Helpers for the tests only.

/** Less than the reach, so that rounding never decides. */
const MARGIN = 0.01;

/**
 * Whether `side`, whose feet are at `feet` as it sees itself, can hit a ball that comes to it when it
 * walks at once to the best place. With a speed of 0 it stands still; with an infinite one, it tells
 * whether the ball can be hit from anywhere in the area.
 */
export function canReach(side: Side, feet: Vec3, speed: number, ball: Ball): boolean {
  const { minX, maxX, minZ, maxZ } = PLAYER_AREA;
  const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
  const across = REACH.side - MARGIN;
  let bounced = false;
  for (let time = STEP; time < 3; time += STEP) {
    const next = stepBall(ball, STEP);
    ball = next.ball;
    for (const event of next.events) {
      const onItsSide = event.type === 'bounce' && event.side === side;
      if (event.type === 'floor' || (bounced && onItsSide)) return false;
      bounced ||= onItsSide;
    }
    const { x, y, z } = seenFrom(side, ball.position);
    const place = {
      x: clamp(clamp(feet.x, x - across, x + across), minX, maxX),
      y: 0,
      z: clamp(clamp(feet.z, z - REACH.back + MARGIN, z + REACH.front - MARGIN), minZ, maxZ),
    };
    const distance = Math.hypot(place.x - feet.x, place.z - feet.z);
    if (bounced && distance <= speed * time && withinReach(place, { x, y, z })) return true;
  }
  return false;
}

/** The same situation with the two sides exchanged. */
export const mirrored = ({ sides, ball, rally, score }: MatchState): MatchState => ({
  sides: {
    player: { ...sides.bot, position: seenFrom('bot', sides.bot.position) },
    bot: { ...sides.player, position: seenFrom('bot', sides.player.position) },
  },
  ball: turned('bot', ball),
  rally: {
    ...rally,
    hitter: opponent(rally.hitter),
    end: rally.end?.loser ? { ...rally.end, loser: opponent(rally.end.loser) } : rally.end,
  },
  score: {
    points: { player: score.points.bot, bot: score.points.player },
    firstServer: opponent(score.firstServer),
  },
});
