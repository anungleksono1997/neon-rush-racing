// The track itself: one winding road defined by a centreline that is a pure function of
// distance along it, so the road, the traffic lanes and the finish line all agree about where
// the road is at any point. The car drives "up" the track; distance grows as the race goes on.
import { FIELD, LAP_LENGTH, PLAYER_Y, PX_PER_UNIT } from './config.js';

/** Half the road's width, in pixels. */
export const HALF_WIDTH = 210;
/** The three lane offsets from the centreline. */
export const LANES = [-132, 0, 132];

/** The road's centre x at a distance `d` along the track. */
export function centreAt(d) {
  return FIELD.width / 2 + 170 * Math.sin(d * 0.00042) + 80 * Math.sin(d * 0.00013 + 1.7);
}

/** Screen y for a point `d` units along the track, given the player's distance. */
export function screenY(d, playerDistance) {
  return PLAYER_Y - (d - playerDistance) * PX_PER_UNIT;
}

/** Distance along the track for a screen row `y`, given the player's distance. */
export function distanceAtRow(y, playerDistance) {
  return playerDistance + (PLAYER_Y - y) / PX_PER_UNIT;
}

/** True when the screen x `x` is on the asphalt at track distance `d`. */
export function onRoad(x, d) {
  return Math.abs(x - centreAt(d)) <= HALF_WIDTH - 8;
}

/** Distance of the next finish line at or after `d` (a multiple of the lap length). */
export function nextFinishLine(d) {
  return Math.ceil(d / LAP_LENGTH) * LAP_LENGTH;
}

/** Which lap the distance `d` belongs to (1-based). */
export function lapAt(d) {
  return Math.floor(d / LAP_LENGTH) + 1;
}
