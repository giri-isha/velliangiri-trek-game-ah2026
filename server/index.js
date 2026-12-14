import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { generateMap } from './map.js';
import { QUIZ } from './quiz.js';
import { adminRoute } from './admin.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);

// The seven hills of Velliangiri, in the order they are climbed. Each has its own obstacle.
const HILLS = [
  { name: 'Vellai Vinayagar Hill', w: 48, h: 35, pilgrims: 2, seconds: 320, mistEvery: 999, herdEvery: 999,
    intro: 'The steep climb begins. Rock ledges bar the slope, and a lamp marks each way through. Two of your group went ahead and strayed. Find them on the way.' },
  { name: 'Pambatti Sunai Hill', w: 52, h: 37, pilgrims: 3, seconds: 360, mistEvery: 999, herdEvery: 45, slick: 20, pools: 4,
    intro: 'Past the spring of Pambatti Sunai lies Vazhuku Paarai, the slippery rock. On wet rock you slide the way you were going until something stops you.' },
  { name: 'Kai Thatti Sunai Hill', w: 56, h: 39, pilgrims: 3, seconds: 390, mistEvery: 90, herdEvery: 60, streamW: 4, pools: 16, ledgeGap: 5,
    intro: 'Uneven stone steps, and spring water everywhere. The stream runs wide here: cross on the stepping stones, and walk round the pools.' },
  { name: 'Ottar Samadhi Hill', w: 60, h: 41, pilgrims: 4, seconds: 420, mistEvery: 120, herdEvery: 14, rocks: 0.13,
    intro: 'Stone steps choked with boulders. Thread your way between the rocks, and stand still when the elephants cross.' },
  { name: 'Bheeman Kali Urundai Hill', w: 65, h: 43, pilgrims: 4, seconds: 450, mist0: 1, mistEvery: 70, herdEvery: 30, ledgeGap: 0, domes: 36,
    intro: 'A flatter stretch, named for a great rounded rock. No ledges and no lamps here: only huge boulders looming out of the mist. Nobody walks alone.' },
  { name: 'Aandi Sunai Hill', w: 70, h: 46, pilgrims: 5, seconds: 480, mistEvery: 100, herdEvery: 30, groves: 0.25, pools: 7, wind: 2.2,
    intro: 'The trail leaves the trees and runs on towards the spring of Aandi Sunai. In the open the wind comes in gusts and pushes you back.' },
  { name: 'Velliangiri Summit', w: 74, h: 50, pilgrims: 5, seconds: 540, mist0: 1, mistEvery: 80, herdEvery: 24, rocks: 0.05, ledgeGap: 4, wind: 1.2, groves: 0,
    intro: 'The last and steepest ascent, ledge upon ledge, in mist and wind. One light burns at the summit. Arrive together.' },
];
const PILGRIM_SPEED = Number(process.env.PILGRIM_SPEED) || 3.4; // tiles/s
const FOLLOW_RANGE = 7; // companions stop when the trekker they follow is farther than this
const PICKUP = 1.5, CALL = 4.5; // walk this close, or call from this far, and a strayed companion joins you
const TOP = 2.5; // how close to the hilltop light counts as arrived
const BLOCKED = new Set([2, 5]); // water, rock
const SECONDS_OVERRIDE = Number(process.env.ROUND_SECONDS) || 0; // quick rounds for testing
const TICK_MS = 1000 / 15;
const BIRDS = ['KITE', 'HAWK', 'SWAN', 'DOVE', 'WREN', 'IBIS', 'TEAL', 'LARK', 'MYNA', 'CROW'];
const HERD_SPEED = 0.7, HERD_GAP = 2.2, HERD_SIZE = 4; // tiles/s, tiles between elephants
const rooms = new Map();
// User ID → that trekker's record: the highest hill they may start from, and their points for the admin page.
// Kept in JSON files so they outlive a restart. A redeploy wipes the app's own disk: on Railway attach a volume
// (it sets RAILWAY_VOLUME_MOUNT_PATH) and the files go there, or point PROGRESS_FILE at a lasting disk.
// ponytail: whole files rewritten on change; a hosted DB if many games run at once
const DATA_DIR = process.env.RAILWAY_VOLUME_MOUNT_PATH || __dirname;
const PROGRESS_FILE = process.env.PROGRESS_FILE || path.join(DATA_DIR, 'progress.json');
const BOARD_FILE = PROGRESS_FILE.replace(/(\.json)?$/, '-leaderboard.json'); // beside it: progress-leaderboard.json
const readJson = (file, empty) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return empty; } };
const leaderboard = readJson(BOARD_FILE, []); // top 10 journeys
const saveBoard = () => { try { fs.writeFileSync(BOARD_FILE, JSON.stringify(leaderboard)); } catch (e) { console.error(e); } };
const NEW_STATS = { name: '', kul: '', unlocked: 0, hillsPlayed: 0, hillsClimbed: 0, companionPoints: 0, arrivalPoints: 0, timePoints: 0,
  answers: 0, rightAnswers: 0, quizPoints: 0, bonusPoints: 0, lastSeen: 0 };
