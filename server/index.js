import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateMap } from './map.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);

// Three chapters, each a bigger map and a longer, mistier night
const CHAPTERS = {
  foothills: { name: 'Dusk on the Foothills', w: 56, h: 38, pilgrims: 6, seconds: 360, mistEvery: 120, herdEvery: 30 },
  stream: { name: 'The Forest Stream', w: 68, h: 46, pilgrims: 8, seconds: 480, mistEvery: 120, herdEvery: 22 },
  mist: { name: 'Night of Mist', w: 80, h: 54, pilgrims: 10, seconds: 600, mistEvery: 110, herdEvery: 16 },
};
const SECONDS_OVERRIDE = Number(process.env.ROUND_SECONDS) || 0; // quick rounds for testing
const TICK_MS = 1000 / 15;
const BIRDS = ['KITE', 'HAWK', 'SWAN', 'DOVE', 'WREN', 'IBIS', 'TEAL', 'LARK', 'MYNA', 'CROW'];
const HERD_SPEED = 0.7, HERD_GAP = 2.2, HERD_SIZE = 4; // tiles/s, tiles between elephants
const rooms = new Map();
const leaderboard = []; // ponytail: top 10 in memory, resets on restart; use a hosted DB if it must persist
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function makeCode() {
  let code;
  do code = BIRDS[Math.floor(Math.random() * BIRDS.length)] + Math.floor(10 + Math.random() * 90);
  while (rooms.has(code));
  return code;
}

function lobbyState(room) {
  return {
    code: room.code, kul: room.kul, chapter: room.chapter, hostId: room.hostId, phase: room.phase,
    players: Object.values(room.players).map(({ id, name, role }) => ({ id, name, role })),
  };
}

