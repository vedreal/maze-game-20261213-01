// Emberdeep — The Lantern Maze. Game state, input and rules.
// Find the Sun Key, open the Sun Door, escape before the clock dies.
// Gems reward detours; wardens and the timer make wrong turns cost.
import { planLevel, findPath, collides } from './maze.js';
import { drawGame, PALETTES, VIEW, fmtTime } from './render.js';
import { SoundBank } from './audio.js';
import { makeRng } from './rng.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const sound = new SoundBank();
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const FINAL_LEVEL = 8;

export const DIFFICULTIES = {
  wanderer: { id: 'wanderer', label: 'WANDERER', cols: 15, rows: 11, wardens: 1, lantern: 5.4, timePerCell: 2.6, wardenSpeed: 1.35, scoreMul: 1 },
  delver: { id: 'delver', label: 'DELVER', cols: 19, rows: 13, wardens: 2, lantern: 4.7, timePerCell: 2.1, wardenSpeed: 1.6, scoreMul: 1.5 },
  nightmare: { id: 'nightmare', label: 'NIGHTMARE', cols: 23, rows: 15, wardens: 3, lantern: 4.0, timePerCell: 1.7, wardenSpeed: 1.85, scoreMul: 2.2 },
};

const state = {
  mode: 'title', difficulty: DIFFICULTIES.delver, levelNum: 1, palette: PALETTES[0],
  level: null, player: { x: 0.5, y: 0.5, face: 1, moving: false, invuln: 0 },
  wardens: [], explored: new Set(), particles: [], buttons: [], hoverId: null,
  hasKey: false, gemsGot: 0, steps: 0, score: 0, levelStartScore: 0,
  hearts: 3, maxHearts: 3, timeLeft: 0, elapsed: 0, lantern: 4.7, oilUntil: 0,
  stamina: 1, hintUntil: -1, message: '', messageUntil: 0, flash: 0,
  endTitle: '', endSub: '', endRows: [], best: loadBest(), muted: false,
  clickPath: null, lastCell: '', gemChain: 0, runSeed: params.get('seed') || String(Date.now() % 100000),
};

function loadBest() {
  try { return JSON.parse(localStorage.getItem('emberdeep-best') || '[]'); } catch { return []; }
}
function saveBest() {
  const entry = { score: state.score, level: state.levelNum, difficulty: state.difficulty.label };
  state.best = [...state.best, entry].sort((a, b) => b.score - a.score).slice(0, 5);
  try { localStorage.setItem('emberdeep-best', JSON.stringify(state.best)); } catch { /* private mode */ }
}

function say(msg, secs = 3.2) {
  state.message = msg; state.messageUntil = state.elapsed + secs;
  statusEl.textContent = msg;
}

function startLevel(levelNum, keepScore = true) {
  const d = state.difficulty;
  state.levelNum = levelNum;
  state.palette = PALETTES[(levelNum - 1) % PALETTES.length];
  const cols = d.cols + Math.min(6, levelNum - 1);
  const rows = d.rows + Math.min(4, Math.floor((levelNum - 1) / 2));
  state.level = planLevel(cols, rows, `${state.runSeed}:${d.id}:${levelNum}`);
  state.player = { x: state.level.start.x + 0.5, y: state.level.start.y + 0.5, face: 1, moving: false, invuln: 0 };
  state.hasKey = false; state.gemsGot = 0; state.steps = 0;
  state.hearts = state.maxHearts; state.stamina = 1; state.clickPath = null;
  state.explored = new Set(); state.particles = []; state.flash = 0; state.gemChain = 0;
  state.lantern = d.lantern; state.oilUntil = 0; state.hintUntil = -1;
  if (!keepScore) state.score = 0;
  state.levelStartScore = state.score;
  state.timeLeft = Math.round(state.level.routeLength * d.timePerCell + 25);
  state.levelTime = state.timeLeft;
  const rng = makeRng(`${state.runSeed}:wardens:${levelNum}`);
  const spawns = [...state.level.wardenSpawns];
  rng.shuffle(spawns);
  const count = Math.min(spawns.length, d.wardens + Math.floor((levelNum - 1) / 3));
  state.wardens = spawns.slice(0, count).map((s, i) => ({
    x: s.x + 0.5, y: s.y + 0.5, path: null, repath: i * 0.17, chasing: false,
    seed: i * 2.39, speed: Math.min(2.35, d.wardenSpeed + (levelNum - 1) * 0.06),
  }));
  revealAround(state.player.x, state.player.y, 3);
  state.lastCell = `${state.level.start.x},${state.level.start.y}`;
  setMode('play');
  say(levelNum === 1 ? 'Find the Sun Key. The map fills as you go.' : `${state.palette.name}. Level ${levelNum} of ${FINAL_LEVEL}.`);
}