const stats = new Map(Object.entries(readJson(PROGRESS_FILE, {}))
  .map(([uid, s]) => [uid, { ...NEW_STATS, ...(typeof s === 'number' ? { unlocked: s } : s) }])); // a number: the older file, hills only
const stat = (uid) => stats.get(uid) ?? stats.set(uid, { ...NEW_STATS }).get(uid);
const saveStats = () => { try { fs.writeFileSync(PROGRESS_FILE, JSON.stringify(Object.fromEntries(stats))); } catch (e) { console.error(e); } };
const USER_ID = /^[a-z0-9._-]{3,24}$/;
// A room may start from any hill one of its trekkers has reached
const unlocked = (room) => Math.max(0, ...Object.values(room.players).map((p) => stats.get(p.uid)?.unlocked ?? 0));
const QUIZ_POINTS = 50; // for each right answer, from each trekker
const GROUP_BONUS = 100; // once, when every trekker of two or more answers the same question right
// Mark one trekker's answer to a question (q: { n, right: Set of user IDs, bonus }) and add any points to the Kul's score.
// everyone: the user IDs who may answer it and are still in the room.
function answer(room, q, choice, uid, everyone) {
  const { a, options, note } = QUIZ[q.n];
  const correct = options[choice] === a;
  const me = stat(uid);
  me.answers++;
  if (correct) {
    q.right.add(uid);
    me.rightAnswers++; me.quizPoints += QUIZ_POINTS;
    let points = QUIZ_POINTS;
    if (!q.bonus && everyone.length > 1 && everyone.every((u) => q.right.has(u))) {
      q.bonus = true; points += GROUP_BONUS;
      for (const u of everyone) stat(u).bonusPoints += GROUP_BONUS;
      io.to(room.code).emit('quiz:bonus', { points: GROUP_BONUS });
    }
    room.score += points; room.quizScore += points;
    if (room.entry) { room.entry.score = room.score; leaderboard.sort((x, y) => y.score - x.score); saveBoard(); io.emit('leaderboard', leaderboard); }
    io.to(room.code).emit('quiz:score', { score: room.score, quizScore: room.quizScore });
  }
  saveStats();
  return { correct, answer: options.indexOf(a), note };
}
const uids = (room) => Object.values(room.players).map((p) => p.uid);
const nextQuestion = (room) => room.quizOrder[room.quizN++ % QUIZ.length];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const walkable = (map, x, y) => {
  const tx = Math.floor(x), ty = Math.floor(y);
  return tx >= 0 && ty >= 0 && tx < map.w && ty < map.h && !BLOCKED.has(map.tiles[ty][tx]);
};
// start: the hill this journey began on; climbed: how many hills of it the group has topped
const newRun = (room, hill = 0) => Object.assign(room, { hill, start: hill, climbed: 0, score: 0, quizScore: 0, saved: 0, met: 0, entry: null });

function makeCode() {
  let code;
  do code = BIRDS[Math.floor(Math.random() * BIRDS.length)] + Math.floor(10 + Math.random() * 90);
  while (rooms.has(code));
  return code;
}

function lobbyState(room) {
  return {
    code: room.code, kul: room.kul, hill: room.hill, hills: HILLS.map((h) => h.name), unlocked: unlocked(room), hostId: room.hostId, phase: room.phase,
    players: Object.values(room.players).map(({ id, name }) => ({ id, name })),
  };
}