io.on('connection', (socket) => {
  let room = null;

  function addPlayer(name) {
    room.players[socket.id] = { id: socket.id, name: String(name || 'Pilgrim').slice(0, 16), role: 'ground', x: 0, y: 0 };
    socket.join(room.code);
    io.to(room.code).emit('room:state', lobbyState(room));
  }

  socket.on('leaderboard:get', (ack) => { if (typeof ack === 'function') ack(leaderboard); });

  socket.on('room:create', ({ name, kul } = {}, ack) => {
    if (room) return;
    room = { code: makeCode(), chapter: 'stream', kul: String(kul || name || 'Kul').trim().slice(0, 20) || 'Kul', hostId: socket.id, phase: 'lobby', players: {}, game: null, timer: null };
    rooms.set(room.code, room);
    addPlayer(name);
    ack?.({ ok: true, code: room.code });
  });

  socket.on('room:join', ({ code, name } = {}, ack) => {
    if (room) return;
    const r = rooms.get(String(code || '').trim().toUpperCase());
    if (!r) return ack?.({ ok: false, error: 'Room not found' });
    if (r.phase !== 'lobby') return ack?.({ ok: false, error: 'Round in progress, try again soon' });
    if (Object.keys(r.players).length >= 4) return ack?.({ ok: false, error: 'Room is full' });
    room = r;
    addPlayer(name);
    ack?.({ ok: true, code: r.code });
  });

  socket.on('role:pick', (role) => {
    if (!room || room.phase !== 'lobby' || !['sky', 'ground'].includes(role)) return;
    const skyTaken = Object.values(room.players).some((p) => p.role === 'sky' && p.id !== socket.id);
    if (role === 'sky' && skyTaken) return;
    room.players[socket.id].role = role;
    io.to(room.code).emit('room:state', lobbyState(room));
  });

  socket.on('chapter:pick', (id) => {
    if (!room || socket.id !== room.hostId || room.phase !== 'lobby' || !Object.hasOwn(CHAPTERS, id)) return;
    room.chapter = id;
    io.to(room.code).emit('room:state', lobbyState(room));
  });

  socket.on('game:start', (ack) => {
    if (!room || socket.id !== room.hostId || room.phase !== 'lobby') return;
    const ps = Object.values(room.players);
    const sky = ps.filter((p) => p.role === 'sky').length;
    const ground = ps.filter((p) => p.role === 'ground').length;
    if (sky !== 1 || ground < 1) return ack?.({ ok: false, error: 'Need exactly 1 Sampati and at least 1 Seeker' });
    startGame(room);
    ack?.({ ok: true });
  });

  socket.on('player:move', ({ x, y } = {}) => {
    const p = room?.players[socket.id];
    if (!p || room.phase !== 'playing' || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const { w, h } = room.game.map;
    p.x = Math.max(0, Math.min(w, x)); p.y = Math.max(0, Math.min(h, y));
  });

  socket.on('sky:cry', () => {
    const p = room?.players[socket.id];
    if (!p || p.role !== 'sky' || room.phase !== 'playing') return;
    const now = Date.now();
    if (now - (p.lastCry || 0) < 2000) return;
    p.lastCry = now;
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
  const ch = CHAPTERS[room.chapter];
  const seconds = SECONDS_OVERRIDE || ch.seconds;
  const { pilgrims, ...map } = generateMap(Date.now(), ch);
  room.phase = 'playing';
  room.game = { map, pilgrims, ch, seconds, feathers: 0, startedAt: Date.now(), timeLeft: seconds, mist: 0, herd: [], nextHerdAt: ch.herdEvery };
  for (const p of Object.values(room.players)) { p.x = map.spawn.x; p.y = map.spawn.y; }
  io.to(room.code).emit('room:state', lobbyState(room));
  io.to(room.code).emit('game:start', { map, chapter: ch.name, total: pilgrims.length, seconds });
  room.timer = setInterval(() => tick(room), TICK_MS);
}

function tick(room) {
  const g = room.game;
  const dt = TICK_MS / 1000;
  g.timeLeft = Math.max(0, g.seconds - (Date.now() - g.startedAt) / 1000);
  const elapsed = g.seconds - g.timeLeft;
  g.mist = Math.min(3, Math.floor(elapsed / g.ch.mistEvery));

  // Elephant herd: walks single file up from below the map, across the path, into the forest.
  // Nothing hurts anyone; Seekers and pilgrims simply wait for it to pass.
  if (!g.herd.length && elapsed >= g.nextHerdAt) {
    const x = 8 + Math.floor(Math.random() * (g.map.w - 12)) + 0.5;
    g.herd = Array.from({ length: HERD_SIZE }, (_, i) => ({ x, y: g.map.h + 1 + i * HERD_GAP, calf: i === HERD_SIZE - 1 }));
  }
  for (const e of g.herd) e.y -= HERD_SPEED * dt;
  if (g.herd.length && g.herd.at(-1).y < g.map.h - 13) { g.herd = []; g.nextHerdAt = elapsed + g.ch.herdEvery; }

  const players = Object.values(room.players);
  const seekers = players.filter((p) => p.role === 'ground');
  const chainEnd = {}; // pilgrims follow each other in a line behind their Seeker

  for (const pg of g.pilgrims) {
    if (pg.state === 'lost') {
      const finder = seekers.find((s) => dist(s, pg) < 1.2);
      if (finder) { pg.state = 'following'; pg.followId = finder.id; }
    }
    if (pg.state === 'following') {
      const leader = room.players[pg.followId];
      if (!leader) { pg.state = 'lost'; pg.followId = null; continue; }
      const target = chainEnd[leader.id] || leader;
      chainEnd[leader.id] = pg;
      const d = dist(target, pg);
      if (d > 0.9 && !g.herd.some((e) => dist(e, pg) < 1.5)) {
        // ponytail: followers walk straight at their leader, through rocks/water; pathfind if it looks wrong
        const step = Math.min(d - 0.9, 6 * dt);
        pg.x += ((target.x - pg.x) / d) * step;
        pg.y += ((target.y - pg.y) / d) * step;
      }
      if (g.map.lamps.some((l) => dist(l, pg) < 1.5)) {
        pg.state = 'home'; pg.followId = null; g.feathers++;
      }
    }
  }

  io.to(room.code).emit('game:tick', {
    players: players.map(({ id, name, role, x, y }) => ({ id, name, role, x, y })),
    pilgrims: g.pilgrims,
    elephants: g.herd,
    feathers: g.feathers,
    timeLeft: Math.ceil(g.timeLeft),
    mist: g.mist,
  });

  const allHome = g.pilgrims.every((p) => p.state === 'home');
  if (g.timeLeft <= 0 || allHome) endGame(room, allHome);
}

function endGame(room, allHome) {
  clearInterval(room.timer);
  room.timer = null;
  room.phase = 'lobby';
  const g = room.game;
  const timeBonus = allHome ? Math.ceil(g.timeLeft) * 2 : 0;
  const score = g.feathers * 100 + (allHome ? 300 : 0) + timeBonus;
  leaderboard.push({ kul: room.kul, chapter: g.ch.name, score, feathers: g.feathers, total: g.pilgrims.length });
  leaderboard.sort((a, b) => b.score - a.score);
  leaderboard.length = Math.min(10, leaderboard.length);
  io.emit('leaderboard', leaderboard);
  io.to(room.code).emit('game:over', { feathers: g.feathers, total: g.pilgrims.length, allHome, score, timeBonus, chapter: g.ch.name });
  io.to(room.code).emit('room:state', lobbyState(room));
}

// Serve the built React app
const clientDist = path.join(__dirname, '../client/dist');
app.use(express.static(clientDist));
app.get(/.*/, (req, res) => res.sendFile(path.join(clientDist, 'index.html')));

const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, () => console.log(`Sampati's Eye running on port ${PORT}`));
