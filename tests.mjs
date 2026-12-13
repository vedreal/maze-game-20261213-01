// Headless logic tests: node tests.mjs
import { planLevel, findPath, bfsDistances, collides, DIRS } from './game/src/maze.js';

let pass = 0, fail = 0;
const check = (name, ok) => { ok ? pass++ : fail++; if (!ok) console.log('FAIL', name); };

for (const [cols, rows] of [[15, 11], [19, 13], [23, 15], [25, 17]]) {
  for (let seed = 1; seed <= 60; seed++) {
    const lvl = planLevel(cols, rows, `test:${seed}:${cols}`);
    const dist = bfsDistances(lvl.maze, lvl.start.x, lvl.start.y);
    check('every cell reachable', [...dist].every((d) => d >= 0));
    check('key reachable', !!findPath(lvl.maze, lvl.start.x, lvl.start.y, lvl.key.x, lvl.key.y));
    check('exit reachable via key', !!findPath(lvl.maze, lvl.key.x, lvl.key.y, lvl.exit.x, lvl.exit.y));
    check('exit is far', dist[lvl.exit.y * cols + lvl.exit.x] >= (cols + rows) / 2);
    check('key not start/exit', !(lvl.key.x === lvl.start.x && lvl.key.y === lvl.start.y)
      && !(lvl.key.x === lvl.exit.x && lvl.key.y === lvl.exit.y));
    check('gems placed', lvl.gems.length >= 8);
    check('route length sane', lvl.routeLength > cols);
    // Wall symmetry: my east wall is your west wall.
    let symmetric = true;
    for (const c of lvl.maze.cells) for (const d of DIRS) {
      const n = lvl.maze.at(c.x + d.x, c.y + d.y);
      if (n && c.walls[d.wall] !== n.walls[d.opp]) symmetric = false;
      if (!n && !c.walls[d.wall]) symmetric = false; // border always closed
    }
    check('walls symmetric + border closed', symmetric);
    // Deterministic: same seed, same maze.
    const again = planLevel(cols, rows, `test:${seed}:${cols}`);
    check('seeded deterministic', JSON.stringify(again.exit) === JSON.stringify(lvl.exit)
      && JSON.stringify(again.key) === JSON.stringify(lvl.key));
  }
}

// Collision: centre of a cell never collides; pushing into a closed border does.
{
  const lvl = planLevel(19, 13, 'collision');
  check('cell centre free', !collides(lvl.maze, lvl.start.x + 0.5, lvl.start.y + 0.5, 0.3));
  const start = lvl.maze.at(lvl.start.x, lvl.start.y);
  const closed = DIRS.find((d) => start.walls[d.wall]);
  const px = lvl.start.x + 0.5 + closed.x * 0.45;
  const py = lvl.start.y + 0.5 + closed.y * 0.45;
  check('closed border collides', collides(lvl.maze, px, py, 0.3));
  check('outside maze collides', collides(lvl.maze, -1, -1, 0.3));
  // Walking the solution path cell-centre to cell-centre never collides.
  const route = findPath(lvl.maze, lvl.start.x, lvl.start.y, lvl.key.x, lvl.key.y)
    .concat(findPath(lvl.maze, lvl.key.x, lvl.key.y, lvl.exit.x, lvl.exit.y).slice(1));
  let walkable = true;
  for (let i = 1; i < route.length; i++) {
    for (let s = 0; s <= 10; s++) {
      const x = route[i - 1].x + 0.5 + (route[i].x - route[i - 1].x) * (s / 10);
      const y = route[i - 1].y + 0.5 + (route[i].y - route[i - 1].y) * (s / 10);
      if (collides(lvl.maze, x, y, 0.3)) walkable = false;
    }
  }
  check('solution route walkable (win path exists)', walkable);
}

console.log(`tests: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
