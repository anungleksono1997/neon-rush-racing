# Neon Rush

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/anungleksono1997/neon-rush-racing/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/anungleksono1997/neon-rush-racing/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

A five-lap neon race through the night city, built for the
[make.fun "Make the best racing game" bounty](https://make.fun/bounty/best-racing-game-20261202-2000).
Steer a neon car down a winding track, dodge the traffic, grab coins and nitro bolts, and cross
the chequered finish line five times — each lap faster than the last. Three lives; a crash costs
one. The game runs offline in a desktop browser from its own static files, with keyboard and
mouse, and all sound comes from WebAudio oscillators.

## How to play

Open `game/index.html` in a desktop browser (or serve `game/` with any static server).

| Control | Action |
| --- | --- |
| Arrow keys / WASD | Steer left and right; Up gas, Down brake |
| Space | Nitro boost (refill with the cyan bolts) |
| Enter / click | Start, or continue after pausing |
| R | Restart after game over |
| P / Esc | Pause |
| M | Mute |

Score comes from distance, coins (+25 each) and a bonus for every lap finished. The speedometer
at the bottom shows your speed in km/h and the nitro meter under it; lives are the hearts at
the top left, the lap counter at the top right.

## Files

- `game/index.html` — the page; `game/style.css` — the page shell
- `game/config.js` — every tuning number and colour
- `game/random.js` — the seeded random generator behind repeatable races
- `game/track.js` — the winding road: centreline, lanes and finish line
- `game/world.js` — the rules: car, traffic, pickups, laps, collisions, score
- `game/audio.js` — all sound, from WebAudio oscillators only
- `game/input.js` — keyboard and pointer input
- `game/render.js` — drawing: road, cars, HUD and screens
- `game/shots.js` — the deterministic menu / gameplay / game-over scenes
- `game/main.js` — boot and the one game loop
- `main.ts` — hands the game in: copies `game/` and `screenshots/` and writes `dossier.json`
