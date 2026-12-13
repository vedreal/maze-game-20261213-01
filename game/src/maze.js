// Maze generation and pathfinding for Emberdeep.
// A maze is a grid of cells; each cell knows its four walls. Generation is a
// recursive backtracker (a perfect maze), then a few walls are braided away
// to make loops, so a wrong turn is a detour rather than a dead stop and a
// warden can be shaken off around a corner.
import { makeRng } from './rng.js';

export const DIRS = [
  { x: 0, y: -1, wall: 'n', opp: 's' },
  { x: 1, y: 0, wall: 'e', opp: 'w' },
  { x: 0, y: 1, wall: 's', opp: 'n' },
  { x: -1, y: 0, wall: 'w', opp: 'e' },
];

export function generateMaze(cols, rows, seed, braid = 0.12) {
  const rng = makeRng(seed);
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      cells.push({ x, y, walls: { n: true, e: true, s: true, w: true }, visited: false });
    }
  }
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? null : cells[y * cols + x]);
  const stack = [at(0, 0)];
  at(0, 0).visited = true;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const options = DIRS
      .map((d) => ({ d, cell: at(cur.x + d.x, cur.y + d.y) }))
      .filter((o) => o.cell && !o.cell.visited);
    if (!options.length) { stack.pop(); continue; }
    const { d, cell } = rng.pick(options);
    cur.walls[d.wall] = false;
    cell.walls[d.opp] = false;
    cell.visited = true;
    stack.push(cell);
  }
  // Braid: knock through some dead-end walls to create loops and shortcuts.
  for (const cell of cells) {
    const open = DIRS.filter((d) => !cell.walls[d.wall]).length;
    if (open === 1 && rng.next() < braid * 3) {
      const closed = DIRS.filter((d) => cell.walls[d.wall] && at(cell.x + d.x, cell.y + d.y));
      if (closed.length) {
        const d = rng.pick(closed);
        cell.walls[d.wall] = false;
        at(cell.x + d.x, cell.y + d.y).walls[d.opp] = false;
      }
    }
  }
  return { cols, rows, cells, at };
}

// Breadth-first distances from a cell through open walls. -1 = unreachable.
export function bfsDistances(maze, sx, sy) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [maze.at(sx, sy)];
  dist[sy * maze.cols + sx] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const d0 = dist[cur.y * maze.cols + cur.x];
    for (const d of DIRS) {
      if (cur.walls[d.wall]) continue;
      const nxt = maze.at(cur.x + d.x, cur.y + d.y);
      if (nxt && dist[nxt.y * maze.cols + nxt.x] === -1) {
        dist[nxt.y * maze.cols + nxt.x] = d0 + 1;
        queue.push(nxt);
      }
    }
  }
  return dist;
}

// Shortest cell path from (sx,sy) to (tx,ty), inclusive, or null.
export function findPath(maze, sx, sy, tx, ty) {
  if (!maze.at(tx, ty)) return null;
  const prev = new Int32Array(maze.cols * maze.rows).fill(-2);
  const queue = [maze.at(sx, sy)];
  prev[sy * maze.cols + sx] = -1;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    if (cur.x === tx && cur.y === ty) break;
    for (const d of DIRS) {
      if (cur.walls[d.wall]) continue;
      const nxt = maze.at(cur.x + d.x, cur.y + d.y);
      if (nxt && prev[nxt.y * maze.cols + nxt.x] === -2) {
        prev[nxt.y * maze.cols + nxt.x] = cur.y * maze.cols + cur.x;
        queue.push(nxt);
      }
    }
  }
  if (prev[ty * maze.cols + tx] === -2) return null;
  const path = [];
  let idx = ty * maze.cols + tx;
  while (idx !== -1) {
    path.push({ x: idx % maze.cols, y: Math.floor(idx / maze.cols) });
    idx = prev[idx];
  }
  return path.reverse();
}

