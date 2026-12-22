import { describe, expect, it } from 'vitest';
import { PLAYER_AREA, seenFrom, START_POSITION, surfaceBelow, TABLE } from './table';

describe('R23: the surface that receives the shadow of the ball', () => {
  it('is the table when the ball is above it, edges included', () => {
    expect(surfaceBelow({ x: 0.3, y: 1.2, z: -1 })).toBe(TABLE.height);
    expect(surfaceBelow({ x: TABLE.width / 2, y: 1.2, z: TABLE.length / 2 })).toBe(TABLE.height);
  });

  it.each([
    ['beyond a side', { x: TABLE.width / 2 + 0.01, y: 1.2, z: 0 }],
    ['beyond an end', { x: 0, y: 1.2, z: -TABLE.length / 2 - 0.01 }],
    ['under the table', { x: 0, y: 0.3, z: 0 }],
  ])('is the floor when the ball is %s', (_, ball) => {
    expect(surfaceBelow(ball)).toBe(0);
  });
});

it('keeps the player behind their end of the table', () => {
  expect(PLAYER_AREA.minZ).toBeGreaterThan(TABLE.length / 2);
});

describe('what a side sees', () => {
  const point = { x: 0.3, y: 1, z: -1.2 };

  it('is the table as it is for the player, and after a half turn for the bot', () => {
    expect(seenFrom('player', point)).toEqual(point);
    expect(seenFrom('bot', point)).toEqual({ x: -0.3, y: 1, z: 1.2 });
    expect(seenFrom('bot', seenFrom('bot', point))).toEqual(point);
  });

  it('puts the start position inside the area', () => {
    expect(START_POSITION.x).toBeGreaterThan(PLAYER_AREA.minX);
    expect(START_POSITION.x).toBeLessThan(PLAYER_AREA.maxX);
    expect(START_POSITION.z).toBeGreaterThan(PLAYER_AREA.minZ);
    expect(START_POSITION.z).toBeLessThan(PLAYER_AREA.maxZ);
  });
});
