// The game's rules and state, with no drawing and no browser in it: the player's car, the
// traffic, the coins and nitro pickups, laps, collisions, score and lives. step() advances one
// fixed step and returns what happened as bit flags, so the caller can react (sound, messages)
// without the world knowing about screens or sound. Nothing here allocates after createWorld.
import {
  COIN, FIELD, LAP_LENGTH, LIVES, NITRO, NITRO_PICKUP, PLAYER, PLAYER_Y, POOL_SIZE, SCORE,
  TOTAL_LAPS, TRAFFIC,
} from './config.js';
import { HALF_WIDTH, LANES, centreAt, lapAt, onRoad } from './track.js';

export const KIND_TRAFFIC = 0;
export const KIND_COIN = 1;
export const KIND_NITRO = 2;

export const EVENT_HIT = 1;
export const EVENT_COIN = 2;
export const EVENT_NITRO = 4;
export const EVENT_LAP = 8;
export const EVENT_OVER = 16;
export const EVENT_FINISH = 32;
/** A traffic car was passed closely without a hit. */
export const EVENT_NEAR_MISS = 64;

function overlaps(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + b.height > b.y;
}

export function createWorld(random) {
  const player = {
    x: FIELD.width / 2, vx: 0, speed: 0, invulnerable: 0, tilt: 0, offRoad: false,
  };
  const cars = [];
  for (let index = 0; index < POOL_SIZE; index += 1) {
    cars.push({ active: false, kind: KIND_TRAFFIC, distance: 0, x: 0, speed: 0, color: '#ff4757', counted: false });
  }
  const pickups = [];
  for (let index = 0; index < POOL_SIZE; index += 1) {
    pickups.push({ active: false, kind: KIND_COIN, distance: 0, x: 0 });
  }
  const state = {
    player, cars, pickups,
    distance: 0, score: 0, coins: 0, lives: LIVES, lap: 1,
    nitro: NITRO.max, nitroActive: false, finished: false, elapsed: 0,
    trafficTimer: 0, coinTimer: 0, nitroTimer: 0,
    // ONE LIFE mode: one life, but every point counts double.
    oneLife: false, scoreMult: 1, maxLives: LIVES,
    // near-miss bonuses pile up on top; the chain resets on a crash.
    scoreDistance: 0, bonusScore: 0, combo: 0, nearMissTotal: 0,
    bonusTimer: 0, bonusText: '',
    // Every crash, remembered for the game-over panel; medals earned this session.
    crashes: [], medals: [],
  };

  function reset(mode) {
    player.x = FIELD.width / 2;
    player.vx = 0;
    player.speed = PLAYER.cruise;
    player.invulnerable = 0;
    player.tilt = 0;
    player.offRoad = false;
    for (const car of cars) { car.active = false; car.counted = false; }
    for (const pickup of pickups) pickup.active = false;
    // ONE LIFE mode: one life, but every point counts double.
    state.oneLife = mode === 'one-life';
    state.scoreMult = state.oneLife ? 2 : 1;
    state.maxLives = state.oneLife ? 1 : LIVES;
    state.distance = 0;
    state.score = 0;
    state.coins = 0;
    state.scoreDistance = 0;
    state.bonusScore = 0;
    state.combo = 0;
    state.nearMissTotal = 0;
    state.bonusTimer = 0;
    state.bonusText = '';
    state.crashes = [];
    // Medals are session achievements: they survive a reset so the title
    // screen and the next game over can list what has been earned.
    state.lives = state.maxLives;
    state.lap = 1;
    state.nitro = NITRO.max;
    state.nitroActive = false;
    state.finished = false;
    state.elapsed = 0;
    state.trafficTimer = TRAFFIC.interval;
    state.coinTimer = COIN.interval;
    state.nitroTimer = NITRO_PICKUP.interval;
  }

  function freeCar() {
    for (let index = 0; index < cars.length; index += 1) if (!cars[index].active) return cars[index];
    return null;
  }

  /** A medal is earned once per session; the same name twice is still one medal. */
  function awardMedal(name) {
    if (!state.medals.includes(name)) state.medals.push(name);
  }

  function freePickup() {
    for (let index = 0; index < pickups.length; index += 1) if (!pickups[index].active) return pickups[index];
    return null;
  }

  /** A traffic car some way ahead, in a lane that is not already busy at that distance. */
  function spawnTraffic() {
    const car = freeCar();
    if (car === null) return;
    const distance = state.distance + 1050 + random() * 450;
    const lane = LANES[Math.floor(random() * LANES.length)];
    for (const other of cars) {
      if (other.active && Math.abs(other.distance - distance) < 260 && Math.abs(other.x - (centreAt(distance) + lane)) < 90) return;
    }
    car.active = true;
    car.kind = KIND_TRAFFIC;
    car.distance = distance;
    car.x = centreAt(distance) + lane;
    car.speed = TRAFFIC.minSpeed + random() * (TRAFFIC.maxSpeed - TRAFFIC.minSpeed);
    car.color = TRAFFIC.colors[Math.floor(random() * TRAFFIC.colors.length)];
  }

  function spawnPickup(kind) {
    const pickup = freePickup();
    if (pickup === null) return;
    const distance = state.distance + 1050 + random() * 350;
    const lane = LANES[Math.floor(random() * LANES.length)];
    pickup.active = true;
    pickup.kind = kind;
    pickup.distance = distance;
    pickup.x = centreAt(distance) + lane + (random() - 0.5) * 40;
  }

  function cruiseSpeed() {
    return PLAYER.cruise + PLAYER.cruisePerLap * (state.lap - 1);
  }

  function playerBox() {
    return { x: player.x - PLAYER.width / 2, y: PLAYER_Y - PLAYER.height / 2, width: PLAYER.width, height: PLAYER.height };
  }

  /**
   * Advance one fixed step. `drive` is { steer: -1|0|1, gas, brake, nitro }.
   * In demo mode the road scrolls and traffic spawns, but nothing is scored and no life is lost,
   * so the title screen can show the race running behind it.
   */
  function step(dt, drive, demo) {
    let events = 0;
    state.elapsed += dt;
    if (player.invulnerable > 0) player.invulnerable -= dt;

    // Steering: lateral acceleration toward the held direction, with a little lean.
    // Fast in a bend, the car answers less: braking early keeps full steering,
    // so the corners reward braking before them instead of through them.
    const cruise = cruiseSpeed();
    const overCruise = Math.max(0, (player.speed - cruise) / PLAYER.maxBoost);
    const steerScale = 1 - 0.45 * Math.min(1, overCruise);
    player.vx += drive.steer * PLAYER.steerAccel * steerScale * dt;
    if (drive.steer === 0) player.vx *= Math.max(0, 1 - 8 * dt);
    player.vx = Math.max(-PLAYER.maxSteer * steerScale, Math.min(PLAYER.maxSteer * steerScale, player.vx));
    player.x += player.vx * dt;
    player.x = Math.max(40, Math.min(FIELD.width - 40, player.x));
    player.tilt += ((drive.steer * 0.16) - player.tilt) * Math.min(1, 10 * dt);

    // Speed: gas, brake, or ease back to the lap's cruise speed.
    if (drive.gas) player.speed += PLAYER.accel * dt;
    else if (drive.brake) player.speed -= PLAYER.brake * dt;
    else if (player.speed > cruise) player.speed = Math.max(cruise, player.speed - PLAYER.coast * dt);
    else if (player.speed < cruise) player.speed = Math.min(cruise, player.speed + PLAYER.coast * dt);
    const top = cruise + PLAYER.maxBoost;

    // Nitro: a held boost while the meter lasts.
    state.nitroActive = false;
    if (drive.nitro && state.nitro > 0 && !demo) {
      state.nitro = Math.max(0, state.nitro - NITRO.drain * dt);
      state.nitroActive = true;
    }
    let targetTop = state.nitroActive ? top * NITRO.boost : top;
    player.offRoad = !onRoad(player.x, state.distance);
    if (player.offRoad) targetTop = Math.min(targetTop, cruise * 0.55);
    player.speed = Math.max(PLAYER.minSpeed, Math.min(targetTop, player.speed));

    state.distance += player.speed * dt;
    if (!demo) {
      // Distance points, doubled while nitro burns; bonuses pile up on top;
      // the whole total doubles again in ONE LIFE mode.
      state.scoreDistance += player.speed * dt * SCORE.perUnit * (state.nitroActive ? SCORE.nitroMult : 1);
      state.score = (Math.floor(state.scoreDistance) + state.coins * COIN.points + (state.lap - 1) * SCORE.lapBonus + state.bonusScore) * state.scoreMult;
    }
    if (state.bonusTimer > 0) state.bonusTimer -= dt;

    // Lap line crossed: faster cruise, denser traffic, a bonus.
    const lap = lapAt(state.distance);
    if (lap !== state.lap) {
      state.lap = lap;
      if (!demo) {
        events |= EVENT_LAP;
        if (lap === 2) awardMedal('FIRST LAP');
      }
      if (lap > TOTAL_LAPS) {
        state.finished = true;
        if (!demo) awardMedal('FINISH');
        events |= EVENT_FINISH;
      }
    }

    // Spawning, paced by the lap.
    state.trafficTimer -= dt;
    if (state.trafficTimer <= 0) {
      spawnTraffic();
      const interval = Math.max(TRAFFIC.minInterval, TRAFFIC.interval * Math.pow(TRAFFIC.intervalScale, state.lap - 1));
      state.trafficTimer = interval * (0.75 + random() * 0.5);
    }
    state.coinTimer -= dt;
    if (state.coinTimer <= 0) {
      spawnPickup(KIND_COIN);
      state.coinTimer = COIN.interval * (0.6 + random() * COIN.intervalJitter);
    }
    state.nitroTimer -= dt;
    if (state.nitroTimer <= 0) {
      spawnPickup(KIND_NITRO);
      state.nitroTimer = NITRO_PICKUP.interval * (0.8 + random() * 0.4);
    }

    // Traffic drives on at its own speed; anything far behind is gone.
    for (const car of cars) {
      if (!car.active) continue;
      car.distance += car.speed * dt;
      car.x = centreAt(car.distance) + (car.x - centreAt(car.distance - car.speed * dt));
      if (car.distance < state.distance - 320) car.active = false;
      // A car just passed: if it went by close but never touched, that is a
      // near-miss — the chain grows and pays +50 times the chain. A wide pass
      // (150 or more) pays nothing, and each car can only count once.
      if (!car.counted && car.distance < state.distance) {
        car.counted = true;
        if (!demo) {
          const gap = Math.abs(car.x - player.x);
          if (gap >= PLAYER.width && gap < 150) {
            state.combo += 1;
            state.nearMissTotal += 1;
            const points = SCORE.nearMiss * state.combo;
            state.bonusScore += points;
            state.bonusText = `NEAR MISS +${points} ×${state.combo}`;
            state.bonusTimer = 2.5;
            events |= EVENT_NEAR_MISS;
            if (state.nearMissTotal === 3) awardMedal('NEAR-MISS ×3');
          }
        }
      }
    }
    for (const pickup of pickups) {
      if (!pickup.active) continue;
      if (pickup.distance < state.distance - 320) pickup.active = false;
    }

    if (demo) return events;

    // Pickups: coins add score, nitro refills the meter.
    const box = playerBox();
    for (const pickup of pickups) {
      if (!pickup.active) continue;
      const y = PLAYER_Y - (pickup.distance - state.distance) * 0.55;
      const pBox = { x: pickup.x - 18, y: y - 18, width: 36, height: 36 };
      if (overlaps(box, pBox)) {
        pickup.active = false;
        if (pickup.kind === KIND_COIN) {
          state.coins += 1;
          events |= EVENT_COIN;
          if (state.coins === 10) awardMedal('10 COINS');
        } else {
          state.nitro = Math.min(NITRO.max, state.nitro + NITRO_PICKUP.refill);
          events |= EVENT_NITRO;
        }
      }
    }

    // Traffic: a hit costs a life and a burst of speed, then a short shield.
    if (player.invulnerable <= 0) {
      for (const car of cars) {
        if (!car.active) continue;
        const y = PLAYER_Y - (car.distance - state.distance) * 0.55;
        const cBox = { x: car.x - TRAFFIC.width / 2, y: y - TRAFFIC.height / 2, width: TRAFFIC.width, height: TRAFFIC.height };
        if (overlaps(box, cBox)) {
          car.active = false;
          state.lives -= 1;
          player.speed *= 0.6;
          player.invulnerable = PLAYER.invulnerable;
          // The chain pays for risk, so a crash pays it back: reset to zero.
          state.combo = 0;
          state.bonusTimer = 0;
          state.crashes.push({ color: car.color, lap: state.lap, kmh: Math.round(player.speed * 0.42) });
          events |= EVENT_HIT;
          if (state.lives <= 0) events |= EVENT_OVER;
          break;
        }
      }
    }
    return events;
  }

  reset();
  return { state, reset, step, cruiseSpeed };
}
