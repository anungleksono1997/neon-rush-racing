// The screenshot scenes behind ?shot=start|play|end. Each one plays the real rules forward from
// a fresh world for a fixed number of steps, steered by a simple autopilot (look ahead each lane
// the car could take, keep clear of traffic, chase a coin when that is safe), so the frame is
// what a short game really looks like and the same seed always gives the same frame.
import { FIELD, STEP } from './config.js';
import { EVENT_FINISH, EVENT_OVER, KIND_COIN } from './world.js';
import { LANES, centreAt } from './track.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 24;
const END_LIMIT_SECONDS = 600;
const SAMPLE = 1 / 30;
/**
 * How far ahead, in seconds, the autopilot looks: the play scene's pilot looks well ahead and
 * keeps all its lives; the end scene's looks only a moment ahead, so it is caught out once the
 * traffic thickens, as a hurried player is.
 */
const HORIZON_PLAY = 1.2;
const HORIZON_END = 0.15;

/** The lateral target (a lane offset) the autopilot steers toward from this state. */
function pickLane(state, horizon, careful) {
  const player = state.player;
  const lookDistance = state.distance + player.speed * horizon;
  const playerOffset = player.x - centreAt(state.distance);
  let bestLane = 0;
  let bestScore = -Infinity;
  for (const lane of LANES) {
    const targetX = centreAt(lookDistance) + lane;
    let score = -Math.abs(targetX - player.x) * 0.01;
    for (const car of state.cars) {
      if (!car.active) continue;
      const ahead = car.distance - state.distance;
      // Cars from just behind the player (still being passed) to well ahead all matter:
      // one at the player's own distance is the one about to be hit.
      if (ahead < -150 || ahead > player.speed * horizon + 400) continue;
      // Compare lane offsets, not absolute x: both cars follow the road's curve.
      const gap = Math.abs((car.x - centreAt(car.distance)) - lane);
      if (gap < 75) score -= (75 - gap) * 0.4;
      // A car almost on top of the player is urgent whatever the lane math says.
      if (ahead < 260 && gap < 90) score -= (90 - gap) * 0.6;
    }
    for (const pickup of state.pickups) {
      if (!pickup.active) continue;
      const ahead = pickup.distance - state.distance;
      if (ahead < -150 || ahead > player.speed * horizon + 400) continue;
      if (Math.abs((pickup.x - centreAt(pickup.distance)) - lane) < 60) score += pickup.kind === KIND_COIN ? 6 : 4;
    }
    // Crossing a lane a car occupies while it is alongside is a hit: penalise any target
    // lane on the far side of such a car from where the player is now. A reckless pilot
    // does not look for this and changes lanes straight into the traffic.
    if (careful) for (const car of state.cars) {
      if (!car.active) continue;
      const ahead = car.distance - state.distance;
      if (Math.abs(ahead) > 200) continue;
      const toCar = (car.x - centreAt(car.distance)) - playerOffset;
      const toLane = lane - playerOffset;
      if (toCar * toLane > 0 && Math.abs(toCar) < Math.abs(toLane)) score -= 60;
    }
    if (score > bestScore) {
      bestScore = score;
      bestLane = lane;
    }
  }
  return { lane: bestLane, score: bestScore };
}

function autopilot(state, horizon, reckless) {
  const { lane, score } = pickLane(state, horizon, !reckless);
  const targetX = centreAt(state.distance + 180) + lane;
  const centre = state.player.x;
  const steer = targetX > centre + 12 ? 1 : targetX < centre - 12 ? -1 : 0;
  // Boxed in: brake and let the traffic pull away instead of forcing a lane change.
  // A reckless pilot never brakes.
  const brake = !reckless && score < -45;
  return { steer, gas: !brake, brake, nitro: false };
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and return the
 * screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      world.step(STEP, autopilot(world.state, HORIZON_PLAY), true);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  const horizon = name === 'end' ? HORIZON_END : HORIZON_PLAY;
  const reckless = name === 'end';
  let events = 0;
  for (let index = 0; index < limit / STEP; index += 1) {
    events = world.step(STEP, autopilot(world.state, horizon, reckless), false);
    if (events & (EVENT_OVER | EVENT_FINISH)) break;
  }
  if (name === 'end' && !(events & EVENT_OVER)) {
    // A lucky run survived: try again with an even shorter look-ahead.
    world.reset();
    for (let index = 0; index < limit / STEP; index += 1) {
      events = world.step(STEP, autopilot(world.state, 0.12, true), false);
      if (events & (EVENT_OVER | EVENT_FINISH)) break;
    }
  }
  const over = world.state.lives === 0 || world.state.finished;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
}
