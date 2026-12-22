import { describe, expect, it } from 'vitest';
import { stepBall, type BallEvent } from './ball';
import { STEP } from './clock';
import { launchBall } from './launcher';
import { createRandom } from './random';
import { withinReach } from './stroke';
import { PLAYER_AREA } from './table';
import { PLAYER_SPEED } from './tuning';

const random = createRandom(7);
const BALLS = Array.from({ length: 200 }, () => launchBall(random));
const START = { x: 0, y: 0, z: 2 };

describe('the ball launcher', () => {
  it('sends a ball that bounces once on the side of the player, then goes past the table', () => {
    for (const launched of BALLS) {
      const events: BallEvent[] = [];
      let ball = launched;
      while (events.at(-1)?.type !== 'floor') {
        const result = stepBall(ball, STEP);
        ball = result.ball;
        events.push(...result.events);
      }
      expect(events).toEqual([{ type: 'bounce', side: 'player' }, { type: 'floor' }]);
    }
  });

  it('gives the player the time to walk to every ball from the start position', () => {
    for (const launched of BALLS) {
      let ball = launched;
      let time = 0;
      let bounced = false;
      const reachable = () => {
        // The first half second is left to see the ball coming.
        const walked = PLAYER_SPEED * Math.max(time - 0.5, 0);
        const x = Math.min(Math.abs(ball.position.x), walked, PLAYER_AREA.maxX);
        return withinReach({ ...START, x: Math.sign(ball.position.x) * x }, ball.position);
      };
      while (!(bounced && reachable())) {
        const { ball: next, events } = stepBall(ball, STEP);
        ball = next;
        time += STEP;
        bounced ||= events.length > 0;
        expect(time).toBeLessThan(2);
      }
      expect(time).toBeGreaterThan(0.8);
    }
  });

  it('varies the position and the speed, and repeats them with the same seed', () => {
    const speeds = BALLS.map(({ velocity }) => velocity.z);
    const sides = BALLS.map(({ position }) => position.x);
    for (const values of [speeds, sides]) {
      expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(0.5);
    }
    expect(launchBall(createRandom(7))).toEqual(BALLS[0]);
    expect(launchBall(createRandom(8))).not.toEqual(BALLS[0]);
  });
});
