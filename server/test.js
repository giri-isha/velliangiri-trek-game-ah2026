// Smoke test: boots the server, two trekkers gather their companions and climb the first hill round water and rock.
// Run: npm test --prefix server
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io } from 'socket.io-client';
import { generateMap } from './map.js';
import { QUIZ } from './quiz.js';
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
for (const [seed, opts] of [[42], [7, { ledgeGap: 0 }], [9, { thickets: 0.2, pools: 16, streamW: 4, ledgeGap: 5 }], [3, { w: 74, h: 50, ledgeGap: 4, groves: 0 }]]) {
  const m = generateMap(seed, opts), route = routeFrom(m, routeField(m), m.spawn.x, m.spawn.y, 1e4);
  const end = route.at(-1);
  assert.deepEqual([Math.floor(end.x), Math.floor(end.y)], [Math.floor(m.goal.x), Math.floor(m.goal.y)]);
  for (const p of route) assert.ok(![2, 5].includes(m.tiles[Math.floor(p.y)][Math.floor(p.x)]), 'route crosses water or rock');
  const field = routeField(m); // and every question stone can be walked to
  assert.equal(m.quizSpots.length, 3);
  for (const q of m.quizSpots) assert.ok(Number.isFinite(field[Math.floor(q.y) * m.w + Math.floor(q.x)]), 'question stone out of reach');
}

// Companions are led to their trekker the same way: from the trail, round water and rock, to someone up the hill
{
  const m = generateMap(42), up = { x: m.goal.x - 3, y: m.goal.y + 2 }, route = routeFrom(m, routeField(m, up), m.spawn.x, m.spawn.y, 1e4);
  assert.deepEqual([Math.floor(route.at(-1).x), Math.floor(route.at(-1).y)], [Math.floor(up.x), Math.floor(up.y)]);
  for (const p of route) assert.ok(![2, 5].includes(m.tiles[Math.floor(p.y)][Math.floor(p.x)]), 'companion walks through water or rock');
}
// Lamps out: every gate shut, so the top cannot be reached until the lamps are lit
{
  const m = generateMap(42, { gates: true }), top = () => routeField(m)[Math.floor(m.spawn.y) * m.w + Math.floor(m.spawn.x)];
  assert.ok(m.lamps.every((l) => l.lit === false) && m.tiles.flat().filter((t) => t === 7).length === m.lamps.length * 2);
  assert.equal(top(), Infinity);
  for (const l of m.lamps) m.tiles[Math.floor(l.y)][Math.floor(l.x) - 1] = m.tiles[Math.floor(l.y)][Math.floor(l.x)] = 1;
  assert.ok(Number.isFinite(top()));
}

