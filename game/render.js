// Drawing only: the world's state and the current screen in, pixels out. The 1280x720 playfield
// is scaled to fit the window and centred, the margin filled with the backdrop colour. Flat
// shapes and canvas text for the HUD and the panels; the winding road is drawn as one strip per
// screen row, so its curves, edges and centre dashes follow the track exactly.
import { FIELD, FONT, PALETTE, PLAYER, PLAYER_Y, PX_PER_UNIT, TOTAL_LAPS } from './config.js';
import { HALF_WIDTH, centreAt, distanceAtRow, nextFinishLine, screenY } from './track.js';
import { KIND_COIN, KIND_NITRO } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 640, top: 110, line: 36, bottom: 76 };
const STRIP = 6;
/** Traffic colours, by their hex, so the HUD can name the nearest car. */
const COLOR_NAMES = { '#ff4757': 'red', '#ffa502': 'orange', '#eccc68': 'yellow', '#a55eea': 'purple', '#ff6b81': 'pink', '#2ed573': 'green' };
/** Faint stars outside the road, fixed in screen space, scrolling slowly with distance. */
const STARS = [];
for (let index = 0; index < 46; index += 1) {
  const seed = index * 2654435761;
  STARS.push({ x: ((seed >>> 7) % 1280), y: ((seed >>> 13) % 720), size: 1 + ((seed >>> 19) % 2) });
}

