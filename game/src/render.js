// Canvas rendering for Emberdeep: stone corridors lit by a lantern, a map
// that fills as you explore, and every screen drawn from the same palette.
// No images, no fonts to load: shapes, gradients and system type only.
import { cellHash } from './rng.js';

export const VIEW = { w: 1280, h: 720, hud: 62, panelX: 924, tile: 46 };

export const PALETTES = [
  { name: 'Ember Depths', floor: '#3a2c33', floorAlt: '#43323a', wall: '#6b4a52', wallTop: '#8a6268', wallEdge: '#2a1c22',
    accent: '#ffb347', gem: '#ffd166', glow: 'rgba(255,150,60,', bg: '#171016', speck: '#5a4250' },
  { name: 'Frost Vault', floor: '#26343f', floorAlt: '#2c3d4a', wall: '#4d6a7d', wallTop: '#7fa3b8', wallEdge: '#16222b',
    accent: '#8fe3ff', gem: '#aef1ff', glow: 'rgba(120,210,255,', bg: '#0d151d', speck: '#3d5568' },
  { name: 'Verdant Hollow', floor: '#2b3a2c', floorAlt: '#324433', wall: '#54684c', wallTop: '#7d9470', wallEdge: '#1a261b',
    accent: '#b8e986', gem: '#d8f79a', glow: 'rgba(160,230,120,', bg: '#101a11', speck: '#42563f' },
  { name: 'Violet Abyss', floor: '#322a44', floorAlt: '#3a3152', wall: '#5d4f80', wallTop: '#8674b3', wallEdge: '#1e1830',
    accent: '#d3a6ff', gem: '#ecc9ff', glow: 'rgba(190,130,255,', bg: '#130f22', speck: '#4a3f68' },
];

const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = '"Segoe UI", system-ui, -apple-system, sans-serif';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, fill = 'rgba(16,12,24,0.88)', stroke = 'rgba(255,196,110,0.35)') {
  rr(ctx, x, y, w, h, 14); ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke();
}

function text(ctx, str, x, y, size, color, align = 'left', font = SANS, weight = 600) {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}