// Lay out one level: start in a corner, the Sun Door at the farthest cell,
// the Sun Key at a far dead end that is reachable without the door (the door
// only guards the exit cell itself), gems and oil scattered off the route.
export function planLevel(cols, rows, seed) {
  const maze = generateMaze(cols, rows, seed);
  const rng = makeRng(`${seed}:plan`);
  const start = { x: 0, y: rows - 1 };
  const dist = bfsDistances(maze, start.x, start.y);
  let exit = start, best = -1;
  for (const c of maze.cells) {
    const d = dist[c.y * cols + c.x];
    if (d > best) { best = d; exit = { x: c.x, y: c.y }; }
  }
  const deadEnds = maze.cells.filter((c) =>
    DIRS.filter((d) => !c.walls[d.wall]).length === 1 &&
    !(c.x === start.x && c.y === start.y) && !(c.x === exit.x && c.y === exit.y));
  deadEnds.sort((a, b) => dist[b.y * cols + b.x] - dist[a.y * cols + a.x]);
  // Key: a far dead end, but not so far the level is a slog before it starts.
  const keyPool = deadEnds.slice(0, Math.max(3, Math.floor(deadEnds.length / 2)));
  const keyCell = keyPool.length ? rng.pick(keyPool) : maze.at(cols - 1, 0);
  const key = { x: keyCell.x, y: keyCell.y };
  const route = findPath(maze, start.x, start.y, key.x, key.y)
    .concat(findPath(maze, key.x, key.y, exit.x, exit.y).slice(1));
  const onRoute = new Set(route.map((c) => `${c.x},${c.y}`));
  const free = maze.cells.filter((c) =>
    !(c.x === start.x && c.y === start.y) && !(c.x === exit.x && c.y === exit.y) &&
    !(c.x === key.x && c.y === key.y));
  rng.shuffle(free);
  const gemCount = Math.min(26, Math.max(8, Math.floor(cols * rows / 14)));
  // Prefer gems off the main route: exploring pays, beelining does not.
  const gems = [...free.filter((c) => !onRoute.has(`${c.x},${c.y}`)),
                ...free.filter((c) => onRoute.has(`${c.x},${c.y}`))]
    .slice(0, gemCount).map((c) => ({ x: c.x, y: c.y, taken: false }));
  const used = new Set(gems.map((g) => `${g.x},${g.y}`));
  const rest = free.filter((c) => !used.has(`${c.x},${c.y}`));
  const oils = rest.slice(0, 3).map((c) => ({ x: c.x, y: c.y, taken: false }));
  const hearts = rest.slice(3, 5).map((c) => ({ x: c.x, y: c.y, taken: false }));
  const wardenSpawns = deadEnds
    .filter((c) => dist[c.y * cols + c.x] > best * 0.45 && !(c.x === key.x && c.y === key.y))
    .slice(0, 8).map((c) => ({ x: c.x, y: c.y }));
  return { maze, start, exit, key, gems, oils, hearts, wardenSpawns, routeLength: route.length };
}

// Is a point (in cell units) inside a wall? Walls are the cell borders:
// a point collides when it crosses a closed border of its cell.
export function collides(maze, px, py, radius) {
  const cx = Math.floor(px), cy = Math.floor(py);
  const cell = maze.at(cx, cy);
  if (!cell) return true;
  const fx = px - cx, fy = py - cy;
  if (fx < radius && cell.walls.w) return true;
  if (fx > 1 - radius && cell.walls.e) return true;
  if (fy < radius && cell.walls.n) return true;
  if (fy > 1 - radius && cell.walls.s) return true;
  // Corners: diagonal neighbours matter when hugging two open borders.
  for (const [ox, oy, wx, wy] of [[-1, -1, 'w', 'n'], [1, -1, 'e', 'n'], [-1, 1, 'w', 's'], [1, 1, 'e', 's']]) {
    const nearX = ox < 0 ? fx < radius : fx > 1 - radius;
    const nearY = oy < 0 ? fy < radius : fy > 1 - radius;
    if (nearX && nearY && cell.walls[wx] && cell.walls[wy]) return true;
  }
  return false;
}
