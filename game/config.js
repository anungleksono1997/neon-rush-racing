// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical area;
// the renderer scales it to the window, so no rule below depends on the screen size.
// Neon Rush: a vertical top-down neon racer. The road scrolls under the car; the car's screen
// position stays near the bottom while its distance along the winding track grows.
export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Screen y of the player's car; world units ahead of it map upward at PX_PER_UNIT. */
export const PLAYER_Y = 560;
export const PX_PER_UNIT = 0.55;

/** One lap of track, in world units; the finish line sits at every multiple of this. */
export const LAP_LENGTH = 6000;
export const TOTAL_LAPS = 5;

export const PLAYER = {
  width: 46,
  height: 74,
  steerAccel: 2600,
  maxSteer: 540,
  cruise: 420,
  cruisePerLap: 55,
  maxBoost: 95,
  accel: 300,
  brake: 620,
  coast: 130,
  minSpeed: 140,
  invulnerable: 2.0,
};

export const LIVES = 3;

/** Traffic cars: slower than the player's cruise, so the player catches up to them. */
export const TRAFFIC = {
  width: 46,
  height: 74,
  minSpeed: 225,
  maxSpeed: 330,
  interval: 1.15,
  intervalScale: 0.9,
  minInterval: 0.55,
  colors: ['#ff4757', '#ffa502', '#eccc68', '#a55eea', '#ff6b81', '#2ed573'],
};

export const COIN = {
  radius: 15,
  points: 25,
  interval: 1.25,
  intervalJitter: 0.7,
};

export const NITRO_PICKUP = {
  radius: 17,
  refill: 40,
  interval: 6.0,
};

export const NITRO = {
  max: 100,
  drain: 42,
  boost: 1.55,
};

export const SCORE = {
  perUnit: 0.1,
  lapBonus: 500,
  /** A close pass: +50 times the current near-miss chain. */
  nearMiss: 50,
  /** Distance score is multiplied by this while nitro is active. */
  nitroMult: 2,
};

/** How many cars and pickups can exist at once; the pools are allocated once, at boot. */
export const POOL_SIZE = 48;

export const PALETTE = {
  backdrop: '#07071a',
  ground: '#0b0b22',
  asphalt: '#1d1d33',
  asphaltAlt: '#23233d',
  edgeLeft: '#ff2d95',
  edgeRight: '#00e5ff',
  centreLine: '#ffe66d',
  player: '#00e5ff',
  playerTrim: '#ff2d95',
  coin: '#ffd32a',
  nitro: '#00e5ff',
  panel: '#10102a',
  text: '#f2f2ff',
  muted: '#9a9ac2',
  danger: '#ff4757',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'neon-rush.best';