export function fmtTime(sec) {
  sec = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

function cameraFor(state) {
  const { maze } = state.level;
  const vw = VIEW.panelX, vh = VIEW.h - VIEW.hud;
  const worldW = maze.cols * VIEW.tile, worldH = maze.rows * VIEW.tile;
  let camX = state.player.x * VIEW.tile - vw / 2;
  let camY = state.player.y * VIEW.tile - vh / 2;
  camX = worldW <= vw ? (worldW - vw) / 2 : Math.min(Math.max(camX, 0), worldW - vw);
  camY = worldH <= vh ? (worldH - vh) / 2 : Math.min(Math.max(camY, 0), worldH - vh);
  return { camX, camY, vw, vh };
}

function drawWorld(ctx, state, t) {
  const pal = state.palette;
  const { maze } = state.level;
  const { camX, camY, vw, vh } = cameraFor(state);
  const T = VIEW.tile;
  ctx.fillStyle = pal.bg; ctx.fillRect(0, VIEW.hud, vw, vh);
  ctx.save();
  ctx.beginPath(); ctx.rect(0, VIEW.hud, vw, vh); ctx.clip();
  ctx.translate(-camX, VIEW.hud - camY);
  const x0 = Math.max(0, Math.floor(camX / T) - 1), x1 = Math.min(maze.cols - 1, Math.ceil((camX + vw) / T) + 1);
  const y0 = Math.max(0, Math.floor(camY / T) - 1), y1 = Math.min(maze.rows - 1, Math.ceil((camY + vh) / T) + 1);
  // Floors: checker stone with per-cell speckles and the odd carved rune.
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    ctx.fillStyle = (x + y) % 2 ? pal.floor : pal.floorAlt;
    ctx.fillRect(x * T, y * T, T, T);
    ctx.fillStyle = pal.speck;
    for (let i = 0; i < 3; i++) {
      const hx = cellHash(x, y, i * 7 + 1), hy = cellHash(x, y, i * 13 + 2);
      ctx.globalAlpha = 0.35;
      ctx.fillRect(x * T + 5 + hx * (T - 10), y * T + 5 + hy * (T - 10), 2.4, 2.4);
    }
    ctx.globalAlpha = 1;
    if (cellHash(x, y, 99) > 0.93) {
      ctx.strokeStyle = pal.accent; ctx.globalAlpha = 0.28; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(x * T + T / 2, y * T + T / 2, 8, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x * T + T / 2, y * T + T / 2 - 8); ctx.lineTo(x * T + T / 2, y * T + T / 2 + 8); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }
  drawPickups(ctx, state, t);
  drawExitDoor(ctx, state, t);
  // Walls: raised stone bars with a lit top edge, pillars at every corner.
  const wallBar = (x, y, w, h) => {
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(x, y + 5, w, h);
    ctx.fillStyle = pal.wall; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = pal.wallTop; ctx.fillRect(x, y, w, Math.min(5, h));
    ctx.strokeStyle = pal.wallEdge; ctx.lineWidth = 1.4; ctx.strokeRect(x + 0.7, y + 0.7, w - 1.4, h - 1.4);
  };
  const th = 13;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const c = maze.at(x, y);
    if (c.walls.n) wallBar(x * T - th / 2, y * T - th / 2, T + th, th);
    if (c.walls.w) wallBar(x * T - th / 2, y * T - th / 2, th, T + th);
    if (y === maze.rows - 1 && c.walls.s) wallBar(x * T - th / 2, (y + 1) * T - th / 2, T + th, th);
    if (x === maze.cols - 1 && c.walls.e) wallBar((x + 1) * T - th / 2, y * T - th / 2, th, T + th);
  }
  for (const w of state.wardens) drawWarden(ctx, state, w, t);
  drawPlayer(ctx, state, t);
  drawParticles(ctx, state);
  // Lantern darkness: explored stone stays dimly remembered, the rest is night.
  const px = state.player.x * T, py = state.player.y * T;
  const radius = state.lantern * T;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const d = Math.hypot(x + 0.5 - state.player.x, y + 0.5 - state.player.y);
    const seen = state.explored.has(`${x},${y}`);
    let a = 0;
    if (d > state.lantern) a = seen ? 0.48 : 0.88;
    else if (d > state.lantern - 1.6) a = ((d - (state.lantern - 1.6)) / 1.6) * (seen ? 0.34 : 0.68);
    if (a > 0.01) { ctx.fillStyle = `rgba(5,4,14,${a})`; ctx.fillRect(x * T - 1, y * T - 1, T + 2, T + 2); }
  }
  const grad = ctx.createRadialGradient(px, py, radius * 0.25, px, py, radius * 1.25);
  grad.addColorStop(0, `${pal.glow}0.20)`);
  grad.addColorStop(0.55, `${pal.glow}0.05)`);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(px - radius * 1.3, py - radius * 1.3, radius * 2.6, radius * 2.6);
  ctx.restore();
  return { camX, camY };
}

function glowDot(ctx, x, y, r, color) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
}

function drawPickups(ctx, state, t) {
  const T = VIEW.tile, pal = state.palette;
  for (const g of state.level.gems) {
    if (g.taken) continue;
    const cx = (g.x + 0.5) * T, cy = (g.y + 0.5) * T + Math.sin(t * 2.4 + g.x * 1.7 + g.y) * 2.5;
    glowDot(ctx, cx, cy, 20, `${pal.glow}0.35)`);
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = pal.gem; ctx.fillRect(-6, -6, 12, 12);
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(-6, -6, 6, 6);
    ctx.restore();
  }
  for (const o of state.level.oils) {
    if (o.taken) continue;
    const cx = (o.x + 0.5) * T, cy = (o.y + 0.5) * T;
    glowDot(ctx, cx, cy, 24, 'rgba(255,170,60,0.4)');
    ctx.fillStyle = '#c96a1e'; rr(ctx, cx - 7, cy - 4, 14, 16, 5); ctx.fill();
    ctx.fillStyle = '#8a4a12'; ctx.fillRect(cx - 3, cy - 11, 6, 8);
    ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(cx, cy + 4, 3.4, 0, Math.PI * 2); ctx.fill();
  }
  for (const h of state.level.hearts) {
    if (h.taken) continue;
    const cx = (h.x + 0.5) * T, cy = (h.y + 0.5) * T + Math.sin(t * 3 + h.x) * 2;
    glowDot(ctx, cx, cy, 22, 'rgba(255,90,120,0.4)');
    drawHeart(ctx, cx, cy, 10, '#ff5d7e');
  }
  if (!state.hasKey) {
    const k = state.level.key;
    const cx = (k.x + 0.5) * T, cy = (k.y + 0.5) * T + Math.sin(t * 2) * 3;
    glowDot(ctx, cx, cy, 34, 'rgba(255,205,80,0.55)');
    drawKey(ctx, cx, cy, 1.15, t);
    text(ctx, 'SUN KEY', cx, cy + 26, 11, '#ffd970', 'center', SANS, 800);
  }
}