const PORT = 3999;
const PROGRESS_FILE = path.join(os.tmpdir(), `hill-trek-progress-${process.pid}.json`);
const server = spawn(process.execPath, ['index.js'], {
  cwd: import.meta.dirname, env: { ...process.env, PORT, PILGRIM_SPEED: 40, PROGRESS_FILE, ADMIN_PASSWORD: 'pass word' }, stdio: ['ignore', 'pipe', 'inherit'],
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

  assert.equal((await sky.emitWithAck('room:create', { name: 'Sky', kul: 'Garuda' })).ok, false); // a user ID is needed
  const { code } = await sky.emitWithAck('room:create', { name: 'Sky', kul: 'Garuda', uid: ' Sky_1 ' });
  assert.match(code, /^[A-Z]{4}\d\d$/);
  assert.equal((await mate.emitWithAck('room:join', { code: 'NOPE00', name: 'x', uid: 'mate' })).ok, false);
  assert.equal((await mate.emitWithAck('room:join', { code, name: 'Mate', uid: 'sky_1' })).ok, false); // already in the room
  const joined = await mate.emitWithAck('room:join', { code, name: 'Mate', uid: 'mate' });
  assert.ok(joined.ok && joined.token);
  sky.emit('hill:pick', 99); // ignored
  sky.emit('hill:pick', 3); // locked until the Kul climbs hill 3
  let lobby; mate.on('room:state', (s) => { lobby = s; });

  const started = once(mate, 'game:start');
  assert.equal((await sky.emitWithAck('game:start')).ok, true);
  const { map, total, hill } = await started;
  assert.deepEqual([hill, total, map.w], [0, 2, 48]);

  // A question stone opens only when you stand at it, and each trekker answers it once
  const stone = map.quizSpots[0];
  assert.equal((await sky.emitWithAck('spot:open', 0)).ok, false); // still at the foot of the hill
  sky.emit('player:move', stone);
  const shown = await sky.emitWithAck('spot:open', 0);
  const q = QUIZ.find((x) => x.q === shown.q);
  assert.equal((await sky.emitWithAck('spot:answer', { id: 0, choice: q.options.indexOf(q.a) })).correct, true);
  assert.equal((await sky.emitWithAck('spot:open', 0)).ok, false); // answered

  // Both trekkers right at the same stone: 50 each, plus the group bonus of 100
  const both = map.quizSpots[1], bonus = once(mate, 'quiz:bonus');
  for (const s of [sky, mate]) {
    s.emit('player:move', both);
    const { q: text } = await s.emitWithAck('spot:open', 1);
    const it = QUIZ.find((x) => x.q === text);
    assert.equal((await s.emitWithAck('spot:answer', { id: 1, choice: it.options.indexOf(it.a) })).correct, true);
  }
  assert.deepEqual(await bonus, { points: 100 });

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
  assert.equal(lobby.unlocked, 1); // climbing hill 1 unlocks hill 2

  // The question between hills: a right answer from one trekker adds 50, a wrong one from the other adds nothing
  for (const q of QUIZ) assert.ok(q.options.includes(q.a), q.q);
  const asked = QUIZ.find((q) => q.q === result.quiz.q);
  const raised = once(mate, 'quiz:score');
  assert.equal((await sky.emitWithAck('quiz:answer', asked.options.indexOf(asked.a))).correct, true);
  assert.equal(result.quizScore, 250); // 50 at the first stone, 50 + 50 + 100 at the second
  assert.deepEqual(await raised, { score: result.score + 50, quizScore: 300 }); // one right, one wrong: no bonus
  const wrong = await mate.emitWithAck('quiz:answer', (asked.options.indexOf(asked.a) + 1) % 4);
  assert.deepEqual([wrong.correct, wrong.answer], [false, asked.options.indexOf(asked.a)]);
  // Someone who joins after the hill cannot answer its question
  const late = await connect();
  assert.equal((await late.emitWithAck('room:join', { code, name: '<i>Late', uid: 'late' })).ok, true);
  late.emit('quiz:answer', asked.options.indexOf(asked.a), () => assert.fail('a late joiner scored'));
  await new Promise((res) => setTimeout(res, 200));
  late.close();

  const board = await mate.emitWithAck('leaderboard:get');
  assert.deepEqual(board[0], { kul: 'Garuda', chapter: 'Hill 1 of 7', score: result.score + 50, feathers: 2, total: 2 });

  // The journey goes on to the second hill
  const next = once(mate, 'game:start');
  sky.emit('game:start');
  assert.equal((await next).hill, 1);

  // Mid-climb, a trekker whose connection drops keeps their place, and takes it back where they stood
  mate.emit('player:move', { x: 5.5, y: 6.5 });
  await new Promise((res) => setTimeout(res, 150));
  mate.close();
  await new Promise((res) => setTimeout(res, 150));
  const back = await connect(), resumed = once(back, 'game:start');
  // Knowing someone's user ID is not enough to take their place: it needs the seat's secret
  assert.equal((await back.emitWithAck('room:join', { code, name: 'Mate', uid: 'mate' })).ok, false);
  assert.equal((await back.emitWithAck('room:join', { code, name: 'Mate', uid: 'mate', token: 'x'.repeat(32) })).ok, false);
  const retaken = await back.emitWithAck('room:join', { code, name: 'Mate', uid: 'mate', token: joined.token });
  assert.ok(retaken.ok && retaken.token !== joined.token);
  const again = await resumed;
  assert.deepEqual([again.hill, again.you], [1, { x: 5.5, y: 6.5 }]);
  // Someone never in the room cannot "resume" into it
  const stranger = await connect();
  assert.equal((await stranger.emitWithAck('room:join', { code, name: 'S', uid: 'stranger', token: joined.token })).ok, false);
  stranger.close();

  // Progress and points are saved under each trekker's user ID
  const saved = JSON.parse(fs.readFileSync(PROGRESS_FILE, 'utf8'));
  assert.deepEqual([saved.sky_1.unlocked, saved.mate.unlocked, saved.late.unlocked], [1, 1, 0]);
  // sky: right at both stones and between hills; mate: right at the second stone only; both share the bonus and the hill
  assert.deepEqual([saved.sky_1.quizPoints, saved.sky_1.bonusPoints, saved.sky_1.rightAnswers], [150, 100, 3]);
  assert.deepEqual([saved.mate.quizPoints, saved.mate.bonusPoints, saved.mate.answers], [50, 100, 2]);
  const hillPoints = (x) => x.companionPoints + x.arrivalPoints + x.timePoints;
  assert.equal(hillPoints(saved.sky_1), result.hillScore);
  assert.equal(hillPoints(saved.mate), result.hillScore);

  // The admin page: only with the password, names escaped
  const admin = (auth) => fetch(`http://localhost:${PORT}/admin`, auth ? { headers: { Authorization: `Basic ${Buffer.from(auth).toString('base64')}` } } : {});
  assert.equal((await admin()).status, 401);
  assert.equal((await admin('admin:wrong')).status, 401);
  const page = await admin('admin:pass word');
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.ok(html.includes('sky_1') && html.includes(String(hillPoints(saved.sky_1) + 250)), 'sky_1 and their total');
  assert.ok(html.includes('&#60;i&#62;Late') && !html.includes('<i>Late'), 'player names are escaped');

  sky.close(); back.close();
  console.log('ok', result);
} finally {
  clearTimeout(timeout);
  server.kill();
  fs.rmSync(PROGRESS_FILE, { force: true }); fs.rmSync(PROGRESS_FILE.replace('.json', '-leaderboard.json'), { force: true });
}
