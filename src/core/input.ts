export type Stroke = 'drive' | 'slice' | 'topspin';

/** What a side asks for at one instant. Left is -x, up (away from the player's end) is -z. */
export interface PlayerInput {
  move: { x: -1 | 0 | 1; z: -1 | 0 | 1 };
  aim: { side: 'left' | 'centre' | 'right'; depth: 'short' | 'middle' | 'long' };
  stroke: Stroke | null;
}
