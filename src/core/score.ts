import type { Side } from './ball';

/** The score of one set. The winner and the server follow from it, so they are not stored. */
export type Score = Readonly<{
  points: Readonly<Record<Side, number>>;
  firstServer: Side;
}>;

const SET_POINTS = 11;
const WINNING_LEAD = 2;
/** From this many points each (10-10), the serve changes every point. */
const DEUCE = SET_POINTS - 1;

const opponent = (side: Side): Side => (side === 'player' ? 'bot' : 'player');

/** 0-0. The player serves first in the first set, then the first server alternates (R3). */
export function newSet(previous?: Score): Score {
  return {
    points: { player: 0, bot: 0 },
    firstServer: previous ? opponent(previous.firstServer) : 'player',
  };
}

/** The side that has won the set, if it is over (R1). */
export function winnerOf({ points: { player, bot } }: Score): Side | undefined {
  if (Math.max(player, bot) < SET_POINTS || Math.abs(player - bot) < WINNING_LEAD) return undefined;
  return player > bot ? 'player' : 'bot';
}

/** The score after `side` wins a point. Once the set is over, it does not change. */
export function addPoint(score: Score, side: Side): Score {
  if (winnerOf(score)) return score;
  return { ...score, points: { ...score.points, [side]: score.points[side] + 1 } };
}

/** Who serves the next point (R2). */
export function serverOf({ points: { player, bot }, firstServer }: Score): Side {
  const played = player + bot;
  const turn = Math.min(player, bot) >= DEUCE ? played : Math.floor(played / 2);
  return turn % 2 === 0 ? firstServer : opponent(firstServer);
}
