// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the traffic pattern. ?shot=start|play|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, LIVES, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_COIN, EVENT_FINISH, EVENT_HIT, EVENT_LAP, EVENT_NITRO, EVENT_OVER } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_ONE_LIFE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { centreAt } from './track.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  // The same small hook the live game offers, so the staged scenes can be inspected too.
  window.NEONRUSH = {
    get state() { return world.state; },
    get screen() { return scene.screen; },
    get best() { return scene.best; },
    start() {},
  };
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame(mode) {
    world.reset(mode);
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.unlock();
    audio.click();
    announce(world.state.oneLife
      ? 'Racing. One life, 5 laps, score times 2.'
      : `Racing. ${LIVES} lives, 5 laps.`);
  }

  function endGame(won) {
    screen = SCREEN_OVER;
    audio.engineOff();
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(won
      ? `Race complete. Score ${world.state.score}. Best ${best}.`
      : `Game over. Score ${world.state.score}. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      audio.setMuted(!audio.isMuted());
      announce(audio.isMuted() ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_ONE_LIFE && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame('one-life');
    else if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_RESTART && (screen === SCREEN_OVER || screen === SCREEN_PLAY)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.engineOff();
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Racing.');
    }
  }

  // On the title screen the race runs itself behind the panel, steered toward the road's centre.
  function titleDrive() {
    const centre = world.state.player.x;
    const target = centreAt(world.state.distance + 180);
    return {
      steer: target > centre + 12 ? 1 : target < centre - 12 ? -1 : 0,
      gas: true, brake: false, nitro: false,
    };
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, titleDrive(), true);
      return;
    }
    const events = world.step(STEP, {
      steer: input.steer(), gas: input.gas(), brake: input.brake(), nitro: input.nitro(),
    }, false);
    if (events & EVENT_HIT) {
      audio.crash();
      announce(world.state.lives === 1 ? 'Crash. 1 life left.' : `Crash. ${world.state.lives} lives left.`);
    }
    if (events & EVENT_COIN) audio.coin();
    if (events & EVENT_NITRO) audio.nitroPickup();
    if (events & EVENT_LAP) {
      audio.lap();
      announce(`Lap ${world.state.lap}.`);
    }
    if (events & EVENT_FINISH) {
      audio.finish();
      endGame(true);
    } else if (events & EVENT_OVER) endGame(false);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
      if (screen === SCREEN_PLAY) {
        audio.engine(world.state.player.speed / 700, world.state.nitroActive);
      }
    } else {
      accumulator = 0;
      audio.engineOff();
    }
    renderer.draw(world.state, screen, best);
  }

  // A small hook for automated play-testing: the state, the screen, and start.
  window.NEONRUSH = {
    get state() { return world.state; },
    get screen() { return screen; },
    get best() { return best; },
    start: startGame,
  };

  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