export function drawKey(ctx, cx, cy, s = 1, t = 0) {
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.5 + Math.sin(t * 1.6) * 0.08); ctx.scale(s, s);
  ctx.strokeStyle = '#ffd970'; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(-9, 0, 7, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-2, 0); ctx.lineTo(16, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(11, 7); ctx.moveTo(16, 0); ctx.lineTo(16, 9); ctx.stroke();
  ctx.restore();
}

export function drawHeart(ctx, cx, cy, s, color) {
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s / 10, s / 10);
  ctx.fillStyle = color; ctx.beginPath();
  ctx.moveTo(0, 7);
  ctx.bezierCurveTo(-11, -2, -7, -10, 0, -4);
  ctx.bezierCurveTo(7, -10, 11, -2, 0, 7);
  ctx.fill(); ctx.restore();
}

function drawExitDoor(ctx, state, t) {
  const T = VIEW.tile;
  const e = state.level.exit;
  const cx = (e.x + 0.5) * T, cy = (e.y + 0.5) * T;
  const open = state.hasKey;
  glowDot(ctx, cx, cy, open ? 58 : 40, open ? 'rgba(255,220,120,0.65)' : 'rgba(255,180,80,0.35)');
  // Stone arch with a sun disc: the way out, readable across the room.
  ctx.fillStyle = '#57424e'; rr(ctx, cx - 19, cy - 21, 38, 43, 16); ctx.fill();
  ctx.fillStyle = open ? '#ffe9a8' : '#3d2b38'; rr(ctx, cx - 13, cy - 15, 26, 37, 12); ctx.fill();
  if (open) {
    const g = ctx.createLinearGradient(cx, cy - 15, cx, cy + 22);
    g.addColorStop(0, '#fff6d8'); g.addColorStop(1, '#ffb347');
    ctx.fillStyle = g; rr(ctx, cx - 13, cy - 15, 26, 37, 12); ctx.fill();
  } else {
    ctx.strokeStyle = 'rgba(255,205,110,0.7)'; ctx.lineWidth = 2;
    for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(cx + i * 8, cy - 13); ctx.lineTo(cx + i * 8, cy + 20); ctx.stroke(); }
  }
  ctx.fillStyle = '#ffd970';
  ctx.beginPath(); ctx.arc(cx, cy - 24, 7 + Math.sin(t * 3) * 0.8, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffd970'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + t * 0.4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 10, cy - 24 + Math.sin(a) * 10);
    ctx.lineTo(cx + Math.cos(a) * 14, cy - 24 + Math.sin(a) * 14);
    ctx.stroke();
  }
  text(ctx, open ? 'EXIT OPEN' : 'SUN DOOR', cx, cy + 32, 11, '#ffd970', 'center', SANS, 800);
}