io.on('connection', (socket) => {
  let room = null;

  const userId = (uid) => String(uid ?? '').trim().toLowerCase();
  function addPlayer(name, uid) {
    room.players[socket.id] = { id: socket.id, uid, name: String(name || 'Pilgrim').slice(0, 16), x: 0, y: 0 };
    Object.assign(stat(uid), { name: room.players[socket.id].name, kul: room.kul, lastSeen: Date.now() });
    saveStats();
    socket.join(room.code);
    io.to(room.code).emit('room:state', lobbyState(room));
  }

  socket.on('leaderboard:get', (ack) => { if (typeof ack === 'function') ack(leaderboard); });

  socket.on('room:create', ({ name, kul, uid } = {}, ack) => {
    if (room) return;
    uid = userId(uid);
    if (!USER_ID.test(uid)) return ack?.({ ok: false, error: 'Choose a user ID: 3 to 24 letters, numbers, dots, dashes or underscores' });
    room = { code: makeCode(), kul: String(kul || name || 'Kul').trim().slice(0, 20) || 'Kul', hostId: socket.id, phase: 'lobby', players: {}, game: null, timer: null,
      quiz: null, quizOrder: QUIZ.map((_, i) => i).sort(() => Math.random() - 0.5), quizN: 0 };
    newRun(room);
    rooms.set(room.code, room);
    addPlayer(name, uid);
    ack?.({ ok: true, code: room.code });
  });

  socket.on('room:join', ({ code, name, uid } = {}, ack) => {
    if (room) return;
    uid = userId(uid);
    if (!USER_ID.test(uid)) return ack?.({ ok: false, error: 'Choose a user ID: 3 to 24 letters, numbers, dots, dashes or underscores' });
    const r = rooms.get(String(code || '').trim().toUpperCase());
    if (!r) return ack?.({ ok: false, error: 'Room not found' });
    if (r.phase !== 'lobby') return ack?.({ ok: false, error: 'Round in progress, try again soon' });
    if (Object.keys(r.players).length >= 4) return ack?.({ ok: false, error: 'Room is full' });
    if (Object.values(r.players).some((p) => p.uid === uid)) return ack?.({ ok: false, error: 'That user ID is already in this room' });
    room = r;
    addPlayer(name, uid);
    ack?.({ ok: true, code: r.code });
  });

  // The host may start the journey from any hill the Kul has reached; that begins a fresh run
  socket.on('hill:pick', (n) => {
    if (!room || socket.id !== room.hostId || room.phase !== 'lobby' || !Number.isInteger(n) || !HILLS[n] || n > unlocked(room)) return;
    newRun(room, n);
    io.to(room.code).emit('room:state', lobbyState(room));
  });

  socket.on('game:start', (ack) => {
    if (!room || socket.id !== room.hostId || room.phase !== 'lobby') return;
    startGame(room);
    ack?.({ ok: true });
  });

  // A question between hills: each trekker answers once, and each right answer adds to the Kul's score.
  // Only those who climbed the hill may answer, once each by user ID, so leaving and rejoining earns nothing.
  socket.on('quiz:answer', (choice, ack) => {
    const quiz = room?.quiz, uid = room?.players[socket.id]?.uid;
    if (!quiz || !quiz.climbers.has(uid) || typeof ack !== 'function' || !Number.isInteger(choice) || quiz.answered.has(uid)) return;
    quiz.answered.add(uid);
    ack(answer(room, quiz, choice, uid, uids(room).filter((u) => quiz.climbers.has(u))));
  });

  // Question stones on the hill: walk up to one to see its question, then answer it once
  const spotFor = (id) => room?.phase === 'playing' && room.game.spots[id];
  socket.on('spot:open', (id, ack) => {
    const spot = spotFor(id), p = room?.players[socket.id];
    if (typeof ack !== 'function') return;
    if (!spot || !p || spot.done.has(p.uid) || dist(p, spot) > 2.5) return ack({ ok: false });
    spot.open.add(p.uid);
    ack({ ok: true, q: QUIZ[spot.n].q, options: QUIZ[spot.n].options });
  });
  socket.on('spot:answer', ({ id, choice } = {}, ack) => {
    const spot = spotFor(id), uid = room?.players[socket.id]?.uid;
    if (!spot || typeof ack !== 'function' || !Number.isInteger(choice) || !spot.open.has(uid) || spot.done.has(uid)) return;
    spot.done.add(uid);
    ack(answer(room, spot, choice, uid, uids(room)));
  });

  socket.on('player:move', ({ x, y } = {}) => {
    const p = room?.players[socket.id];
    if (!p || room.phase !== 'playing' || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const { w, h } = room.game.map;
    p.x = Math.max(0, Math.min(w, x)); p.y = Math.max(0, Math.min(h, y));
  });

  socket.on('sky:cry', () => {
    const p = room?.players[socket.id];
    if (!p || room.phase !== 'playing') return;
    const now = Date.now();
    if (now - (p.lastCry || 0) < 2000) return;
    p.lastCry = now;
    for (const pg of room.game.pilgrims)
      if (pg.state === 'lost' && dist(p, pg) < CALL) { pg.state = 'following'; pg.followId = p.id; }
    io.to(room.code).emit('sky:cry', { x: p.x, y: p.y });
  });

  socket.on('disconnect', () => {
    if (!room) return;
    delete room.players[socket.id];
    if (Object.keys(room.players).length === 0) {
      clearInterval(room.timer);
      rooms.delete(room.code);
      return;
    }
    if (room.hostId === socket.id) room.hostId = Object.keys(room.players)[0];
    room.game?.pilgrims.forEach((pg) => {
      if (pg.followId === socket.id) { pg.state = 'lost'; pg.followId = null; }
    });
    io.to(room.code).emit('room:state', lobbyState(room));
  });
});

function startGame(room) {
  const ch = HILLS[room.hill];
  const seconds = SECONDS_OVERRIDE || ch.seconds;
  const { pilgrims, ...map } = generateMap(Date.now(), ch);
  room.phase = 'playing';
  room.quiz = null;
  room.game = { map, pilgrims, ch, seconds, feathers: 0, startedAt: Date.now(), timeLeft: seconds, mist: 0, herd: [], nextHerdAt: ch.herdEvery,
    spots: map.quizSpots.map((s) => ({ ...s, n: nextQuestion(room), open: new Set(), done: new Set(), right: new Set() })) };
  for (const p of Object.values(room.players)) { p.x = map.spawn.x; p.y = map.spawn.y; }
  io.to(room.code).emit('room:state', lobbyState(room));
  io.to(room.code).emit('game:start', { map, hill: room.hill, chapter: ch.name, intro: ch.intro, wind: ch.wind || 0, total: pilgrims.length, seconds });
  room.timer = setInterval(() => tick(room), TICK_MS);
}

function tick(room) {
  const g = room.game;
  const dt = TICK_MS / 1000;
  g.timeLeft = Math.max(0, g.seconds - (Date.now() - g.startedAt) / 1000);
  const elapsed = g.seconds - g.timeLeft;
  g.mist = Math.min(3, (g.ch.mist0 || 0) + Math.floor(elapsed / g.ch.mistEvery));

  // Elephant herd: walks single file up from below the map, across the path, into the forest.
  // Nothing hurts anyone; pilgrims simply wait for it to pass.
  if (!g.herd.length && elapsed >= g.nextHerdAt) {
    const x = 8 + Math.floor(Math.random() * (g.map.w - 12)) + 0.5;
    g.herd = Array.from({ length: HERD_SIZE }, (_, i) => ({ x, y: g.map.h + 1 + i * HERD_GAP, calf: i === HERD_SIZE - 1 }));
  }
  for (const e of g.herd) e.y -= HERD_SPEED * dt;
  if (g.herd.length && g.herd.at(-1).y < g.map.h - 13) { g.herd = []; g.nextHerdAt = elapsed + g.ch.herdEvery; }

  const players = Object.values(room.players);
  const chainEnd = {}; // companions walk in a line behind the trekker who found them

  for (const pg of g.pilgrims) {
    if (pg.state === 'lost') {
      const finder = players.find((s) => dist(s, pg) < PICKUP);
      if (finder) { pg.state = 'following'; pg.followId = finder.id; }
    }
    if (pg.state === 'following') {
      const leader = room.players[pg.followId];
      if (!leader) { pg.state = 'lost'; pg.followId = null; continue; }
      const target = chainEnd[leader.id] || leader;
      chainEnd[leader.id] = pg;
      const d = dist(target, pg);
      if (d > 0.9 && dist(leader, pg) < FOLLOW_RANGE && !g.herd.some((e) => dist(e, pg) < 1.5)) {
        // ponytail: no pathfinding, companions walk straight at their leader and slide along water and rock
        const slow = g.map.tiles[Math.floor(pg.y)][Math.floor(pg.x)] === 4 ? 0.5 : 1;
        const step = Math.min(d - 0.9, PILGRIM_SPEED * slow * dt);
        const nx = pg.x + ((target.x - pg.x) / d) * step, ny = pg.y + ((target.y - pg.y) / d) * step;
        if (walkable(g.map, nx, pg.y)) pg.x = nx;
        if (walkable(g.map, pg.x, ny)) pg.y = ny;
      }
      if (dist(g.map.goal, pg) < TOP) {
        pg.state = 'home'; pg.followId = null; g.feathers++;
      }
    }
  }

  io.to(room.code).emit('game:tick', {
    players: players.map(({ id, name, x, y }) => ({ id, name, x, y })),
    pilgrims: g.pilgrims,
    elephants: g.herd,
    feathers: g.feathers,
    timeLeft: Math.ceil(g.timeLeft),
    mist: g.mist,
  });

  // The hill is climbed when every trekker stands in the light at the top
  const arrived = players.every((p) => dist(p, g.map.goal) < TOP);
  if (g.timeLeft <= 0 || arrived) endGame(room, arrived);
}

function endGame(room, arrived) {
  clearInterval(room.timer);
  room.timer = null;
  room.phase = 'lobby';
  const g = room.game;
  if (arrived) for (const pg of g.pilgrims) // whoever is walking with the group arrives with it
    if (pg.state === 'following' && room.players[pg.followId] && dist(room.players[pg.followId], pg) < FOLLOW_RANGE) { pg.state = 'home'; g.feathers++; }
  const allHome = arrived && g.pilgrims.every((p) => p.state === 'home');
  const timeBonus = arrived ? Math.ceil(g.timeLeft) * 2 : 0;
  const hillScore = g.feathers * 100 + (arrived ? 200 : 0) + (allHome ? 300 : 0) + timeBonus;
  const hill = room.hill, last = hill === HILLS.length - 1;
  // Every trekker on the hill gets the group's points for it, and climbing it unlocks the next
  for (const p of Object.values(room.players)) {
    const s = stat(p.uid);
    s.hillsPlayed++; s.lastSeen = Date.now();
    s.companionPoints += g.feathers * 100; s.arrivalPoints += (arrived ? 200 : 0) + (allHome ? 300 : 0); s.timePoints += timeBonus;
    if (arrived) { s.hillsClimbed++; s.unlocked = Math.max(s.unlocked, Math.min(hill + 1, HILLS.length - 1)); }
  }
  saveStats();
  room.quiz = last ? null : { n: nextQuestion(room), answered: new Set(), right: new Set(), climbers: new Set(uids(room)) };
  room.score += hillScore; room.saved += g.feathers; room.met += g.pilgrims.length; room.climbed += arrived ? 1 : 0;
  // One leaderboard row per journey, updated after every hill
  const entry = (room.entry ??= {});
  Object.assign(entry, { kul: room.kul, chapter: `Hill ${hill + 1} of ${HILLS.length}`, score: room.score, feathers: room.saved, total: room.met });
  if (!leaderboard.includes(entry)) leaderboard.push(entry);
  leaderboard.sort((a, b) => b.score - a.score);
  leaderboard.length = Math.min(10, leaderboard.length);
  saveBoard();
  io.emit('leaderboard', leaderboard);
  io.to(room.code).emit('game:over', {
    feathers: g.feathers, total: g.pilgrims.length, arrived, allHome, timeBonus, hillScore, hill, chapter: g.ch.name, last,
    score: room.score, quizScore: room.quizScore, saved: room.saved, met: room.met, start: room.start, climbed: room.climbed,
    quiz: room.quiz && { q: QUIZ[room.quiz.n].q, options: QUIZ[room.quiz.n].options },
  });
  // Climbed: on to the next hill (or, from the summit, a fresh journey). Caught by night: the same hill again.
  if (arrived && last) newRun(room); else if (arrived) room.hill++;
  io.to(room.code).emit('room:state', lobbyState(room));
}

// Serve the built React app
const clientDist = path.join(__dirname, '../client/dist');
app.get('/admin', adminRoute(stats, rooms, HILLS.length));
app.use(express.static(clientDist));
app.get(/.*/, (req, res) => res.sendFile(path.join(clientDist, 'index.html')));

const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, () => console.log(`Hill Trek running on port ${PORT}`));
