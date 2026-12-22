import { describe, expect, it } from 'vitest';
import { TABLE } from './table';
import { ZONE_SIZE, zoneCentre, ZONES } from './zones';

describe('R10, R23: the 9 target zones', () => {
  // Thirds of the half table: 1.525 / 3 wide and 1.37 / 3 long.
  it.each([
    ['left', 'long', -0.5083, -1.1417],
    ['centre', 'long', 0, -1.1417],
    ['right', 'long', 0.5083, -1.1417],
    ['left', 'middle', -0.5083, -0.685],
    ['centre', 'middle', 0, -0.685],
    ['right', 'middle', 0.5083, -0.685],
    ['left', 'short', -0.5083, -0.2283],
    ['centre', 'short', 0, -0.2283],
    ['right', 'short', 0.5083, -0.2283],
  ] as const)('puts the centre of %s %s at x %f, z %f', (side, depth, x, z) => {
    const centre = zoneCentre({ side, depth });
    expect(centre.x).toBeCloseTo(x, 3);
    expect(centre.z).toBeCloseTo(z, 3);
  });

  it('lists each of them once', () => {
    expect(new Set(ZONES.map(({ side, depth }) => `${side} ${depth}`)).size).toBe(9);
    expect(ZONES).toHaveLength(9);
  });

  it('covers exactly the far half of the table', () => {
    const centres = ZONES.map(zoneCentre);
    const xs = centres.map((c) => c.x);
    const zs = centres.map((c) => c.z);
    expect(Math.min(...xs) - ZONE_SIZE.width / 2).toBeCloseTo(-TABLE.width / 2);
    expect(Math.max(...xs) + ZONE_SIZE.width / 2).toBeCloseTo(TABLE.width / 2);
    expect(Math.min(...zs) - ZONE_SIZE.length / 2).toBeCloseTo(-TABLE.length / 2);
    expect(Math.max(...zs) + ZONE_SIZE.length / 2).toBeCloseTo(0);
  });
});
