/** Tuning values of the game. Units: metres, seconds, radians. */

export const GRAVITY = 9.81;

/** Air drag: deceleration = DRAG * speed², for a 2.7 g ball of 40 mm. */
export const DRAG = 0.13;

/** Magnus effect: acceleration = MAGNUS * (spin x velocity). */
export const MAGNUS = 0.004;

/** Share of the vertical speed kept by a bounce, on the table and on the floor. */
export const RESTITUTION = 0.9;

/**
 * Share of the sliding speed that a bounce removes: the higher it is, the more spin changes the
 * speed. At 0.4 the ball leaves rolling; above that would not be physical.
 */
export const GRIP = 0.25;

/** Share of the speed kept by a ball that clips the top of the net and crosses. */
export const NET_CLIP_KEEP = 0.7;

/** Share of the speed and spin kept by a ball that the net stops and sends back. */
export const NET_STOP_KEEP = 0.15;

/**
 * The strokes: `speed` is the average one along the table, unless the ball needs a higher and slower
 * path to clear the net. `spin` is in rad/s, topspin above 0 and slice below. A topspin gains speed at
 * the bounce only if spin * ball radius is above the speed of the ball (R12).
 */
export const STROKES = {
  drive: { speed: 6.5, spin: 15 },
  topspin: { speed: 5.5, spin: 450 },
  slice: { speed: 4, spin: -110 },
} as const;

/**
 * How hard a ball is hit, as a multiple of the speed of its stroke. `neutral` changes nothing. Up to
 * `safe` the ball is faster and still lands; above, the part in excess sends it out more and more often.
 * At `full` nearly every ball goes out.
 */
export const POWER = { neutral: 1, safe: 1.3, full: 3 } as const;

/**
 * The charge goes from 0 to 1 in `time` seconds, and stays for `kept` seconds once it stops growing. At
 * `safe` it gives `POWER.safe`: the red part of the gauge starts there.
 */
export const CHARGE = { time: 1.5, safe: 0.6, kept: 1 } as const;

/** Longest flight of a shot before its bounce. */
export const MAX_FLIGHT = 1.2;

export const PLAYER_SPEED = 2.6;

/**
 * Where the player can hit the ball, around their feet: `side` to the left and right, `front` towards
 * the net, `back` behind. The heights are above the floor; the lowest one is above the table, because
 * a ball hit from below it would go through the top. `front` is an arm and a step forward over the table:
 * with less, a short slice bounces twice before anyone can hit it.
 */
export const REACH = { side: 0.5, front: 0.88, back: 0.25, lowest: 0.79, highest: 1.9 } as const;

/** A stroke key pressed longer ago than this, while the page was frozen or hidden, is dropped. */
export const MAX_PRESS_AGE = 0.3;

/** After a swing in the air, how long no stroke can start (R9). */
export const RECOVERY_TIME = 0.4;

/** Where the ball waits for a serve, from the feet of the server as that side sees itself. */
export const HELD_BALL = { x: 0.2, y: 1, z: -0.4 } as const;

/** Highest forward speed of a serve. A serve has the spin of its stroke, see `STROKES`. */
export const SERVE_SPEEDS = { drive: 7, topspin: 4, slice: 7.5 } as const;

/**
 * The bot's serve is drawn among these, `delay` seconds after it gets the ball. Never to a short zone.
 */
export const BOT_SERVE = {
  delay: 1,
  strokes: ['drive', 'slice', 'topspin'],
  sides: ['left', 'centre', 'right'],
  depths: ['middle', 'long'],
} as const;

/** Pause between the end of a rally and the next serve: the time to read why it ended. */
export const NEXT_SERVE_DELAY = 1.5;
