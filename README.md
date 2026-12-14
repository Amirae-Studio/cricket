# Willow Kings 2027 — HTML5 cricket game for YouTube Playables

An original cricket game built with plain HTML5 Canvas and JavaScript. It has no engine, no libraries and no image or audio assets: graphics and sound are generated in code, so the whole bundle is about 150 KB.

## Run locally
```powershell
cd "C:\Amethesh proj\cricket"; python -m http.server 8517
```
Then open http://localhost:8517

## Features
- **Toss**: animated coin. The winner chooses to bat or bowl.
- **Controls: EASY (default) / PRO**, switched from the menu or pause screen. EASY shows a joystick with the fielders drawn inside it, plus HIT, LOFT and LEAVE; front or back foot is picked automatically.
- **Bowling**: tap the pitch to aim, pick one of 3 movement arrows (inswing / straight / outswing, or the spin equivalents), then tap BOWL. Stop the arc meter in the green; the red NB end is a no-ball.
- **Batting (pro controls)**: on the left, an 8-way joystick aims the shot, a mini radar shows fielders and gaps, and MOVE BATSMAN shuffles across the crease. On the right, PUSH / STROKE / LOFT sets the mode, then FRONT FOOT / BACK FOOT / SPECIAL (sweep) / LEAVE plays it. An EARLY / PERFECT / LATE bar shows timing.
- **Practice nets (batting tutorial)**: a coach freezes the game and teaches one control at a time: aim, shot type, move batsman, READY, the pitch ring, "NOW! tap FRONT FOOT" at the right moment, and RUN. After that you play balls 3–6 yourself, with tips. First-time players are offered it before their first match.
- **READY gate**: before every ball you bat, the bowler waits until you tap READY, so you have time to aim and pick a shot.
- **Umpire**: raises a finger for OUT. RUN button sits on the right.
- **Pacing**: a 3 second "Next ball in…" gap after every ball.
- **Mobile**: pull-to-refresh and page bounce are blocked so dragging the joystick can't reload the page.
- **Pitch marker**: a yellow ring shows where the bowler will land the ball, from the start of the run-up.
- **Players**: cartoon-style, with big heads, eyes, beards, hairstyles, different heights and builds. Team name on the chest, surname and number on the back.
  - Timing feedback: PERFECT / GOOD / EARLY / LATE. Early shots go to the leg side; late shots go to the off side.
  - Choosing the wrong shot for the ball's length gives edges, top edges, misses, bowled or LBW.
- **Bowling**:
  - Pace bowling: stock, inswing, outswing, yorker, bouncer, slower ball.
  - Swing bowling: cutter, knuckle ball.
  - Off-spin: off-break, doosra, arm ball, top-spin, flighted, quicker.
  - Leg-spin: leg-break, googly, flipper, and the same variations.
  - Tap the pitch to aim, then stop the accuracy meter. Overstepping gives a no-ball and the next ball is a free hit.
- **Physics**: gravity, air drag, swing in the air, spin and seam off the pitch, bounce that depends on length, and the ball rolling on the outfield.
- **Fielding AI**: fielders predict where the ball will go, then intercept it, dive, catch or drop it, misfield, throw to the right end and run batters out.
- **Running between the wickets**: a RUN button that turns green when the run is safe, and a DIVE! button in the last part of a run that stretches the batter for the crease (they take a moment to get up). Close run-outs go to the third umpire.
- **Umpires**: they signal OUT, FOUR, SIX, WIDE and NO-BALL. On-field decisions are sometimes wrong.
- **DRS**: 2 reviews per side. Ball tracking shows pitching, impact and wickets, including umpire's call. Edge detection shows a waveform.
- **Replays**: for fours, sixes and wickets. They use slow motion and several cameras (behind the batter, side-on, follow, stump cam).
- **Field changes**: attacking, balanced and defensive presets for pace and spin, plus dragging any fielder on the field map.
- **Difficulty**: Easy / Medium / Hard. It changes AI pace and accuracy, AI batting skill, catching, the timing window and the pitch-spot helper.
- **Other**:
  - 8 teams, each with its real current playing XI (left-handed batters and left-arm bowlers marked).
  - Players blend smoothly between animations, with clean shaded limbs.
  - A side-on inset at the bottom shows the batters running while the camera follows the ball.
  - Fielders only chase when the ball is theirs to field; the rest stay set.
  - Matches from 1 to 20 overs.
  - Scorecard, player of the match, milestones.
  - The second innings is played under floodlights.
- **Screen sizes**: fully responsive in portrait (mobile) and landscape (desktop), with touch and keyboard controls.

## Code layout
| File | What it does |
|---|---|
| `js/platform.js` | YouTube Playables SDK bridge (falls back to localStorage outside YouTube) and synthesized WebAudio |
| `js/data.js` | Teams, deliveries, field presets, difficulty tables |
| `js/engine.js` | 3D camera on Canvas2D, stadium, IK skeleton players, animation poses |
| `js/game.js` | Physics, batting, bowling, fielding, running, umpiring, DRS, replays, match flow |
| `js/ui.js` | Menus, toss, HUD, controls, DRS panels, field editor, scorecards |
| `js/main.js` | Boot and game loop, Playables lifecycle |

## YouTube Playables checklist (already handled)
- The SDK script `https://www.youtube.com/game_api/v1` is loaded before the game scripts.
- `ytgame.game.firstFrameReady()` is called after the first rendered frame. `ytgame.game.gameReady()` is called once the saved data has loaded and the game is interactive.
- `ytgame.system.onPause` / `onResume` pause the game and suspend audio.
- `isAudioEnabled` / `onAudioEnabledChange` are respected.
- Progress is stored with `ytgame.game.saveData` / `loadData`. The best score is sent with `ytgame.engagement.sendScore`.
- The game makes no external network requests (apart from the SDK script) and loads no external assets, so the bundle is tiny.

Before you submit, check the latest Playables requirements and use the SDK test suite in the YouTube Playables developer docs, since limits and rules change. To package the game, zip the contents of this folder (`index.html` at the root).

## Publishing to YouTube Playables
- Build the upload bundle: `powershell -ExecutionPolicy Bypass -File build.ps1` creates `dist\willow-kings-playable.zip`. It has `index.html` at the root plus `css/` and `js/`, and uses forward-slash paths.
- SDK rules the code follows: the SDK script loads first. `firstFrameReady` is called on the first frame and `gameReady` once the menu is up. Saves go through `saveData`, and any save made before `loadData` finishes waits for it. Inside YouTube, pausing uses only the SDK's `onPause`/`onResume` and stops the whole loop. The in-game SOUND button is hidden there because YouTube's own mute controls audio.