function revealAround(px, py, radius) {
  const { maze } = state.level;
  for (let y = Math.floor(py - radius); y <= py + radius; y++) {
    for (let x = Math.floor(px - radius); x <= px + radius; x++) {
      if (maze.at(x, y) && Math.hypot(x + 0.5 - px, y + 0.5 - py) <= radius) state.explored.add(`${x},${y}`);
    }
  }
}

function burst(x, y, color, n = 16, speed = 1.6) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = (0.3 + Math.random() * 0.7) * speed;
    state.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.5,
      life: 0.55 + Math.random() * 0.5, maxLife: 1, size: 2 + Math.random() * 3, color,
    });
  }
}

function addScore(points, x, y, color = '#ffd970') {
  const gained = Math.round(points * state.difficulty.scoreMul);
  state.score += gained;
  if (x !== undefined) burst(x, y, color, 10, 1.1);
  return gained;
}

function endLevel(won, reason) {
  const timeBonus = won ? Math.ceil(state.timeLeft) * 5 : 0;
  const gemBonus = state.gemsGot * 25;
  if (won) state.score += Math.round((timeBonus + 300) * state.difficulty.scoreMul);
  const exploredPct = Math.round((state.explored.size / (state.level.maze.cols * state.level.maze.rows)) * 100);
  state.endRows = [
    ['Level', `${state.levelNum} · ${state.palette.name}`],
    ['Time left', fmtTime(state.timeLeft)],
    ['Steps taken', String(state.steps)],
    ['Gems', `${state.gemsGot} / ${state.level.gems.length}  (+${gemBonus})`],
    ['Map charted', `${exploredPct}%`],
    ...(won ? [['Escape bonus', `+${Math.round((timeBonus + 300) * state.difficulty.scoreMul)}`]] : []),
    ['Total score', state.score.toLocaleString('en-US')],
  ];
  if (won && state.levelNum >= FINAL_LEVEL) {
    state.endTitle = 'YOU ESCAPED EMBERDEEP';
    state.endSub = 'Eight mazes, one lantern, and dawn at last. The Sun Door closes behind you.';
    saveBest(); sound.win(); setMode('win');
  } else if (won) {
    state.endTitle = 'LEVEL CLEAR';
    state.endSub = reason || 'The Sun Door swings wide. Deeper, then.';
    sound.win(); setMode('clear');
  } else {
    state.endTitle = 'THE LANTERN GOES OUT';
    state.endSub = reason;
    saveBest(); sound.lose(); setMode('lose');
  }
  burst(state.player.x, state.player.y, '#ffd970', 42, 2.6);
}

