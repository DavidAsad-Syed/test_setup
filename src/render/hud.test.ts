import { describe, expect, it } from 'vitest';
import type { RallyEnd } from '../core/rally';
import { createMatch, type MatchState } from '../core/step';
import { NEXT_SERVE_DELAY } from '../core/tuning';
import { hudText } from './hud';

function textAt(player: number, bot: number, end: RallyEnd | null = null) {
  const match = createMatch();
  const state: MatchState = {
    ...match,
    score: { ...match.score, points: { player, bot } },
    rally: { ...match.rally, end },
  };
  return hudText(state, 'Normal');
}

describe('R22: the score, the server and the level', () => {
  it('are all given during a match', () => {
    expect(textAt(0, 0)).toEqual({
      score: 'You 0 - 0 Bot\nYour serve · Level: Normal',
      message: '',
    });
    expect(textAt(2, 1).score).toBe("You 2 - 1 Bot\nBot's serve · Level: Normal");
  });
});

describe('the reason of a point', () => {
  it.each([
    ['net', 'Net'],
    ['out', 'Out'],
    ['double bounce', 'Double bounce'],
    ['missed', 'Missed'],
  ] as const)('R6: says %s and who gets the point', (reason, words) => {
    expect(textAt(1, 0, { loser: 'bot', reason, age: 0 }).message).toBe(`${words}: your point`);
    expect(textAt(0, 1, { loser: 'player', reason, age: 0 }).message).toBe(`${words}: bot's point`);
  });

  it('R5: says that a let is served again', () => {
    expect(textAt(0, 0, { loser: null, reason: 'let', age: 0 }).message).toBe('Let: serve again');
  });

  it('is only shown for a short time', () => {
    const end = { loser: 'bot', reason: 'out' } as const;
    expect(textAt(1, 0, { ...end, age: NEXT_SERVE_DELAY - 0.01 }).message).not.toBe('');
    expect(textAt(1, 0, { ...end, age: NEXT_SERVE_DELAY }).message).toBe('');
  });
});

describe('R1: the end of the set', () => {
  const end = { loser: 'bot', reason: 'out', age: 60 } as const;

  it.each([
    [11, 7, 'You win 11 - 7'],
    [10, 12, 'Bot wins 12 - 10'],
  ])('at %i-%i gives the winner, the final score and how to play again', (player, bot, words) => {
    expect(textAt(player, bot, end)).toEqual({
      score: `You ${player} - ${bot} Bot\nLevel: Normal`,
      message: `${words}\nEnter: play again`,
    });
  });

  it('gives the reason of the last point first, then the result, so nothing is read twice', () => {
    expect(textAt(11, 0, { ...end, age: 0 }).message).toBe('Out: your point');
    expect(textAt(11, 0, { ...end, age: NEXT_SERVE_DELAY }).message).toBe(
      'You win 11 - 0\nEnter: play again',
    );
  });
});
