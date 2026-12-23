import type { Side } from './ball';
import type { Zone } from './zones';

export type Stroke = 'drive' | 'slice' | 'topspin';

/**
 * What a side asks for at one instant, as seen by that side when it faces the net: left is -x, up
 * (towards the net) is -z. `seenFrom` gives the same view of a position.
 */
export interface PlayerInput {
  move: { x: -1 | 0 | 1; z: -1 | 0 | 1 };
  /** The zone chosen for the next stroke (R10), or null to keep the one chosen before. */
  aim: Zone | null;
  stroke: Stroke | null;
  /** What becomes of the charge: it fills, or it is emptied. Null leaves it to run out. */
  charge: 'fill' | 'empty' | null;
}

export type Inputs = Readonly<Record<Side, PlayerInput>>;

/** Asks for nothing. */
export const IDLE: PlayerInput = {
  move: { x: 0, z: 0 },
  aim: null,
  stroke: null,
  charge: null,
};
