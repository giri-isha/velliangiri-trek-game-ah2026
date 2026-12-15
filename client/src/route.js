// Directions: how many steps every tile is from a target (the top, or a trekker), then downhill from wherever you stand.
// The server leads companions with it and its test proves every hill can be climbed; the client takes BLOCKED.
export const BLOCKED = new Set([2, 5, 7]); // water, rock, a closed gate
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

const opener = ({ w, h, tiles }) => (x, y) => x >= 0 && y >= 0 && x < w && y < h && !BLOCKED.has(tiles[y][x]);
// A diagonal step may not cut the corner of rock or water
const canStep = (open, x, y, dx, dy) => open(x + dx, y + dy) && open(x + dx, y) && open(x, y + dy);

// Steps from each tile to `to`, by default the top (Infinity where it cannot be reached)
export function routeField(map, to = map.goal) {
  const open = opener(map), dist = new Float32Array(map.w * map.h).fill(Infinity);
  const gx = Math.floor(to.x), gy = Math.floor(to.y);
  dist[gy * map.w + gx] = 0;
  const queue = [[gx, gy]];
  for (const [x, y] of queue) {
    const d = dist[y * map.w + x] + 1;
    for (const [dx, dy] of STEPS) {
      const i = (y + dy) * map.w + x + dx;
      if (canStep(open, x, y, dx, dy) && d < dist[i]) { dist[i] = d; queue.push([x + dx, y + dy]); }
    }
  }
  return dist;
}

// The way to the field's target from (x, y): up to `max` tile centres, nearest first
export function routeFrom(map, dist, x, y, max = 200) {
  const open = opener(map), path = [];
  let tx = Math.floor(x), ty = Math.floor(y);
  while (path.length < max && dist[ty * map.w + tx] > 0) {
    let best = null, bestD = dist[ty * map.w + tx];
    for (const [dx, dy] of STEPS) {
      const d = dist[(ty + dy) * map.w + tx + dx];
      if (d < bestD && canStep(open, tx, ty, dx, dy)) { best = [dx, dy]; bestD = d; }
    }
    if (!best) break;
    tx += best[0]; ty += best[1];
    path.push({ x: tx + 0.5, y: ty + 0.5 });
  }
  return path;
}