function drawPlayer(ctx, state, t) {
  const T = VIEW.tile;
  const x = state.player.x * T, y = state.player.y * T;
  const bob = state.player.moving ? Math.abs(Math.sin(t * 11)) * 2.4 : Math.sin(t * 2) * 0.8;
  if (state.player.invuln > 0 && Math.floor(t * 14) % 2 === 0) ctx.globalAlpha = 0.45;
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(x, y + 15, 13, 5, 0, 0, Math.PI * 2); ctx.fill();
  // Hooded lantern-bearer: teal cloak, cream face, swinging lantern.
  ctx.fillStyle = '#1f7a72';
  ctx.beginPath();
  ctx.moveTo(x - 12, y + 15 - bob); ctx.quadraticCurveTo(x - 13, y - 8 - bob, x, y - 13 - bob);
  ctx.quadraticCurveTo(x + 13, y - 8 - bob, x + 12, y + 15 - bob);
  ctx.quadraticCurveTo(x, y + 19 - bob, x - 12, y + 15 - bob); ctx.fill();
  ctx.fillStyle = '#2aa198';
  ctx.beginPath(); ctx.arc(x, y - 9 - bob, 10.5, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#ffe3c2';
  ctx.beginPath(); ctx.arc(x + state.player.face * 2, y - 7 - bob, 6.8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#26303a';
  ctx.beginPath(); ctx.arc(x + state.player.face * 3.4 - 2.4, y - 7.6 - bob, 1.25, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + state.player.face * 3.4 + 2.4, y - 7.6 - bob, 1.25, 0, Math.PI * 2); ctx.fill();
  const swing = Math.sin(t * (state.player.moving ? 7 : 2)) * 3;
  const lx = x + state.player.face * 15, ly = y + 4 - bob + swing * 0.4;
  glowDot(ctx, lx, ly, 30, 'rgba(255,190,90,0.65)');
  ctx.strokeStyle = '#5a3d1e'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(x + state.player.face * 8, y - 2 - bob); ctx.lineTo(lx, ly - 7); ctx.stroke();
  ctx.fillStyle = '#3a2a18'; rr(ctx, lx - 5.5, ly - 7, 11, 14, 3); ctx.fill();
  ctx.fillStyle = '#ffd970'; rr(ctx, lx - 3.4, ly - 4.6, 6.8, 9.4, 2); ctx.fill();
  ctx.globalAlpha = 1;
  if (state.hintUntil > state.elapsed) {
    const target = state.hasKey ? state.level.exit : state.level.key;
    const a = Math.atan2(target.y + 0.5 - state.player.y, target.x + 0.5 - state.player.x);
    ctx.save(); ctx.translate(x, y - 34 - bob); ctx.rotate(a);
    ctx.fillStyle = '#ffd970';
    ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-6, -6); ctx.lineTo(-3, 0); ctx.lineTo(-6, 6); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

function drawWarden(ctx, state, w, t) {
  const T = VIEW.tile;
  const x = w.x * T, y = w.y * T + Math.sin(t * 3.1 + w.seed) * 2.6;
  glowDot(ctx, x, y, 30, 'rgba(150,60,220,0.35)');
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath(); ctx.ellipse(x, y + 16, 12, 4.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#241a38';
  ctx.beginPath();
  ctx.moveTo(x - 13, y + 14);
  ctx.quadraticCurveTo(x - 15, y - 12, x, y - 17);
  ctx.quadraticCurveTo(x + 15, y - 12, x + 13, y + 14);
  for (let i = 0; i < 4; i++) ctx.lineTo(x + 9 - i * 6, y + 9 + (i % 2) * 5);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(190,130,255,0.65)'; ctx.lineWidth = 1.8; ctx.stroke();
  const look = Math.atan2(state.player.y - w.y, state.player.x - w.x);
  for (const s of [-4.6, 4.6]) {
    const ex = x + s + Math.cos(look) * 2, ey = y - 7 + Math.sin(look) * 1.6;
    glowDot(ctx, ex, ey, 7, w.chasing ? 'rgba(255,70,70,0.9)' : 'rgba(255,160,60,0.8)');
    ctx.fillStyle = w.chasing ? '#ff5d5d' : '#ffb347';
    ctx.beginPath(); ctx.arc(ex, ey, 2.3, 0, Math.PI * 2); ctx.fill();
  }
}

function drawParticles(ctx, state) {
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x * VIEW.tile, p.y * VIEW.tile, p.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawHud(ctx, state, t) {
  const pal = state.palette;
  ctx.fillStyle = '#100c1c'; ctx.fillRect(0, 0, VIEW.w, VIEW.hud);
  ctx.fillStyle = pal.accent; ctx.fillRect(0, VIEW.hud - 2, VIEW.w, 2);
  text(ctx, 'EMBERDEEP', 18, 21, 19, '#ffe9c4', 'left', SERIF, 700);
  text(ctx, `LEVEL ${state.levelNum} · ${pal.name.toUpperCase()} · ${state.difficulty.label}`, 18, 44, 12, '#b9aed6', 'left', SANS, 700);
  const low = state.timeLeft < 20 && state.mode === 'play';
  const items = [
    ['TIME', fmtTime(state.timeLeft), low && Math.floor(t * 3) % 2 ? '#ff5d5d' : '#ffffff'],
    ['STEPS', String(state.steps), '#ffffff'],
    ['GEMS', `${state.gemsGot}/${state.level.gems.length}`, pal.gem],
    ['SCORE', state.score.toLocaleString('en-US'), '#ffd970'],
  ];
  let x = 330;
  for (const [label, value, color] of items) {
    text(ctx, label, x, 18, 11, '#9a8fc0', 'left', SANS, 800);
    text(ctx, value, x, 42, 23, color, 'left', SANS, 800);
    x += label === 'SCORE' ? 150 : 118;
  }
  // Key + hearts, drawn as icons so the state reads at a glance.
  text(ctx, 'SUN KEY', x, 18, 11, '#9a8fc0', 'left', SANS, 800);
  if (state.hasKey) drawKey(ctx, x + 26, 42, 1, t);
  else { ctx.globalAlpha = 0.35; drawKey(ctx, x + 26, 42, 1, t); ctx.globalAlpha = 1; text(ctx, 'find it', x + 48, 42, 13, '#9a8fc0'); }
  x += 128;
  text(ctx, 'HEARTS', x, 18, 11, '#9a8fc0', 'left', SANS, 800);
  for (let i = 0; i < state.maxHearts; i++) {
    drawHeart(ctx, x + 13 + i * 27, 42, 11, i < state.hearts ? '#ff5d7e' : 'rgba(255,255,255,0.16)');
  }
  text(ctx, state.muted ? 'SOUND OFF (M)' : 'SOUND ON (M)', VIEW.w - 18, 20, 11.5, '#9a8fc0', 'right', SANS, 700);
  // Stamina for sprinting.
  const sx = VIEW.w - 168, sy = 40;
  rr(ctx, sx, sy, 150, 9, 4.5); ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
  rr(ctx, sx, sy, 150 * Math.max(0, Math.min(1, state.stamina)), 9, 4.5);
  ctx.fillStyle = state.stamina > 0.25 ? '#7ee2a8' : '#ffb347'; ctx.fill();
  text(ctx, 'SPRINT', sx - 8, sy + 4.5, 10.5, '#9a8fc0', 'right', SANS, 800);
}

function drawSidePanel(ctx, state, t) {
  const pal = state.palette;
  const x = VIEW.panelX;
  ctx.fillStyle = '#141021'; ctx.fillRect(x, VIEW.hud, VIEW.w - x, VIEW.h - VIEW.hud);
  ctx.fillStyle = 'rgba(255,196,110,0.35)'; ctx.fillRect(x, VIEW.hud, 2, VIEW.h - VIEW.hud);
  const px = x + 20, pw = VIEW.w - x - 40;
  const exploredPct = Math.round((state.explored.size / (state.level.maze.cols * state.level.maze.rows)) * 100);
  text(ctx, 'LANTERN MAP', px, VIEW.hud + 26, 16, '#ffe9c4', 'left', SERIF, 700);
  text(ctx, `fills as you explore · ${exploredPct}% charted`, px + pw, VIEW.hud + 26, 12, '#b9aed6', 'right', SANS, 600);
  // Minimap: charted corridors bright, uncharted stone dark, exit always marked.
  const { maze } = state.level;
  const mapY = VIEW.hud + 44, mapH = 300;
  const cell = Math.min(pw / maze.cols, mapH / maze.rows);
  const mw = cell * maze.cols, mh = cell * maze.rows;
  const mx = px + (pw - mw) / 2, my = mapY;
  rr(ctx, px - 6, mapY - 6, pw + 12, mh + 12, 12);
  ctx.fillStyle = '#0b0817'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,110,0.3)'; ctx.lineWidth = 1.4; ctx.stroke();
  for (let cy = 0; cy < maze.rows; cy++) for (let cx = 0; cx < maze.cols; cx++) {
    const seen = state.explored.has(`${cx},${cy}`);
    ctx.fillStyle = seen ? pal.floorAlt : '#191327';
    ctx.fillRect(mx + cx * cell, my + cy * cell, cell, cell);
  }
  ctx.strokeStyle = pal.wallTop; ctx.lineWidth = Math.max(1.6, cell * 0.16); ctx.lineCap = 'round';
  ctx.beginPath();
  for (let cy = 0; cy < maze.rows; cy++) for (let cx = 0; cx < maze.cols; cx++) {
    if (!state.explored.has(`${cx},${cy}`)) continue;
    const c = maze.at(cx, cy);
    const X = mx + cx * cell, Y = my + cy * cell;
    if (c.walls.n) { ctx.moveTo(X, Y); ctx.lineTo(X + cell, Y); }
    if (c.walls.w) { ctx.moveTo(X, Y); ctx.lineTo(X, Y + cell); }
    if (cy === maze.rows - 1 && c.walls.s) { ctx.moveTo(X, Y + cell); ctx.lineTo(X + cell, Y + cell); }
    if (cx === maze.cols - 1 && c.walls.e) { ctx.moveTo(X + cell, Y); ctx.lineTo(X + cell, Y + cell); }
  }
  ctx.stroke();
  const dot = (cx, cy, r, color) => {
    ctx.fillStyle = color; ctx.beginPath();
    ctx.arc(mx + (cx + 0.5) * cell, my + (cy + 0.5) * cell, r, 0, Math.PI * 2); ctx.fill();
  };
  for (const g of state.level.gems) if (!g.taken && state.explored.has(`${g.x},${g.y}`)) dot(g.x, g.y, 2.2, pal.gem);
  if (!state.hasKey && state.explored.has(`${state.level.key.x},${state.level.key.y}`)) {
    dot(state.level.key.x, state.level.key.y, 4.6, '#ffd970');
    text(ctx, 'KEY', mx + (state.level.key.x + 0.5) * cell, my + (state.level.key.y + 0.5) * cell - 11, 10, '#ffd970', 'center', SANS, 800);
  }
  const e = state.level.exit;
  const ex = mx + (e.x + 0.5) * cell, ey = my + (e.y + 0.5) * cell;
  glowDot(ctx, ex, ey, 16 + Math.sin(t * 4) * 3, 'rgba(255,210,90,0.8)');
  ctx.fillStyle = '#ffd970';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 4 : 8.5;
    const vx = ex + Math.cos(a) * r, vy = ey + Math.sin(a) * r;
    i ? ctx.lineTo(vx, vy) : ctx.moveTo(vx, vy);
  }
  ctx.closePath(); ctx.fill();
  text(ctx, 'EXIT', ex, Math.max(my + 9, ey - 15), 10.5, '#ffd970', 'center', SANS, 800);
  for (const w of state.wardens) {
    if (state.explored.has(`${Math.floor(w.x)},${Math.floor(w.y)}`)) dot(w.x - 0.5, w.y - 0.5, 3.6, '#ff5d5d');
  }
  const plx = mx + state.player.x * cell, ply = my + state.player.y * cell;
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(plx, ply, 6.5 + Math.sin(t * 5) * 1.2, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(plx, ply, 3.6, 0, Math.PI * 2); ctx.fill();
  text(ctx, 'YOU', plx, Math.max(my + 9, ply - 15), 10.5, '#ffffff', 'center', SANS, 800);
  // Objective, message, controls, best runs.
  let y = mapY + mh + 34;
  panel(ctx, px - 6, y - 20, pw + 12, 64, 'rgba(255,180,80,0.10)');
  text(ctx, 'OBJECTIVE', px + 8, y - 4, 11, '#ffb347', 'left', SANS, 800);
  const objective = state.hasKey
    ? 'Key in hand — reach the Sun Door!'
    : 'Find the Sun Key, then the Sun Door.';
  text(ctx, objective, px + 8, y + 18, 15.5, '#fff3da', 'left', SANS, 700);
  y += 76;
  if (state.message && state.elapsed < state.messageUntil) {
    text(ctx, state.message, px + pw / 2, y, 13.5, pal.accent, 'center', SANS, 700);
  }
  y += 26;
  const controls = [
    ['WASD / Arrows', 'move'], ['Click corridor', 'walk there'],
    ['Shift', 'sprint'], ['H', 'hint arrow (-40)'],
    ['P', 'pause'], ['R', 'restart level'], ['M', 'sound on/off'],
  ];
  text(ctx, 'CONTROLS', px, y, 11, '#9a8fc0', 'left', SANS, 800); y += 18;
  for (const [k, v] of controls) {
    text(ctx, k, px, y, 12.5, '#e8e2ff', 'left', SANS, 700);
    text(ctx, v, px + 132, y, 12.5, '#a99cc9', 'left', SANS, 500);
    y += 17;
  }
  y += 10;
  text(ctx, 'LEGEND', px, y, 11, '#9a8fc0', 'left', SANS, 800); y += 20;
  const legend = [
    ['#ffd970', 'Sun Key / Sun Door (star)'],
    [pal.gem, 'Gem — detours pay'],
    ['#ff5d5d', 'Warden — do not let it touch you'],
    ['#ffb347', 'Lantern oil — wider light'],
  ];
  for (const [color, label] of legend) {
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(px + 6, y, 4.6, 0, Math.PI * 2); ctx.fill();
    text(ctx, label, px + 20, y, 12.5, '#cfc4ee', 'left', SANS, 500);
    y += 18;
  }
}

function drawButtons(ctx, state) {
  for (const b of state.buttons) {
    const hover = state.hoverId === b.id;
    rr(ctx, b.x, b.y, b.w, b.h, 12);
    ctx.fillStyle = b.primary ? (hover ? '#ffc65e' : '#ffb347') : (hover ? 'rgba(255,220,170,0.22)' : 'rgba(255,255,255,0.08)');
    ctx.fill();
    ctx.strokeStyle = b.primary ? '#ffe2a8' : 'rgba(255,196,110,0.45)';
    ctx.lineWidth = 1.6; ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + (b.sub ? b.h / 2 - 10 : b.h / 2), b.labelSize || 18,
      b.primary ? '#3a2205' : '#fff3da', 'center', SANS, 800);
    if (b.sub) text(ctx, b.sub, b.x + b.w / 2, b.y + b.h / 2 + 14, 12.5,
      b.primary ? '#6b4510' : '#b9aed6', 'center', SANS, 600);
  }
}

function drawTitle(ctx, state, t) {
  ctx.fillStyle = 'rgba(8,6,18,0.55)'; ctx.fillRect(0, VIEW.hud, VIEW.panelX, VIEW.h - VIEW.hud);
  const cx = VIEW.panelX / 2;
  panel(ctx, cx - 360, 100, 720, 560, 'rgba(15,11,28,0.92)');
  text(ctx, 'EMBERDEEP', cx, 168, 58, '#ffe9c4', 'center', SERIF, 700);
  text(ctx, 'T H E   L A N T E R N   M A Z E', cx, 206, 15, '#ffb347', 'center', SANS, 800);
  text(ctx, 'Every level is a new seeded maze. Find the Sun Key, open the Sun Door,', cx, 242, 16.5, '#e8e2ff', 'center', SANS, 500);
  text(ctx, 'and escape before the clock dies. Wardens hunt the dark between.', cx, 266, 16.5, '#e8e2ff', 'center', SANS, 500);
  const features = ['Map fills as you explore', 'Gems reward detours', 'Wrong turns cost time'];
  features.forEach((f, i) => {
    const fx = cx - 230 + i * 230;
    ctx.fillStyle = '#ffd970'; ctx.beginPath(); ctx.arc(fx - 74, 300, 3.4, 0, Math.PI * 2); ctx.fill();
    text(ctx, f, fx - 64, 300, 13.5, '#cfc4ee', 'left', SANS, 600);
  });
  text(ctx, 'CHOOSE YOUR DESCENT', cx, 342, 12, '#9a8fc0', 'center', SANS, 800);
  drawButtons(ctx, state);
  text(ctx, 'WASD / arrows or click a corridor to walk  ·  Shift sprint  ·  H hint', cx, 618, 13.5, '#a99cc9', 'center', SANS, 500);
  if (state.best.length) {
    text(ctx, `Best run: ${state.best[0].score.toLocaleString('en-US')} pts · reached level ${state.best[0].level}`, cx, 642, 13.5, '#ffd970', 'center', SANS, 700);
  }
}

function drawEndPanel(ctx, state, t) {
  ctx.fillStyle = 'rgba(8,6,18,0.6)'; ctx.fillRect(0, VIEW.hud, VIEW.panelX, VIEW.h - VIEW.hud);
  const cx = VIEW.panelX / 2;
  panel(ctx, cx - 330, 96, 660, 560, 'rgba(15,11,28,0.94)');
  const won = state.mode === 'clear' || state.mode === 'win';
  text(ctx, state.endTitle, cx, 172, 42, won ? '#ffe9a8' : '#ffb0b0', 'center', SERIF, 700);
  text(ctx, state.endSub, cx, 208, 16, '#e8e2ff', 'center', SANS, 500);
  const rows = state.endRows;
  let y = 246;
  for (const [label, value] of rows) {
    text(ctx, label, cx - 220, y, 16, '#b9aed6', 'left', SANS, 600);
    text(ctx, value, cx + 220, y, 16, '#ffffff', 'right', SANS, 800);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx - 220, y + 15); ctx.lineTo(cx + 220, y + 15); ctx.stroke();
    y += 31;
  }
  if (state.best.length) {
    y += 8;
    text(ctx, 'BEST RUNS ON THIS DEVICE', cx, y, 11.5, '#9a8fc0', 'center', SANS, 800); y += 24;
    state.best.slice(0, 3).forEach((b, i) => {
      text(ctx, `${i + 1}.  ${b.score.toLocaleString('en-US')} pts`, cx - 150, y, 14.5, i === 0 ? '#ffd970' : '#cfc4ee', 'left', SANS, 700);
      text(ctx, `level ${b.level} · ${b.difficulty}`, cx + 150, y, 14.5, '#a99cc9', 'right', SANS, 500);
      y += 22;
    });
  }
  drawButtons(ctx, state);
}

export function drawGame(ctx, state, t) {
  drawWorld(ctx, state, t);
  drawHud(ctx, state, t);
  drawSidePanel(ctx, state, t);
  if (state.mode === 'title') drawTitle(ctx, state, t);
  else if (state.mode === 'pause') {
    ctx.fillStyle = 'rgba(8,6,18,0.62)'; ctx.fillRect(0, VIEW.hud, VIEW.panelX, VIEW.h - VIEW.hud);
    const cx = VIEW.panelX / 2;
    panel(ctx, cx - 240, 220, 480, 300, 'rgba(15,11,28,0.94)');
    text(ctx, 'PAUSED', cx, 282, 40, '#ffe9c4', 'center', SERIF, 700);
    text(ctx, 'The lantern waits. The clock does not run.', cx, 322, 15, '#cfc4ee', 'center', SANS, 500);
    drawButtons(ctx, state);
  } else if (state.mode !== 'play') drawEndPanel(ctx, state, t);
  if (state.flash > 0) {
    ctx.fillStyle = `rgba(255,70,70,${Math.min(0.32, state.flash)})`;
    ctx.fillRect(0, VIEW.hud, VIEW.panelX, VIEW.h - VIEW.hud);
  }
}
