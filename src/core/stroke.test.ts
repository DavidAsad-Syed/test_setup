import { describe, expect, it } from 'vitest';
import { BALL_RADIUS, firstTouch, type Ball, type Vec3 } from './ball';
import type { Stroke } from './input';
import { aimShot } from './shot';
import { strike, withinReach } from './stroke';
import { PLAYER_AREA, START_POSITION, TABLE } from './table';
import { POWER, REACH, STROKES } from './tuning';
import { ZONE_SIZE, zoneCentre, ZONES } from './zones';

const AIMS = ZONES.map((zone) => [`${zone.side} ${zone.depth}`, zone] as const);
const STROKE_NAMES: Stroke[] = ['drive', 'topspin', 'slice'];

/** The corners and the middle of what the player can reach, from the front to the back. */
const CONTACTS = [REACH.lowest, 1.2, REACH.highest].flatMap((y) => [
  { x: 0, y, z: PLAYER_AREA.minZ - REACH.front },
  { x: PLAYER_AREA.minX - REACH.side, y, z: START_POSITION.z },
  { x: PLAYER_AREA.maxX + REACH.side, y, z: START_POSITION.z },
  { x: 0.4, y, z: PLAYER_AREA.maxZ + REACH.back },
]);

const numbers = ({ position, velocity, spin }: Ball) =>
  [position, velocity, spin].flatMap(({ x, y, z }) => [x, y, z]);

describe.each(STROKE_NAMES)('R10: %s', (stroke) => {
  it.each(AIMS)('clears the net and bounces in the zone %s', (_, aim) => {
    const centre = zoneCentre(aim);
    for (const contact of CONTACTS) {
      const { after, event } = firstTouch(strike(contact, stroke, aim), 4);
      expect(event).toEqual({ type: 'bounce', side: 'bot' });
      expect(Math.abs(after.position.x - centre.x)).toBeLessThan(ZONE_SIZE.width / 2);
      expect(Math.abs(after.position.z - centre.z)).toBeLessThan(ZONE_SIZE.length / 2);
    }
  });
});

describe('R12: the stroke gives the spin', () => {
  /** Topspin around the horizontal axis square to the flight, in rad/s. */
  const topspin = ({ velocity: v, spin }: Ball) =>
    (spin.x * v.z - spin.z * v.x) / Math.hypot(v.x, v.z);

  it.each(AIMS)('drive almost none, topspin forward, slice backward, to %s', (_, aim) => {
    for (const contact of CONTACTS) {
      expect(Math.abs(topspin(strike(contact, 'drive', aim)))).toBeLessThan(30);
      expect(topspin(strike(contact, 'topspin', aim))).toBeGreaterThan(200);
      expect(topspin(strike(contact, 'slice', aim))).toBeLessThan(-100);
    }
  });

  it.each(AIMS)('topspin gains speed at the bounce and slice loses some, to %s', (_, aim) => {
    const gain = (contact: Vec3, stroke: Stroke) => {
      const { before, after, event } = firstTouch(strike(contact, stroke, aim), 4);
      expect(event?.type).toBe('bounce');
      const speed = ({ velocity: v }: Ball) => Math.hypot(v.x, v.z);
      return speed(after) - speed(before);
    };
    for (const contact of CONTACTS) {
      expect(gain(contact, 'topspin')).toBeGreaterThan(0);
      expect(gain(contact, 'slice')).toBeLessThan(-0.5);
    }
  });
});

