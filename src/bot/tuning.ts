import type { Stroke } from '../core/input';

/** What changes from one level to another (R17). Units: metres, seconds. */
export type Level = Readonly<{
  /** Share of the player's speed at which it walks, from 0 to 1. */
  speed: number;
  /** How long it takes to read a ball that starts to come. */
  reactionTime: number;
  /**
   * How far from the ball it can aim its paddle, to the left or to the right. When the ball is then
   * out of its reach, it swings in the air.
   */
  aimingError: number;
  /** How often it plays each stroke, compared with the others. */
  strokes: Readonly<Record<Stroke, number>>;
}>;

export const NORMAL: Level = {
  speed: 1,
  reactionTime: 0.25,
  aimingError: 0.45,
  strokes: { drive: 5, topspin: 3, slice: 2 },
};

/** How long before the ball is in reach it prepares its stroke. */
export const PREPARE_AHEAD = 0.3;

/** The same while it still walks: a stroke stops it, so it waits until the last moment. */
export const PREPARE_RUNNING = 0.1;

/** How far to its side it likes to have the ball: further, it walks. */
export const COMFORTABLE_SIDE = 0.25;

/** How far in front of it, towards the net, it likes to hit the ball. */
export const COMFORTABLE_FRONT = 0.35;

/** It does not look further ahead than this when it follows a ball. */
export const LONGEST_LOOK = 3;
