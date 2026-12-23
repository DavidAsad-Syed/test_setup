# Product specification

## Goal

A 3D table tennis game in the browser. The player sees the table from behind their own character (third person) and plays against a bot whose difficulty they choose. Every shot is a decision: which stroke, which spin, where the ball goes.

This is a throwaway project: it also serves to try the sprint workflow end to end.

## Users

One player, on a desktop browser with a keyboard. No account, no data collected.

## Flows

1. **Start**: open the page, choose the difficulty, press Enter.
2. **Rally**: move, aim, charge the power, choose a stroke, watch the ball land and the bot reply.
3. **Point**: the score updates, the reason is shown (net, out, double bounce...), the next serve starts.
4. **End**: the winner is shown; play again, or change the difficulty.
5. **Pause**: Escape pauses and resumes.

## Controls

| Key            | Action                                     |
| -------------- | ------------------------------------------ |
| Arrows         | Move; aim while the player holds the serve |
| Shift + arrows | Aim, without moving                        |
| D              | Prepare a drive (flat)                     |
| S              | Prepare a slice (backspin)                 |
| F              | Prepare a topspin                          |
| Space          | Hold to charge the power of the stroke     |
| Enter          | Start, play again                          |
| Escape         | Pause, resume                              |

Letters are read by physical position, so they work the same on AZERTY, QWERTZ and QWERTY.

## Business rules

### Match

- **R1** A match is one set. The first side with at least 11 points and a 2-point lead wins.
- **R2** The serve changes every 2 points. From 10-10 it changes every point.
- **R3** The player serves first in the first match. The first server alternates at each "play again".
- **R4** A serve bounces once on the server's side, then once on the receiver's side.
- **R5** A serve that touches the net and is otherwise valid is a let: it is replayed and no point is given.
- **R6** A side loses the point when its shot does not land on the opponent's side, when the ball bounces twice on its own side, or when it misses a ball that bounced on its side.
- **R7** A volley is not possible: a stroke waits until the ball has bounced on the side that plays it.
- **R8** During a rally, a ball that touches the net and still lands on the opponent's side stays in play.

### Shots

- **R9** A stroke key prepares the stroke, and the side keeps walking. The ball is hit as soon as it can be. The stroke stays ready until the ball can no longer be hit, that is until the rally ends: only then is it a swing in the air, followed by a short recovery time. A stroke key pressed during that time prepares its stroke as soon as it ends. A stroke prepared between two points stays ready for the serve that comes; the one of the server is dropped (R15).
- **R10** Aim: Shift + arrows choose the target. Left/right choose the side, up/down choose long or short. That gives 9 target zones on the opponent's side. The last zone chosen stays, also when the keys are released, until the stroke is played, a swing in the air included. The next stroke then goes to the centre unless a zone is chosen again. A zone can be chosen at any time, before or after the stroke key.
- **R11** The timing, that is when the stroke key is pressed before the hit, does not change where the ball lands.
- **R12** Topspin dips faster in the air and speeds up after the bounce. Slice floats and slows down after the bounce. A drive has almost no spin.
- **R13** The spin received changes the reply: against topspin the ball tends to go long, against slice it tends to go into the net. Answering with the suited stroke cancels the effect (slice or drive against topspin, topspin against slice).
- **R14** A smash is the fastest stroke. It works only on a ball above net height by a set margin; on a lower ball it goes into the net.
- **R15** On a serve, D, S and F choose the spin and the arrows choose the target, with or without Shift. Smash is not available. The server goes back to the middle by itself and stays there until the serve. A stroke that the server prepared before it holds the ball is dropped, or it would serve at once: the stroke key must be pressed again. The bot serves after a short pause.
- **R25** Holding Space charges the power of the next stroke, while the side walks and aims. A gauge at the feet of the player shows it. The stroke key fixes the power, then the stroke waits for the ball as in R9. Without any charge, the power is neutral. In the safe part of the gauge, more charge gives a faster ball that still lands: on the aimed zone, or deeper on the same side when the net leaves no room for a faster ball there. In the red part the ball goes out more and more often, and nearly always at full charge. Once Space is released, the charge is kept for 1 s, then lost. A hit, a swing in the air, the end of the rally and the loss of the window focus empty it; a stroke already prepared keeps its power when the focus is lost. A side cannot charge while it holds the serve, which ignores the charge. The bot does not charge.

### Bot

- **R16** Three levels: Easy, Normal, Hard. The level can change only between matches.
- **R17** The level changes the bot's movement speed, reaction time, aiming error and choice of strokes. It never changes the physics or the rules.
- **R18** The bot plays under the same limits as the player: same reach, same strokes, no teleporting.
- **R19** Easy never smashes. Normal and Hard smash high balls.
- **R20** Over simulated matches against the same reference opponent, Hard wins more often than Normal, and Normal more often than Easy.

### Display

- **R21** The camera stays behind and above the player and always shows the whole table.
- **R22** The score, the server and the level are always visible during a match.
- **R23** The ball has a shadow on the table, and the aimed zone is highlighted, so that depth can be read.
- **R24** The game speed does not depend on the screen's refresh rate.

## Out of scope

Multiplayer, mobile and touch, gamepad, accounts, online ranking, several sets, doubles, sidespin, imported 3D models (simple shapes only), sound.

## Open questions

None.
