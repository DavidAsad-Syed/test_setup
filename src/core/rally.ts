import { opponent, type Ball, type BallEvent, type Side } from './ball';
import type { Stroke } from './input';
import { seenFrom } from './table';

/** Why a rally ended, and who lost it (R6). Nobody loses a let: it is replayed (R5). */
export type RallyEnd = Readonly<
  ({ loser: Side; reason: Fault } | { loser: null; reason: 'let' }) & {
    /** Seconds since the end. */
    age: number;
  }
>;
type Fault = 'net' | 'out' | 'double bounce' | 'missed';

/**
 * How far a serve is (R4): held for `time` seconds by the server, then struck, then crossing once it has
 * bounced on the server's side.
 */
export type Serve = Readonly<{ type: 'held'; time: number } | { type: 'struck' | 'crossing' }>;

/** How a ball was hit: `power` is on the scale of `POWER`. */
export type Shot = Readonly<{ stroke: Stroke; power: number }>;

export type Rally = Readonly<{
  /** The side that sent the ball, or that is about to serve it. */
  hitter: Side;
  /** The last shot, the one of `hitter`. Null while the serve is held: nobody has hit the ball. */
  shot: Shot | null;
  /** Null once the serve has been returned. */
  serve: Serve | null;
  /** Whether that shot has bounced on the other side, which can then hit it. */
  bounced: boolean;
  /** Whether that shot touched the net before it bounced there. */
  netTouched: boolean;
  /** Null while the ball is in play. */
  end: RallyEnd | null;
}>;

/** What is known when the ball leaves `hitter`, or waits in its hand. */
export const shotBy = (
  hitter: Side,
  shot: Shot | null = null,
  serve: Serve | null = null,
): Rally => ({
  hitter,
  shot,
  serve,
  bounced: false,
  netTouched: false,
  end: null,
});

/** The rally after the ball touched something. `ball` is the ball after the event. */
export function afterEvent(rally: Rally, event: BallEvent, ball: Ball): Rally {
  if (rally.end) return rally;
  const { hitter, serve, bounced, netTouched } = rally;
  if (event.type === 'net') return bounced ? rally : { ...rally, netTouched: true };

  const lostBy = (loser: Side, reason: Fault): Rally => ({
    ...rally,
    end: { loser, reason, age: 0 },
  });
  const onReceiverSide = event.type === 'bounce' && event.side !== hitter;
  if (bounced) return lostBy(opponent(hitter), onReceiverSide ? 'double bounce' : 'missed');
  if (serve?.type === 'struck') {
    if (event.type === 'bounce' && !onReceiverSide)
      return { ...rally, serve: { type: 'crossing' } };
  } else if (onReceiverSide) {
    if (serve && netTouched) return { ...rally, end: { loser: null, reason: 'let', age: 0 } };
    return { ...rally, bounced: true };
  }
  // A ball that clips the net, crosses it and lands too far is out.
  const crossed = seenFrom(hitter, ball.position).z < 0;
  return lostBy(hitter, netTouched && !crossed ? 'net' : 'out');
}
