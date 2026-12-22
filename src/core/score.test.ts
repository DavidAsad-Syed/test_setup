import { describe, expect, it } from 'vitest';
import type { Side } from './ball';
import { addPoint, newSet, serverOf, winnerOf, type Score } from './score';

const at = (player: number, bot: number, firstServer: Side = 'player'): Score => ({
  points: { player, bot },
  firstServer,
});

describe('adding a point', () => {
  it('gives it to that side only, without modifying the input', () => {
    const score = at(3, 5);
    expect(addPoint(score, 'player')).toEqual(at(4, 5));
    expect(addPoint(score, 'bot')).toEqual(at(3, 6));
    expect(score).toEqual(at(3, 5));
  });
});

describe('R1: the set is won at 11 points with a 2-point lead', () => {
  it.each([
    [11, 0, 'player'],
    [11, 9, 'player'],
    [12, 10, 'player'],
    [15, 13, 'player'],
    [9, 11, 'bot'],
    [13, 15, 'bot'],
  ])('%i-%i is won by the %s', (player, bot, winner) => {
    expect(winnerOf(at(player, bot))).toBe(winner);
  });

  it.each([
    [0, 0],
    [10, 8],
    [10, 10],
    [11, 10],
    [14, 15],
  ])('%i-%i is not won', (player, bot) => {
    expect(winnerOf(at(player, bot))).toBeUndefined();
  });

  it('changes nothing when a point is added after the end of the set', () => {
    const over = at(11, 7);
    expect(addPoint(over, 'player')).toEqual(over);
    expect(addPoint(over, 'bot')).toEqual(over);
  });
});

describe('R2: the serve changes every 2 points, then every point from 10-10', () => {
  it.each<Side>(['player', 'bot'])('follows the order when the %s serves first', (first) => {
    const other = first === 'player' ? 'bot' : 'player';
    let score = at(0, 0, first);
    let order = '';
    // Alternating points reach 10-10 and stay level or one apart, so the set never ends.
    for (let i = 0; i < 26; i++) {
      order += serverOf(score) === first ? 'F' : 'o';
      score = addPoint(score, i % 2 === 0 ? first : other);
    }
    expect(order).toBe('FFooFFooFFooFFooFFooFoFoFo');
  });

  it('does not change every point at 10-9', () => {
    expect(serverOf(at(10, 8))).toBe('bot');
    expect(serverOf(at(10, 9))).toBe('bot');
    expect(serverOf(at(10, 10))).toBe('player');
  });
});

describe('R3: the first server alternates at each new set', () => {
  it('starts the first set at 0-0 with the player serving', () => {
    expect(newSet()).toEqual(at(0, 0, 'player'));
  });

  it('starts the next sets at 0-0 with the other side serving first', () => {
    const second = newSet(at(11, 4));
    expect(second).toEqual(at(0, 0, 'bot'));
    expect(newSet(second)).toEqual(at(0, 0, 'player'));
  });
});
