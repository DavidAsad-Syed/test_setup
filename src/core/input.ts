import type { Side } from './ball';
import type { Zone } from './zones';

export type Stroke = 'drive' | 'slice' | 'topspin';

/**
 * What a side asks for at one instant, as seen by that side when it faces the net: left is -x, up
 * (towards the net) is -z. `seenFrom` gives the same view of a position.
 */
export interface PlayerInput {
  move: { x: -1 | 0 | 1; z: -1 | 0 | 1 };
  /** The zone held at this instant: at contact, it is the target of the stroke (R10). */
  aim: Zone;
  stroke: Stroke | null;
}

export type Inputs = Readonly<Record<Side, PlayerInput>>;

/** Asks for nothing. */
export const IDLE: PlayerInput = {
  move: { x: 0, z: 0 },
  aim: { side: 'centre', depth: 'middle' },
  stroke: null,
};
