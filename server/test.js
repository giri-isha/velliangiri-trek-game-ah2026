// Smoke test: boots the server, plays one full round with two socket clients.
// Run: npm test --prefix server
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { io } from 'socket.io-client';
import { generateMap } from './map.js';

// Map: same seed → same map, and the sizes the client relies on
const a = generateMap(42), b = generateMap(42);
assert.deepEqual(a, b);
assert.equal(a.tiles.length, 40);
assert.equal(a.tiles[0].length, 60);
assert.equal(a.pilgrims.length, 8);
assert.equal(a.lamps.length, 5);
assert.equal(a.markers.length, 6);
for (const m of a.markers) assert.ok(a.canopy[m.y][m.x], 'ford markers are under canopy');

const PORT = 3999;
const server = spawn(process.execPath, ['index.js'], {
  cwd: import.meta.dirname, env: { ...process.env, PORT }, stdio: ['ignore', 'pipe', 'inherit'],
});
const timeout = setTimeout(() => { server.kill(); throw new Error('timed out'); }, 40000);

try {
  await new Promise((res) => server.stdout.once('data', res));
  const connect = () => new Promise((res) => {
    const s = io(`http://localhost:${PORT}`, { forceNew: true });
    s.on('connect', () => res(s));
  });
  const once = (s, ev) => new Promise((res) => s.once(ev, res));
  const [sky, seeker] = await Promise.all([connect(), connect()]);

  const { code } = await sky.emitWithAck('room:create', { name: 'Sky', kul: 'Garuda' });
  assert.match(code, /^[A-Z]{4}\d\d$/);
  assert.equal((await seeker.emitWithAck('room:join', { code: 'NOPE00', name: 'x' })).ok, false);
  assert.equal((await seeker.emitWithAck('room:join', { code, name: 'Seeker' })).ok, true);

  // Both are Seekers by default, so the round can't start yet
  assert.equal((await sky.emitWithAck('game:start')).ok, false);
  sky.emit('role:pick', 'sky');
  sky.emit('chapter:pick', 'nope'); sky.emit('chapter:pick', 'foothills');
  const started = once(seeker, 'game:start');
  assert.equal((await sky.emitWithAck('game:start')).ok, true);
  const { map, total } = await started;
  assert.equal(total, 6);
  assert.equal(map.w, 56);

  // The Seeker visits every pilgrim, then a lamp: all 8 come home
  const over = once(seeker, 'game:over');
  seeker.on('game:tick', (s) => {
    const lost = s.pilgrims.find((p) => p.state === 'lost');
    seeker.emit('player:move', lost || map.lamps[0]);
  });
  const result = await over;
  assert.equal(result.allHome, true);
  assert.equal(result.feathers, 6);
  assert.ok(result.score >= 900);
  const board = await seeker.emitWithAck('leaderboard:get');
  assert.deepEqual(board[0], { kul: 'Garuda', chapter: 'Dusk on the Foothills', score: result.score, feathers: 6, total: 6 });

  sky.close(); seeker.close();
  console.log('ok', result);
} finally {
  clearTimeout(timeout);
  server.kill();
}