function cachedLabel(prefix) {
  let value = -1;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const scoreLabel = cachedLabel('SCORE ');
  const finalLabel = cachedLabel('SCORE ');
  const bestLabel = cachedLabel('BEST ');

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function drawHeart(x, y, size, color) {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(x, y + size * 0.55);
    context.bezierCurveTo(x - size, y - size * 0.35, x - size * 0.45, y - size, x, y - size * 0.35);
    context.bezierCurveTo(x + size * 0.45, y - size, x + size, y - size * 0.35, x, y + size * 0.55);
    context.fill();
  }

  function drawCar(x, y, color, tilt, glow) {
    context.save();
    context.translate(x, y);
    context.rotate(tilt);
    if (glow) {
      context.shadowColor = glow;
      context.shadowBlur = 22;
    }
    // Body.
    context.fillStyle = color;
    roundRect(-PLAYER.width / 2, -PLAYER.height / 2, PLAYER.width, PLAYER.height, 9);
    context.fill();
    context.shadowBlur = 0;
    // Cabin and windshield.
    context.fillStyle = 'rgba(10, 10, 30, 0.85)';
    roundRect(-16, -18, 32, 26, 5);
    context.fill();
    context.fillStyle = 'rgba(160, 220, 255, 0.9)';
    roundRect(-14, -16, 28, 9, 3);
    context.fill();
    // Rear wing and wheels.
    context.fillStyle = 'rgba(10, 10, 30, 0.9)';
    context.fillRect(-PLAYER.width / 2 - 2, PLAYER.height / 2 - 12, 8, 16);
    context.fillRect(PLAYER.width / 2 - 6, PLAYER.height / 2 - 12, 8, 16);
    context.fillRect(-PLAYER.width / 2 - 2, -PLAYER.height / 2 - 4, 8, 16);
    context.fillRect(PLAYER.width / 2 - 6, -PLAYER.height / 2 - 4, 8, 16);
    context.fillStyle = '#1a1a2e';
    context.fillRect(-PLAYER.width / 2 + 2, PLAYER.height / 2 - 8, PLAYER.width - 4, 5);
    // Headlights, pointing up the track.
    context.fillStyle = '#fff7c0';
    context.beginPath();
    context.arc(-13, -PLAYER.height / 2 + 3, 4, 0, Math.PI * 2);
    context.arc(13, -PLAYER.height / 2 + 3, 4, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function roundRect(x, y, width, height, radius) {
    context.beginPath();
    context.moveTo(x + radius, y);
    context.lineTo(x + width - radius, y);
    context.arcTo(x + width, y, x + width, y + radius, radius);
    context.lineTo(x + width, y + height - radius);
    context.arcTo(x + width, y + height, x + width - radius, y + height, radius);
    context.lineTo(x + radius, y + height);
    context.arcTo(x, y + height, x, y + height - radius, radius);
    context.lineTo(x, y + radius);
    context.arcTo(x, y, x + radius, y, radius);
    context.closePath();
  }

  function drawRoad(state) {
    const playerDistance = state.distance;
    // Ground and stars.
    context.fillStyle = PALETTE.ground;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = 'rgba(180, 180, 255, 0.35)';
    for (const star of STARS) {
      const y = (star.y + playerDistance * 0.12) % FIELD.height;
      context.fillRect(star.x, y, star.size, star.size);
    }
    // Asphalt, one strip per row, so the road winds with the centreline.
    for (let y = 0; y < FIELD.height; y += STRIP) {
      const d = distanceAtRow(y, playerDistance);
      const centre = centreAt(d);
      const band = Math.floor(d / 240) % 2 === 0;
      context.fillStyle = band ? PALETTE.asphalt : PALETTE.asphaltAlt;
      context.fillRect(centre - HALF_WIDTH, y, HALF_WIDTH * 2, STRIP + 1);
      // Centre dashes.
      if (Math.floor(d / 150) % 2 === 0) {
        context.fillStyle = PALETTE.centreLine;
        context.fillRect(centre - 3, y, 6, STRIP + 1);
      }
    }
    // Neon edges, as two glowing polylines following the centreline.
    for (const side of [-1, 1]) {
      context.beginPath();
      for (let y = 0; y <= FIELD.height; y += 12) {
        const d = distanceAtRow(y, playerDistance);
        const x = centreAt(d) + side * HALF_WIDTH;
        if (y === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.strokeStyle = side < 0 ? PALETTE.edgeLeft : PALETTE.edgeRight;
      context.lineWidth = 5;
      context.shadowColor = context.strokeStyle;
      context.shadowBlur = 14;
      context.stroke();
      context.shadowBlur = 0;
    }
    // The finish line: a chequered band across the road when one is in view.
    const finish = nextFinishLine(playerDistance);
    const finishY = screenY(finish, playerDistance);
    if (finishY > -20 && finishY < FIELD.height + 20) {
      const centre = centreAt(finish);
      const square = 26;
      for (let index = 0; index < Math.floor((HALF_WIDTH * 2) / square); index += 1) {
        context.fillStyle = index % 2 === 0 ? '#f2f2ff' : '#14142a';
        context.fillRect(centre - HALF_WIDTH + index * square, finishY - 6, square, 12);
      }
      text('FINISH', centre, finishY - 18, 20, '#f2f2ff', 'center');
    }
  }

  function drawPickups(state) {
    for (const pickup of state.pickups) {
      if (!pickup.active) continue;
      const y = screenY(pickup.distance, state.distance);
      if (y < -40 || y > FIELD.height + 40) continue;
      if (pickup.kind === KIND_COIN) {
        const spin = Math.abs(Math.cos(state.elapsed * 4 + pickup.distance * 0.01));
        context.fillStyle = PALETTE.coin;
        context.beginPath();
        context.arc(pickup.x, y, 15, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = '#8a6d00';
        context.beginPath();
        context.ellipse(pickup.x, y, 15 * (0.25 + 0.75 * spin), 15, 0, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = PALETTE.coin;
        context.beginPath();
        context.arc(pickup.x, y, 8, 0, Math.PI * 2);
        context.fill();
      } else {
        // Nitro pickup: a cyan bolt in a ring.
        context.strokeStyle = PALETTE.nitro;
        context.lineWidth = 3;
        context.shadowColor = PALETTE.nitro;
        context.shadowBlur = 12;
        context.beginPath();
        context.arc(pickup.x, y, 17, 0, Math.PI * 2);
        context.stroke();
        context.shadowBlur = 0;
        context.fillStyle = PALETTE.nitro;
        context.beginPath();
        context.moveTo(pickup.x + 3, y - 13);
        context.lineTo(pickup.x - 7, y + 2);
        context.lineTo(pickup.x - 1, y + 2);
        context.lineTo(pickup.x - 3, y + 13);
        context.lineTo(pickup.x + 7, y - 2);
        context.lineTo(pickup.x + 1, y - 2);
        context.closePath();
        context.fill();
      }
    }
  }

  function drawTraffic(state) {
    for (const car of state.cars) {
      if (!car.active) continue;
      const y = screenY(car.distance, state.distance);
      if (y < -90 || y > FIELD.height + 90) continue;
      drawCar(car.x, y, car.color, 0, null);
    }
  }

  function drawPlayer(state) {
    const player = state.player;
    // Blink while invulnerable after a hit: hidden on every other tenth of a second.
    if (player.invulnerable > 0 && Math.floor(state.elapsed * 10) % 2 === 0) return;
    drawCar(player.x, PLAYER_Y, PALETTE.player, player.tilt, PALETTE.player);
    // Nitro flame while boosting.
    if (state.nitroActive) {
      context.fillStyle = '#7df9ff';
      context.beginPath();
      context.moveTo(player.x - 10, PLAYER_Y + PLAYER.height / 2);
      context.lineTo(player.x, PLAYER_Y + PLAYER.height / 2 + 26 + Math.random() * 10);
      context.lineTo(player.x + 10, PLAYER_Y + PLAYER.height / 2);
      context.closePath();
      context.fill();
    }
  }

  /** The closest traffic car ahead, as a readable line — or "clear" when none is near. */
  function nearestThreat(state) {
    let best = null;
    let bestAhead = Infinity;
    for (const car of state.cars) {
      if (!car.active) continue;
      const ahead = car.distance - state.distance;
      if (ahead < -100 || ahead > 900) continue;
      if (ahead < bestAhead) { bestAhead = ahead; best = car; }
    }
    if (best === null) return 'NEAREST: clear';
    const closing = Math.max(1, state.player.speed - best.speed);
    const seconds = Math.max(0, bestAhead / closing).toFixed(1);
    return `NEAREST: ${COLOR_NAMES[best.color] || 'car'} ${seconds} s`;
  }

  /** True when the road bends sharply in the next stretch ahead. */
  function sharpBendAhead(state) {
    const d = state.distance;
    return Math.abs(centreAt(d + 1000) - centreAt(d)) > 60;
  }

  function drawHud(state) {
    // Dark strips behind the HUD rows, drawn before the text, so the numbers
    // stay readable when a car passes under them (the cover must read at 768x480).
    context.fillStyle = 'rgba(7, 7, 26, 0.55)';
    context.fillRect(0, 0, FIELD.width, 96);
    context.fillRect(0, FIELD.height - 104, FIELD.width, 104);
    // Lives, top left: one heart each (one heart in ONE LIFE mode).
    for (let index = 0; index < state.maxLives; index += 1) {
      const color = index < state.lives ? '#ff2d55' : 'rgba(255, 45, 85, 0.25)';
      drawHeart(36 + index * 36, 44, 13, color);
    }
    // ONE LIFE mode badge, under the hearts.
    if (state.oneLife) text('ONE LIFE ×2', 36, 84, 20, PALETTE.danger, 'left');
    // Score, top centre.
    text(scoreLabel(state.score), FIELD.width / 2, 52, 34, PALETTE.text, 'center');
    // Risk chain, under the score: the bonus just earned, or the live combo.
    if (state.bonusTimer > 0) text(state.bonusText, FIELD.width / 2, 84, 22, PALETTE.coin, 'center');
    else if (state.combo > 0) text(`x${state.combo} COMBO`, FIELD.width / 2, 84, 22, PALETTE.coin, 'center');
    // Nitro doubles the distance score while it burns.
    if (state.nitroActive) text('NITRO ×2', FIELD.width - 36, 84, 20, '#7df9ff', 'right');
    // Lap, top right.
    const lap = Math.min(state.lap, TOTAL_LAPS);
    text(`LAP ${lap}/${TOTAL_LAPS}`, FIELD.width - 36, 52, 34, PALETTE.text, 'right');
    // Speed, bottom centre, with a nitro meter under it.
    const kmh = Math.round(state.player.speed * 0.42);
    text(`${kmh} km/h`, FIELD.width / 2, FIELD.height - 26, 34, state.nitroActive ? '#7df9ff' : PALETTE.text, 'center');
    // Nearest threat, bottom left: the closest car ahead and how soon it reaches the player.
    text(nearestThreat(state), 36, FIELD.height - 26, 20, PALETTE.muted, 'left');
    // A bend ahead at high speed: braking early keeps full steering.
    const cruise = PLAYER.cruise + PLAYER.cruisePerLap * (state.lap - 1);
    if (state.player.speed > cruise && sharpBendAhead(state)) {
      text('BRAKE FOR THE BEND!', FIELD.width / 2, FIELD.height - 112, 20, PALETTE.danger, 'center');
    }
    const barWidth = 220;
    const barX = FIELD.width / 2 - barWidth / 2;
    const barY = FIELD.height - 16;
    context.fillStyle = 'rgba(255, 255, 255, 0.18)';
    context.fillRect(barX, barY, barWidth, 8);
    context.fillStyle = state.nitro > 0 ? PALETTE.nitro : 'rgba(0, 229, 255, 0.25)';
    context.fillRect(barX, barY, barWidth * (state.nitro / 100), 8);
    text('NITRO [SPACE]', FIELD.width / 2, FIELD.height - 68, 14, PALETTE.muted, 'center');
  }

  function drawPanel(lines, prompt, top) {
    const panelTop = top === undefined ? PANEL.top : top;
    const height = panelTop + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    context.fillStyle = 'rgba(8, 8, 26, 0.88)';
    context.fillRect(x, panelTop, PANEL.width, height - panelTop);
    context.strokeStyle = PALETTE.edgeRight;
    context.lineWidth = 2;
    context.strokeRect(x, panelTop, PANEL.width, height - panelTop);
    lines.forEach((line, index) => {
      text(line.text, FIELD.width / 2, panelTop + 58 + index * PANEL.line, line.size, line.color, 'center');
    });
    if (prompt) text(prompt, FIELD.width / 2, height - 26, 22, PALETTE.text, 'center');
  }

  function drawTitle(state, best) {
    context.fillStyle = 'rgba(7, 7, 26, 0.55)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.save();
    context.shadowColor = PALETTE.edgeLeft;
    context.shadowBlur = 30;
    text('NEON RUSH', FIELD.width / 2, 130, 84, '#ffffff', 'center');
    context.restore();
    text('A five-lap neon race on the S-CURVE CIRCUIT', FIELD.width / 2, 178, 24, PALETTE.muted, 'center');
    const titleLines = [
      { text: '5 LAPS · 6 TRAFFIC COLOURS · 2 MODES · SPEED RISES EVERY LAP', size: 20, color: PALETTE.coin },
      { text: 'Steer with ARROWS or WASD  •  Gas UP, Brake DOWN', size: 20, color: PALETTE.text },
      { text: 'SPACE for NITRO — refill it with the cyan bolts', size: 20, color: PALETTE.text },
      { text: 'Dodge the traffic, grab the coins, cross the line 5 times', size: 20, color: PALETTE.text },
      { text: 'Press 2 for ONE LIFE — 1 life, score ×2', size: 20, color: PALETTE.danger },
    ];
    if (state.medals.length > 0) titleLines.push({ text: `MEDALS: ${state.medals.join(' · ')}`, size: 18, color: PALETTE.muted });
    titleLines.push({ text: `BEST ${best}`, size: 22, color: PALETTE.coin });
    drawPanel(titleLines, 'PRESS ENTER OR CLICK TO RACE', 215);
  }

  function drawPaused() {
    context.fillStyle = 'rgba(7, 7, 26, 0.6)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    drawPanel([
      { text: 'PAUSED', size: 44, color: PALETTE.text },
    ], 'PRESS P OR ENTER TO CONTINUE');
  }

  function drawOver(state, best) {
    context.fillStyle = 'rgba(7, 7, 26, 0.62)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const won = state.finished;
    const lines = [
      { text: won ? 'RACE COMPLETE!' : 'GAME OVER', size: 46, color: won ? PALETTE.coin : PALETTE.danger },
      { text: won ? `You finished all ${TOTAL_LAPS} laps!` : 'Out of lives — the traffic wins this time.', size: 20, color: PALETTE.text },
      { text: finalLabel(state.score), size: 30, color: PALETTE.text },
      { text: bestLabel(best), size: 22, color: PALETTE.coin },
      { text: `Laps ${Math.min(state.lap, TOTAL_LAPS)}/${TOTAL_LAPS}  •  Coins ${state.coins}`, size: 20, color: PALETTE.muted },
    ];
    // Why you died: the last three crashes, named by the car that hit the player.
    if (!won && state.crashes.length > 0) {
      lines.push({ text: 'WHY YOU DIED', size: 20, color: PALETTE.danger });
      const recent = state.crashes.slice(-3).reverse();
      recent.forEach((crash, index) => {
        const name = COLOR_NAMES[crash.color] || 'car';
        const label = index === 0 ? 'LAST CRASH: ' : '';
        lines.push({ text: `${label}${name} car · LAP ${crash.lap} · ${crash.kmh} km/h`, size: 18, color: PALETTE.text });
      });
    }
    if (state.medals.length > 0) {
      lines.push({ text: `MEDALS: ${state.medals.join(' · ')}`, size: 18, color: PALETTE.coin });
    }
    drawPanel(lines, 'PRESS R OR CLICK TO RACE AGAIN');
  }

  function draw(state, screen, best) {
    resize();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawRoad(state);
    drawPickups(state);
    drawTraffic(state);
    drawPlayer(state);
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) drawHud(state);
    if (screen === SCREEN_TITLE) drawTitle(state, best);
    else if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_OVER) drawOver(state, best);
  }

  return { draw, resize };
}
