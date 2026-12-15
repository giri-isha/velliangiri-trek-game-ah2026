export const TILE = { GRASS: 0, PATH: 1, WATER: 2, FORD: 3, THICKET: 4, ROCK: 5, SLICK: 6, GATE: 7 };

// Small seeded random so a map can be replayed from its seed
function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Obstacle mixes can wall something off; when they do, try the next seed
export function generateMap(seed = Date.now(), opts) {
  for (;; seed++) { const map = build(seed, opts); if (map) return map; }
}

function build(seed, {
  w: W = 60, h: H = 40, pilgrims: PILGRIMS = 8, thickets = 0.07,
  streamW = 2, ledgeGap = 6, pools = 0, slick = 0, gates = false, groves: GROVES = 1, quizSpots: SPOTS = 3,
} = {}) {
  const rand = mulberry32(seed);
  const grid = (v) => Array.from({ length: H }, () => Array(W).fill(v));
  const tiles = grid(TILE.GRASS);
  const canopy = grid(false);
  const markers = [];
  const lamps = [];
  const fords = [];

  // Stream: a wavy band top to bottom, crossable only at fords
  const fordRows = new Set();
  while (fordRows.size < Math.round(H / 13)) fordRows.add(4 + Math.floor(rand() * (H - 16)));
  const streamX = [];
  let sx = Math.floor(W / 2);
  for (let y = 0; y < H; y++) {
    sx = Math.max(20, Math.min(W - 22, sx + Math.round(rand() * 2 - 1)));
    streamX[y] = sx;
    const ford = fordRows.has(y);
    for (let i = 0; i < streamW; i++) tiles[y][sx + i] = ford ? TILE.FORD : TILE.WATER;
    if (ford) fords.push({ x: sx + 1, y });
    if (ford) markers.push({ x: sx - 2, y }, { x: sx + streamW + 1, y }); // carved stones, ground-only
  }

  // The trail the climb starts from, along the foot of the hill
  const pathRows = [];
  let py = H - 6;
  for (let x = 0; x < W; x++) {
    if (rand() < 0.3) py = Math.max(H - 10, Math.min(H - 3, py + Math.round(rand() * 2 - 1)));
    pathRows[x] = py;
    for (const y of [py, py + 1]) {
      const t = tiles[y][x];
      tiles[y][x] = t === TILE.WATER || t === TILE.FORD ? TILE.FORD : TILE.PATH;
    }
  }

  // Rock ledges across the slope. Each has one way up on either side of the stream, marked by a lamp.
  // gates: the lamps are out and each way is shut by a gate, until a trekker walks up and lights its lamp
  for (let y = 7; ledgeGap && y < H - 12; y += ledgeGap) {
    for (let x = 0; x < W; x++) if (tiles[y][x] === TILE.GRASS) tiles[y][x] = TILE.ROCK;
    const s = streamX[y];
    for (const gx of [2 + Math.floor(rand() * (s - 6)), s + streamW + 2 + Math.floor(rand() * (W - s - streamW - 6))]) {
      tiles[y][gx] = tiles[y][gx + 1] = gates ? TILE.GATE : TILE.PATH;
      lamps.push({ x: gx + 1, y: y + 0.5, lit: !gates });
    }
  }
  // The top of the hill: a clearing on the far side of the stream
  const goal = { x: W - 6.5, y: 2.5 };
  for (let y = 1; y <= 3; y++) for (let x = W - 8; x <= W - 6; x++) tiles[y][x] = TILE.PATH;

  // Thickets (slow) on open grass. Rock is only ever a ledge, so every wall you meet is one you can see.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    if (tiles[y][x] === TILE.GRASS && rand() < thickets) tiles[y][x] = TILE.THICKET;

  // Round patches of something else on the open slope: spring pools, wet slippery rock
  const patch = (count, rMin, rMax, tile) => {
    for (let i = 0; i < count; i++) {
      const cx = 3 + rand() * (W - 6), cy = 5 + rand() * (H - 18), r = rMin + rand() * (rMax - rMin);
      for (let y = 4; y < H - 11; y++) for (let x = 0; x < W; x++)
        if ((x - cx) ** 2 + (y - cy) ** 2 < r * r && (tiles[y][x] === TILE.GRASS || tiles[y][x] === TILE.THICKET)) tiles[y][x] = tile;
    }
  };
  patch(pools, 1.2, 2.1, TILE.WATER);
  patch(slick, 2, 3.4, TILE.SLICK);

  // Forest canopy, in groves
  const groves = [];
  for (let i = 0; i < Math.round(((W * H) / 190) * GROVES); i++) groves.push({ cx: rand() * W, cy: rand() * (H - 12), r: 3 + rand() * 5 });
  for (const { cx, cy, r } of groves) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
      if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) canopy[y][x] = true;
  }

  // Everywhere that can be walked to from the top (no one can cross water or rock)
  const reach = grid(false);
  const queue = [[Math.floor(goal.x), Math.floor(goal.y)]];
  for (const [x, y] of queue) {
    if (x < 0 || y < 0 || x >= W || y >= H || reach[y][x] || tiles[y][x] === TILE.WATER || tiles[y][x] === TILE.ROCK) continue;
    reach[y][x] = true;
    queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }

  // Companions who strayed, somewhere on the slope
  const pilgrims = [];
  const spawn = { x: 2.5, y: pathRows[2] + 0.5 };
  if (!reach[Math.floor(spawn.y)][Math.floor(spawn.x)]) return null;
  for (let tries = 0; pilgrims.length < PILGRIMS; tries++) {
    if (tries > 5000) return null;
    const x = Math.floor(rand() * W), y = Math.floor(rand() * (H - 12));
    if (tiles[y][x] === TILE.GRASS && reach[y][x])
      pilgrims.push({ id: pilgrims.length, x: x + 0.5, y: y + 0.5, state: 'lost', followId: null, look: Math.floor(rand() * 4) });
  }

  // Question stones, spread out over the slope: walk up to one to answer a question
  const quizSpots = [];
  for (let tries = 0; quizSpots.length < SPOTS; tries++) {
    if (tries > 5000) return null;
    const x = Math.floor(rand() * W) + 0.5, y = 3 + Math.floor(rand() * (H - 15)) + 0.5;
    if (tiles[Math.floor(y)][Math.floor(x)] === TILE.GRASS && reach[Math.floor(y)][Math.floor(x)]
      && [...quizSpots, spawn, goal].every((s) => Math.hypot(s.x - x, s.y - y) > W / 6)) quizSpots.push({ x, y });
  }

  return { seed, w: W, h: H, tiles, canopy, markers, lamps, goal, spawn, pilgrims, quizSpots };
}