describe.each(STROKE_NAMES)('the power of a %s', (stroke) => {
  /** What the balls sent to every zone from every contact do with this power. */
  const shots = (power: number) =>
    CONTACTS.flatMap((contact) =>
      ZONES.map((aim) => {
        const { velocity, ...ball } = strike(contact, stroke, aim, power);
        const { event } = firstTouch({ ...ball, velocity }, 4);
        return {
          speed: Math.hypot(velocity.x, velocity.z),
          lands: event?.type === 'bounce' && event.side === 'bot',
        };
      }),
    );
  const shareOut = (power: number) => {
    const all = shots(power);
    return all.filter(({ lands }) => !lands).length / all.length;
  };

  it('changes nothing when it is neutral: the ball is the solved one', () => {
    for (const contact of CONTACTS) {
      for (const aim of ZONES) {
        const solved = aimShot(contact, zoneCentre(aim), STROKES[stroke]);
        expect(solved).not.toBeNull();
        expect(strike(contact, stroke, aim)).toEqual(solved);
        expect(strike(contact, stroke, aim, POWER.neutral)).toEqual(solved);
      }
    }
  });

  it('gives a faster ball that still lands, up to the safe limit', () => {
    const mean = (power: number) =>
      shots(power).reduce((sum, { speed }) => sum + speed, 0) / (CONTACTS.length * ZONES.length);
    expect(shareOut(POWER.safe)).toBe(0);
    expect(mean(POWER.safe)).toBeGreaterThan(1.05 * mean(POWER.neutral));
  });

  it('sends the ball out more and more often above the safe limit', () => {
    const shares = [1.1, 1.25, 1.5, 1.75].map((excess) => shareOut(POWER.safe * excess));
    expect(shares).toEqual(shares.toSorted((a, b) => a - b));
    expect(new Set(shares).size).toBe(shares.length);
    expect(shares[0]).toBeGreaterThan(0);
    expect(shares.at(-1)).toBeGreaterThan(0.8);
  });
});

describe('a contact point with no path to the aimed zone', () => {
  it('gives the shot to the closest zone that has one', () => {
    // Against the net, a ball cannot rise fast enough to cross it and still land far away.
    const contact = { x: 0, y: REACH.lowest, z: 0.02 };
    const { after, event } = firstTouch(
      strike(contact, 'drive', { side: 'centre', depth: 'long' }),
      4,
    );
    expect(event).toEqual({ type: 'bounce', side: 'bot' });
    const middle = zoneCentre({ side: 'centre', depth: 'middle' });
    expect(after.position.x).toBeCloseTo(middle.x, 1);
    expect(Math.abs(after.position.z - middle.z)).toBeLessThan(ZONE_SIZE.length / 2);
  });

  it.each(STROKE_NAMES)('never gives an error or an invalid number (%s)', (stroke) => {
    for (const contact of [
      { x: 0, y: 0.02, z: 0.001 },
      { x: 0, y: 1, z: 0 },
      { x: 40, y: 0, z: 60 },
      // Straight below a target.
      { ...zoneCentre({ side: 'centre', depth: 'middle' }), y: 0.3 },
      { ...zoneCentre({ side: 'left', depth: 'short' }), y: 0.8 },
    ]) {
      for (const aim of ZONES) {
        expect(numbers(strike(contact, stroke, aim)).every(Number.isFinite)).toBe(true);
      }
    }
  });
});

describe('R9: the reach of the player', () => {
  const player = { x: 0.5, y: 0, z: 2 };
  const middle = { x: 0.5, y: 1.1, z: 1.9 };

  it('holds a ball beside or in front of them', () => {
    expect(withinReach(player, middle)).toBe(true);
    expect(withinReach(player, { ...middle, x: 0.5 - REACH.side + 0.01 })).toBe(true);
  });

  it.each([
    ['too far on the left', { x: 0.5 - REACH.side - 0.01 }],
    ['too far on the right', { x: 0.5 + REACH.side + 0.01 }],
    ['still far in front', { z: 2 - REACH.front - 0.01 }],
    ['already behind', { z: 2 + REACH.back + 0.01 }],
    ['too low', { y: REACH.lowest - 0.01 }],
    ['too high', { y: REACH.highest + 0.01 }],
  ])('does not hold a ball %s', (_, change) => {
    expect(withinReach(player, { ...middle, ...change })).toBe(false);
  });

  it('stays above the table, so that no shot goes up through it', () => {
    expect(REACH.lowest).toBeGreaterThan(TABLE.height + BALL_RADIUS);
  });
});