function setMode(mode) {
  state.mode = mode;
  const cx = VIEW.panelX / 2;
  if (mode === 'title') {
    const cards = [
      ['wanderer', 'WANDERER', 'Gentle · 1 warden'],
      ['delver', 'DELVER', 'The true descent · 2 wardens'],
      ['nightmare', 'NIGHTMARE', 'Vast dark · 3 wardens'],
    ];
    state.buttons = cards.map(([id, label, sub], i) => ({
      id: `diff:${id}`, label, sub, x: cx - 330 + i * 228, y: 368, w: 212, h: 92,
      primary: id === 'delver', labelSize: 19,
    })).concat([{ id: 'howto', label: 'ENTER = DELVER', x: cx - 130, y: 486, w: 260, h: 48, primary: false, labelSize: 14 }]);
  } else if (mode === 'clear') {
    state.buttons = [
      { id: 'next', label: `DESCEND TO LEVEL ${state.levelNum + 1}`, x: cx - 190, y: 548, w: 380, h: 50, primary: true },
      { id: 'menu', label: 'MENU', x: cx - 90, y: 600, w: 180, h: 42, primary: false, labelSize: 15 },
    ];
  } else if (mode === 'win' || mode === 'lose') {
    state.buttons = [
      { id: 'again', label: mode === 'win' ? 'PLAY AGAIN' : 'TRY THIS LEVEL AGAIN', x: cx - 190, y: 548, w: 380, h: 50, primary: true },
      { id: 'menu', label: 'MENU', x: cx - 90, y: 600, w: 180, h: 42, primary: false, labelSize: 15 },
    ];
  } else if (mode === 'pause') {
    state.buttons = [
      { id: 'resume', label: 'RESUME', x: cx - 150, y: 356, w: 300, h: 54, primary: true },
      { id: 'restart', label: 'RESTART LEVEL', x: cx - 150, y: 422, w: 300, h: 48, primary: false, labelSize: 16 },
      { id: 'menu', label: 'MENU', x: cx - 150, y: 480, w: 300, h: 48, primary: false, labelSize: 16 },
    ];
  } else state.buttons = [];
}

function pressButton(id) {
  sound.ensure(); sound.click();
  if (id.startsWith('diff:')) {
    state.difficulty = DIFFICULTIES[id.slice(5)];
    state.runSeed = params.get('seed') || String(Date.now() % 100000);
    state.score = 0; startLevel(1, false); sound.startDrone();
  } else if (id === 'howto') {
    state.difficulty = DIFFICULTIES.delver; state.score = 0; startLevel(1, false); sound.startDrone();
  } else if (id === 'next') startLevel(state.levelNum + 1);
  else if (id === 'again') {
    if (state.mode === 'win') { state.score = 0; startLevel(1, false); }
    else { state.score = state.levelStartScore; startLevel(state.levelNum); }
  } else if (id === 'resume') setMode('play');
  else if (id === 'restart') { state.score = state.levelStartScore; startLevel(state.levelNum); }
  else if (id === 'menu') { startLevel(1, false); setMode('title'); }
}

// ---- input: keyboard and mouse both drive the lantern-bearer ----
const keys = new Set();
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  keys.add(k);
  sound.ensure();
  if (k === 'm') { state.muted = sound.toggleMute(); say(state.muted ? 'Sound off.' : 'Sound on.'); }
  if (state.mode === 'title' && (k === 'enter' || k === ' ')) pressButton('howto');
  else if (state.mode === 'play' && (k === 'p' || k === 'escape')) setMode('pause');
  else if (state.mode === 'pause' && (k === 'p' || k === 'escape' || k === 'enter')) setMode('play');
  else if ((state.mode === 'play' || state.mode === 'pause') && k === 'r') { state.score = state.levelStartScore; startLevel(state.levelNum); }
  else if (state.mode === 'play' && k === 'h') useHint();
  else if (state.mode === 'clear' && k === 'enter') pressButton('next');
  else if ((state.mode === 'win' || state.mode === 'lose') && k === 'enter') pressButton('again');
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

function useHint() {
  if (state.score < 40) { say('A hint costs 40 points. Gather gems first.'); return; }
  state.score -= 40;
  state.hintUntil = state.elapsed + 4;
  say(state.hasKey ? 'The arrow points to the Sun Door.' : 'The arrow points to the Sun Key.');
  sound.click();
}

function canvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * (VIEW.w / rect.width),
    y: (e.clientY - rect.top) * (VIEW.h / rect.height),
  };
}
canvas.addEventListener('mousemove', (e) => {
  const p = canvasPoint(e);
  const hit = state.buttons.find((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
  state.hoverId = hit ? hit.id : null;
  canvas.style.cursor = hit ? 'pointer' : 'crosshair';
});
canvas.addEventListener('click', (e) => {
  sound.ensure();
  const p = canvasPoint(e);
  const hit = state.buttons.find((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
  if (hit) { pressButton(hit.id); return; }
  if (state.mode !== 'play' || p.x >= VIEW.panelX || p.y < VIEW.hud) return;
  // Click a corridor and the bearer walks the shortest route there.
  const { maze } = state.level;
  const vw = VIEW.panelX, vh = VIEW.h - VIEW.hud, T = VIEW.tile;
  let camX = state.player.x * T - vw / 2, camY = state.player.y * T - vh / 2;
  camX = maze.cols * T <= vw ? (maze.cols * T - vw) / 2 : Math.min(Math.max(camX, 0), maze.cols * T - vw);
  camY = maze.rows * T <= vh ? (maze.rows * T - vh) / 2 : Math.min(Math.max(camY, 0), maze.rows * T - vh);
  const tx = Math.floor((p.x + camX) / T), ty = Math.floor((p.y - VIEW.hud + camY) / T);
  const path = findPath(maze, Math.floor(state.player.x), Math.floor(state.player.y), tx, ty);
  if (path && path.length > 1) { state.clickPath = path.slice(1); sound.click(); }
});

// ---- simulation ----
function movePlayer(dt) {
  const p = state.player;
  let dx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
  let dy = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
  if (dx || dy) state.clickPath = null;
  else if (state.clickPath && state.clickPath.length) {
    const target = state.clickPath[0];
    const tx = target.x + 0.5 - p.x, ty = target.y + 0.5 - p.y;
    if (Math.hypot(tx, ty) < 0.09) state.clickPath.shift();
    else { dx = tx; dy = ty; }
  }
  const len = Math.hypot(dx, dy);
  p.moving = len > 0;
  if (!p.moving) return;
  dx /= len; dy /= len;
  if (Math.abs(dx) > 0.2) p.face = dx > 0 ? 1 : -1;
  const sprinting = (keys.has('shift')) && state.stamina > 0.02;
  const speed = sprinting ? 5.3 : 3.45;
  if (sprinting) state.stamina = Math.max(0, state.stamina - dt * 0.32);
  const radius = 0.3, maze = state.level.maze;
  const nx = p.x + dx * speed * dt, ny = p.y + dy * speed * dt;
  let moved = false;
  if (!collides(maze, nx, p.y, radius)) { p.x = nx; moved = true; }
  if (!collides(maze, p.x, ny, radius)) { p.y = ny; moved = true; }
  if (!moved && Math.random() < dt * 4) sound.bump();
  const cellKey = `${Math.floor(p.x)},${Math.floor(p.y)}`;
  if (cellKey !== state.lastCell) {
    state.lastCell = cellKey; state.steps++;
    sound.step();
    if (Math.random() < 0.5) burst(p.x, p.y + 0.32, 'rgba(200,180,160,0.8)', 2, 0.35);
  }
}

function updateWardens(dt) {
  const maze = state.level.maze;
  for (const w of state.wardens) {
    const distToPlayer = Math.hypot(w.x - state.player.x, w.y - state.player.y);
    const wasChasing = w.chasing;
    w.chasing = distToPlayer < 4.6;
    if (w.chasing && !wasChasing) { sound.wardenNear(); say('A warden has your scent. Run, or break its line around corners.'); }
    w.repath -= dt;
    if (w.repath <= 0 || !w.path || !w.path.length) {
      w.repath = 0.45;
      let target;
      if (w.chasing) target = { x: Math.floor(state.player.x), y: Math.floor(state.player.y) };
      else {
        const rng = makeRng(`${state.runSeed}:wander:${Math.floor(state.elapsed * 2)}:${w.seed}`);
        target = { x: Math.max(0, Math.min(maze.cols - 1, Math.floor(w.x) + rng.int(-5, 5))),
                   y: Math.max(0, Math.min(maze.rows - 1, Math.floor(w.y) + rng.int(-5, 5))) };
      }
      const path = findPath(maze, Math.floor(w.x), Math.floor(w.y), target.x, target.y);
      w.path = path ? path.slice(1) : [];
    }
    if (w.path && w.path.length) {
      const t = w.path[0];
      const dx = t.x + 0.5 - w.x, dy = t.y + 0.5 - w.y;
      const d = Math.hypot(dx, dy);
      const speed = w.speed * (w.chasing ? 1.18 : 0.72);
      if (d < 0.08) w.path.shift();
      else { w.x += (dx / d) * speed * dt; w.y += (dy / d) * speed * dt; }
    }
    if (distToPlayer < 0.52 && state.player.invuln <= 0) hurtPlayer(w);
  }
}

function hurtPlayer(w) {
  state.hearts--;
  state.player.invuln = 1.6;
  state.flash = 0.32;
  state.gemChain = 0;
  sound.hurt();
  burst(state.player.x, state.player.y, '#ff5d7e', 20, 2);
  const dx = state.player.x - w.x, dy = state.player.y - w.y;
  const d = Math.hypot(dx, dy) || 1;
  const nx = state.player.x + (dx / d) * 0.7, ny = state.player.y + (dy / d) * 0.7;
  if (!collides(state.level.maze, nx, state.player.y, 0.3)) state.player.x = nx;
  if (!collides(state.level.maze, state.player.x, ny, 0.3)) state.player.y = ny;
  state.clickPath = null;
  if (state.hearts <= 0) endLevel(false, 'The wardens snuffed your lantern. The maze keeps its key tonight.');
  else say(`A warden struck you. ${state.hearts} heart${state.hearts === 1 ? '' : 's'} left.`);
}

function checkPickups() {
  const p = state.player;
  const near = (c) => Math.hypot(c.x + 0.5 - p.x, c.y + 0.5 - p.y) < 0.55;
  for (const g of state.level.gems) {
    if (!g.taken && near(g)) {
      g.taken = true; state.gemsGot++;
      state.gemChain++;
      const gained = addScore(25 + Math.min(50, state.gemChain * 5), g.x + 0.5, g.y + 0.5, state.palette.gem);
      sound.gem(state.gemChain);
      if (state.gemsGot % 5 === 0) say(`${state.gemsGot} gems. Detours pay in Emberdeep. (+${gained})`);
    }
  }
  for (const o of state.level.oils) {
    if (!o.taken && near(o)) {
      o.taken = true; state.oilUntil = state.elapsed + 18;
      addScore(15, o.x + 0.5, o.y + 0.5, '#ffb347'); sound.oil();
      say('Lantern oil. Your light reaches farther for a while.');
    }
  }
  for (const h of state.level.hearts) {
    if (!h.taken && near(h) && state.hearts < state.maxHearts) {
      h.taken = true; state.hearts++;
      sound.heart(); burst(h.x + 0.5, h.y + 0.5, '#ff5d7e', 16, 1.4);
      say('A heart restored.');
    }
  }
  if (!state.hasKey && near(state.level.key)) {
    state.hasKey = true;
    addScore(150, state.level.key.x + 0.5, state.level.key.y + 0.5);
    sound.key();
    say('Sun Key claimed. Now the Sun Door, marked with a star on your map.');
  }
  if (near(state.level.exit)) {
    if (state.hasKey) { sound.doorOpen(); endLevel(true); }
    else if (state.elapsed - (state.lockedAt || -9) > 2.5) {
      state.lockedAt = state.elapsed;
      sound.doorLocked();
      say('The Sun Door is locked. It wants the Sun Key first.');
    }
  }
}

function update(dt) {
  state.elapsed += dt;
  for (const p of state.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 1.6 * dt; p.life -= dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  state.flash = Math.max(0, state.flash - dt * 0.7);
  if (state.mode !== 'play') return;
  state.timeLeft -= dt;
  if (state.timeLeft <= 0) {
    state.timeLeft = 0;
    endLevel(false, 'Time died before you did. The corridors fold shut in the dark.');
    return;
  }
  state.player.invuln = Math.max(0, state.player.invuln - dt);
  if (!keys.has('shift')) state.stamina = Math.min(1, state.stamina + dt * 0.22);
  const targetLantern = state.difficulty.lantern + (state.elapsed < state.oilUntil ? 1.7 : 0)
    + Math.sin(state.elapsed * 7.3) * 0.07;
  state.lantern += (targetLantern - state.lantern) * Math.min(1, dt * 5);
  movePlayer(dt);
  revealAround(state.player.x, state.player.y, 3);
  updateWardens(dt);
  if (state.mode === 'play') checkPickups();
}

// ---- screenshot staging: ?shot=cover|title|frost|win renders a real,
// deterministic moment of the game for the entry's screenshots. ----
function stageShot(kind) {
  state.runSeed = params.get('seed') || 'emberdeep-1';
  state.difficulty = DIFFICULTIES.delver;
  const placeOnRoute = (fraction, toKeyOnly) => {
    const { start, key, exit, maze } = state.level;
    const route = toKeyOnly
      ? findPath(maze, start.x, start.y, key.x, key.y)
      : findPath(maze, start.x, start.y, key.x, key.y)
          .concat(findPath(maze, key.x, key.y, exit.x, exit.y).slice(1));
    const idx = Math.min(route.length - 1, Math.floor(route.length * fraction));
    for (let i = 0; i <= idx; i += 2) revealAround(route[i].x + 0.5, route[i].y + 0.5, 2.6);
    state.player.x = route[idx].x + 0.5; state.player.y = route[idx].y + 0.5;
    state.player.face = 1; state.player.moving = true;
    state.steps = idx + 14;
    return route;
  };
  if (kind === 'title') {
    startLevel(1, false); setMode('title');
    state.best = [{ score: 4820, level: 5, difficulty: 'DELVER' }];
    revealAround(state.player.x, state.player.y, 4);
  } else if (kind === 'frost') {
    state.score = 2640; startLevel(6);
    const route = placeOnRoute(0.92, true);
    state.gemsGot = 9; state.timeLeft = 74; state.hearts = 2;
    state.level.gems.slice(0, 9).forEach((g) => { g.taken = true; });
    if (state.wardens[0]) {
      const behind = route[Math.max(0, route.length - 12)];
      state.wardens[0].x = behind.x + 0.5; state.wardens[0].y = behind.y + 0.5;
      state.wardens[0].chasing = true;
    }
    say('The Sun Key glows ahead. Run!');
    state.messageUntil = 999;
  } else if (kind === 'win') {
    state.score = 6910; startLevel(FINAL_LEVEL);
    state.hasKey = true; state.gemsGot = 18; state.steps = 231; state.timeLeft = 96;
    state.level.gems.slice(0, 18).forEach((g) => { g.taken = true; });
    placeOnRoute(0.97, false); state.steps = 231;
    state.best = [
      { score: 7340, level: 8, difficulty: 'DELVER' },
      { score: 4820, level: 5, difficulty: 'DELVER' },
      { score: 3115, level: 4, difficulty: 'WANDERER' },
    ];
    endLevel(true);
    state.best = [
      { score: state.score, level: 8, difficulty: 'DELVER' },
      { score: 4820, level: 5, difficulty: 'DELVER' },
      { score: 3115, level: 4, difficulty: 'WANDERER' },
    ];
  } else { // cover: mid-escape, key in hand, map well charted
    state.score = 1875; startLevel(5);
    placeOnRoute(0.58, false);
    state.hasKey = true; state.gemsGot = 11; state.timeLeft = 102; state.hearts = 3;
    state.level.gems.slice(0, 11).forEach((g) => { g.taken = true; });
    burst(state.player.x, state.player.y - 0.4, '#ffd166', 14, 1.2);
    say('Key in hand — follow the star.');
    state.messageUntil = 999;
  }
  state.elapsed = 40;
}

if (SHOT) stageShot(SHOT);
else { startLevel(1, false); setMode('title'); }

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!SHOT) update(dt);
  drawGame(ctx, state, SHOT ? 2.35 : now / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
