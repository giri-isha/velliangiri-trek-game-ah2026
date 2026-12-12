// Smoke test: boots the server, two trekkers gather their companions and climb the first hill round water and rock.
// Run: npm test --prefix server
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { io } from 'socket.io-client';
import { generateMap } from './map.js';
import { routeField, routeFrom } from '../client/src/route.js';

// Map: same seed → same map, and the sizes the client relies on
const a = generateMap(42), b = generateMap(42);
assert.deepEqual(a, b);
assert.equal(a.tiles.length, 40);
assert.equal(a.tiles[0].length, 60);
assert.equal(a.pilgrims.length, 8);
assert.equal(a.lamps.length, 8); // four ledges, a way up on each side of the stream
assert.equal(a.markers.length, 6);

// Directions: from the start of the trail, the route always leads to the top, on open, crowded and big hills alike
for (const [seed, opts] of [[42], [7, { domes: 16, ledgeGap: 0 }], [9, { rocks: 0.13, pools: 16, streamW: 4, ledgeGap: 5 }], [3, { w: 102, h: 69, rocks: 0.05, ledgeGap: 4, groves: 0 }]]) {
  const m = generateMap(seed, opts), route = routeFrom(m, routeField(m), m.spawn.x, m.spawn.y, 1e4);
  const end = route.at(-1);
  assert.deepEqual([Math.floor(end.x), Math.floor(end.y)], [Math.floor(m.goal.x), Math.floor(m.goal.y)]);
  for (const p of route) assert.ok(![2, 5].includes(m.tiles[Math.floor(p.y)][Math.floor(p.x)]), 'route crosses water or rock');
}

const PORT = 3999;
const server = spawn(process.execPath, ['index.js'], {
  cwd: import.meta.dirname, env: { ...process.env, PORT, PILGRIM_SPEED: 40 }, stdio: ['ignore', 'pipe', 'inherit'],
});
const timeout = setTimeout(() => { server.kill(); throw new Error('timed out'); }, 40000);

try {
  await new Promise((res) => server.stdout.once('data', res));
  const connect = () => new Promise((res) => {
    const s = io(`http://localhost:${PORT}`, { forceNew: true });
    s.on('connect', () => res(s));
  });
  const once = (s, ev) => new Promise((res) => s.once(ev, res));
  const [sky, mate] = await Promise.all([connect(), connect()]);

  const { code } = await sky.emitWithAck('room:create', { name: 'Sky', kul: 'Garuda' });
  assert.match(code, /^[A-Z]{4}\d\d$/);
  assert.equal((await mate.emitWithAck('room:join', { code: 'NOPE00', name: 'x' })).ok, false);
  assert.equal((await mate.emitWithAck('room:join', { code, name: 'Mate' })).ok, true);
  sky.emit('hill:pick', 99); // ignored

  const started = once(mate, 'game:start');
  assert.equal((await sky.emitWithAck('game:start')).ok, true);
  const { map, total, hill } = await started;
  assert.deepEqual([hill, total, map.w], [0, 2, 66]);

  // Steps-to-the-top for every walkable tile; one trekker leads each companion along it
  const steps = map.tiles.map((r) => r.map(() => Infinity));
  const queue = [[Math.floor(map.goal.x), Math.floor(map.goal.y), 0]];
  for (const [x, y, d] of queue) {
    if (!(steps[y]?.[x] > d) || [2, 5].includes(map.tiles[y][x])) continue;
    steps[y][x] = d;
    queue.push([x + 1, y, d + 1], [x - 1, y, d + 1], [x, y + 1, d + 1], [x, y - 1, d + 1]);
  }
  const over = once(mate, 'game:over');
  sky.on('game:tick', (s) => {
    const p = s.pilgrims.find((q) => q.state !== 'home');
    if (!p) { sky.emit('player:move', map.goal); return mate.emit('player:move', map.goal); }
    if (p.state === 'lost') return sky.emit('player:move', p);
    const x = Math.floor(p.x), y = Math.floor(p.y);
    const [nx, ny] = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].sort((a, b) => (steps[a[1]]?.[a[0]] ?? Infinity) - (steps[b[1]]?.[b[0]] ?? Infinity))[0];
    sky.emit('player:move', { x: nx + 0.5 + (nx - x) * 0.9, y: ny + 0.5 + (ny - y) * 0.9 });
  });
  const result = await over;
  assert.equal(result.allHome, true);
  assert.equal(result.feathers, 2);
  assert.equal(result.arrived, true);
  assert.equal(result.last, false);
  assert.equal(result.climbed, 1); // the end screen lights one flame per hill topped this journey
  assert.equal(result.start, 0);
  assert.ok(result.score >= 600);
  const board = await mate.emitWithAck('leaderboard:get');
  assert.deepEqual(board[0], { kul: 'Garuda', chapter: 'Hill 1 of 7', score: result.score, feathers: 2, total: 2 });

  // The journey goes on to the second hill
  const next = once(mate, 'game:start');
  sky.emit('game:start');
  assert.equal((await next).hill, 1);

  sky.close(); mate.close();
  console.log('ok', result);
} finally {
  clearTimeout(timeout);
  server.kill();
}
