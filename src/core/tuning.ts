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
