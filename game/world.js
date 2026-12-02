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

function overlaps(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + b.height > b.y;
}

export function createWorld(random) {
  const player = {
    x: FIELD.width / 2, vx: 0, speed: 0, invulnerable: 0, tilt: 0, offRoad: false,
  };
  const cars = [];
  for (let index = 0; index < POOL_SIZE; index += 1) {
    cars.push({ active: false, kind: KIND_TRAFFIC, distance: 0, x: 0, speed: 0, color: '#ff4757' });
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
  };

  function reset() {
    player.x = FIELD.width / 2;
    player.vx = 0;
    player.speed = PLAYER.cruise;
    player.invulnerable = 0;
    player.tilt = 0;
    player.offRoad = false;
    for (const car of cars) car.active = false;
    for (const pickup of pickups) pickup.active = false;
    state.distance = 0;
    state.score = 0;
    state.coins = 0;
    state.lives = LIVES;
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
    player.vx += drive.steer * PLAYER.steerAccel * dt;
    if (drive.steer === 0) player.vx *= Math.max(0, 1 - 8 * dt);
    player.vx = Math.max(-PLAYER.maxSteer, Math.min(PLAYER.maxSteer, player.vx));
    player.x += player.vx * dt;
    player.x = Math.max(40, Math.min(FIELD.width - 40, player.x));
    player.tilt += ((drive.steer * 0.16) - player.tilt) * Math.min(1, 10 * dt);

    // Speed: gas, brake, or ease back to the lap's cruise speed.
    const cruise = cruiseSpeed();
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
    if (!demo) state.score = Math.floor(state.distance * SCORE.perUnit) + state.coins * COIN.points + (state.lap - 1) * SCORE.lapBonus;

    // Lap line crossed: faster cruise, denser traffic, a bonus.
    const lap = lapAt(state.distance);
    if (lap !== state.lap) {
      state.lap = lap;
      if (!demo) events |= EVENT_LAP;
      if (lap > TOTAL_LAPS) {
        state.finished = true;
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
