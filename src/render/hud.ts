import { opponent, type Side } from '../core/ball';
import { serverOf, winnerOf } from '../core/score';
import type { MatchState } from '../core/step';
import { NEXT_SERVE_DELAY } from '../core/tuning';

const SERVES: Record<Side, string> = { player: 'Your serve', bot: "Bot's serve" };
const POINTS: Record<Side, string> = { player: 'your point', bot: "bot's point" };
const WINS: Record<Side, string> = { player: 'You win', bot: 'Bot wins' };

/** What the page writes over the picture. `level` is the name of the bot's level. */
export function hudText(
  { score, rally: { end } }: MatchState,
  level: string,
): { score: string; message: string } {
  const points = `${score.points.player} - ${score.points.bot}`;
  const winner = winnerOf(score);
  const serve = winner ? '' : `${SERVES[serverOf(score)]} · `;
  // The reason first, then the result: a line in two messages in a row would be read twice.
  let message = '';
  if (end && end.age < NEXT_SERVE_DELAY) {
    const reason = end.reason.charAt(0).toUpperCase() + end.reason.slice(1);
    message = end.loser ? `${reason}: ${POINTS[opponent(end.loser)]}` : `${reason}: serve again`;
  } else if (winner) {
    const { [winner]: won, [opponent(winner)]: lost } = score.points;
    message = `${WINS[winner]} ${won} - ${lost}\nEnter: play again`;
  }
  return { score: `You ${points} Bot\n${serve}Level: ${level}`, message };
}

/** Adds the text to `container`, as HTML that screen readers announce when it changes. */
export function createHud(container: HTMLElement, level: string): (state: MatchState) => void {
  const box = (id: string) => {
    const element = document.createElement('p');
    element.id = id;
    element.setAttribute('role', 'status');
    container.append(element);
    return element;
  };
  const boxes = { score: box('score'), message: box('message') };

  return (state) => {
    const text = hudText(state, level);
    for (const key of ['score', 'message'] as const) {
      // Written only when it changes, or a screen reader would repeat it at every frame.
      if (boxes[key].textContent !== text[key]) boxes[key].textContent = text[key];
    }
  };
}
