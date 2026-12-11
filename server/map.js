export const TILE = { GRASS: 0, PATH: 1, WATER: 2, FORD: 3, THICKET: 4, ROCK: 5 };

// Small seeded random so a map can be replayed from its seed
function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateMap(seed = Date.now(), { w: W = 60, h: H = 40, pilgrims: PILGRIMS = 8 } = {}) {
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
  let sx = Math.floor(W / 2);
  for (let y = 0; y < H; y++) {
    sx = Math.max(20, Math.min(W - 22, sx + Math.round(rand() * 2 - 1)));
    const ford = fordRows.has(y);
    tiles[y][sx] = tiles[y][sx + 1] = ford ? TILE.FORD : TILE.WATER;
    if (ford) fords.push({ x: sx + 1, y });
    if (ford) markers.push({ x: sx - 2, y }, { x: sx + 3, y }); // carved stones, ground-only
  }

  // Main pilgrim path along the bottom, with lamp posts
  const pathRows = [];
  let py = H - 6;
  for (let x = 0; x < W; x++) {
    if (rand() < 0.3) py = Math.max(H - 10, Math.min(H - 3, py + Math.round(rand() * 2 - 1)));
    pathRows[x] = py;
    for (const y of [py, py + 1]) {
      const t = tiles[y][x];
      tiles[y][x] = t === TILE.WATER || t === TILE.FORD ? TILE.FORD : TILE.PATH;
    }
    if (x % 12 === 6) lamps.push({ x: x + 0.5, y: py + 0.5 });
  }

  // Rocks (blocked) and thickets (slow) on open grass
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (tiles[y][x] !== TILE.GRASS) continue;
    const r = rand();
    if (r < 0.03) tiles[y][x] = TILE.ROCK;
    else if (r < 0.1) tiles[y][x] = TILE.THICKET;
  }

  // Forest canopy: hides the ground from Sampati
  // Trees always cover the fords, so only Seekers (via the carved stones) can find them
  const groves = fords.map((f) => ({ cx: f.x, cy: f.y, r: 4 }));
  for (let i = 0; i < Math.round((W * H) / 133); i++) groves.push({ cx: rand() * W, cy: rand() * (H - 12), r: 3 + rand() * 5 });
  for (const { cx, cy, r } of groves) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
      if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) canopy[y][x] = true;
  }

  // Lost pilgrims, away from the path
  const pilgrims = [];
  while (pilgrims.length < PILGRIMS) {
    const x = Math.floor(rand() * W), y = Math.floor(rand() * (H - 12));
    if (tiles[y][x] === TILE.GRASS)
      pilgrims.push({ id: pilgrims.length, x: x + 0.5, y: y + 0.5, state: 'lost', followId: null, look: Math.floor(rand() * 4) });
  }

  return { seed, w: W, h: H, tiles, canopy, markers, lamps, spawn: { x: 2.5, y: pathRows[2] + 0.5 }, pilgrims };
}
