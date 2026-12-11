// All art is drawn in code: no image files, nothing to license.
// To use real sprites later, replace the bodies of these functions with drawImage calls.
const T = 32; // pixels per tile in the pre-rendered layers

const hash = (x, y, n = 0) => {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(n + 1, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const circle = (g, x, y, r, color) => {
  g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
};
const oval = (g, x, y, rx, ry, color) => {
  g.fillStyle = color; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
};
const layer = (map) => {
  const c = document.createElement('canvas');
  c.width = map.w * T; c.height = map.h * T;
  return [c, c.getContext('2d')];
};

// Terrain never changes, so it is painted once and blitted every frame
export function renderTerrain(map) {
  const [c, g] = layer(map);
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
    const t = map.tiles[y][x], px = x * T, py = y * T;
    const r = hash(x, y), r2 = hash(x, y, 1), r3 = hash(x, y, 2);
    const base = t === 1 ? (r < 0.5 ? '#a3895a' : '#9a8153')
      : t === 2 ? (r < 0.5 ? '#2c5f8c' : '#295983')
      : t === 3 ? '#5f93b3'
      : (r < 0.5 ? '#3b6b34' : '#376530');
    g.fillStyle = base; g.fillRect(px, py, T, T);
    if (t === 0 && r2 < 0.4) { // grass tufts
      g.strokeStyle = '#4f8545'; g.lineWidth = 2; g.beginPath();
      const tx = px + 6 + r * 18, ty = py + 10 + r3 * 16;
      g.moveTo(tx, ty); g.lineTo(tx - 3, ty - 7); g.moveTo(tx, ty); g.lineTo(tx + 3, ty - 7); g.stroke();
    } else if (t === 1) { // pebbles
      circle(g, px + 4 + r2 * 24, py + 4 + r3 * 24, 2, '#86704a');
      circle(g, px + 4 + r3 * 24, py + 4 + r * 24, 1.5, '#b59c6c');
    } else if (t === 2) { // ripples
      g.strokeStyle = '#4a7fae'; g.lineWidth = 2; g.beginPath();
      g.arc(px + 8 + r2 * 16, py + 14 + r3 * 10, 6, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
    } else if (t === 3) { // stepping stones
      for (let i = 0; i < 3; i++)
        oval(g, px + 6 + i * 10, py + 10 + hash(x, y, 3 + i) * 12, 4.5, 3.5, '#b9c4c9');
    } else if (t === 4) { // thicket
      for (let i = 0; i < 4; i++) {
        const bx = px + 8 + hash(x, y, 3 + i) * 16, by = py + 8 + hash(x, y, 7 + i) * 16;
        circle(g, bx, by, 8, '#24421f'); circle(g, bx - 2, by - 2, 3, '#2f5529');
      }
    } else if (t === 5) { // rock
      g.fillStyle = '#62646a'; g.beginPath();
      g.moveTo(px + 5, py + 24); g.lineTo(px + 3 + r * 6, py + 11); g.lineTo(px + 14, py + 4 + r2 * 4);
      g.lineTo(px + 26, py + 9); g.lineTo(px + 29, py + 23); g.lineTo(px + 17, py + 29); g.fill();
      g.fillStyle = '#85878d'; g.beginPath();
      g.moveTo(px + 8, py + 13); g.lineTo(px + 14, py + 7); g.lineTo(px + 23, py + 11); g.lineTo(px + 14, py + 15); g.fill();
    }
  }
  return c;
}

// Tree crowns over the canopy tiles (drawn only for Sampati)
export function renderCanopy(map) {
  const [c, g] = layer(map);
  const crowns = ['#12281a', '#16321a', '#0f2416'];
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
    if (!map.canopy[y][x]) continue;
    const r = hash(x, y, 11);
    circle(g, (x + 0.3 + r * 0.4) * T, (y + 0.3 + hash(x, y, 12) * 0.4) * T, T * 0.78, crowns[Math.floor(r * 3)]);
  }
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++)
    if (map.canopy[y][x] && hash(x, y, 13) < 0.5)
      circle(g, (x + 0.4) * T, (y + 0.35) * T, T * 0.28, '#1d3f22');
  return c;
}

// Everything below draws at screen position (X, Y); s = pixels per tile

export function drawLamp(g, X, Y, s) {
  g.fillStyle = '#3a2a1a'; g.fillRect(X - s * 0.05, Y - s * 0.6, s * 0.1, s * 0.75);
  g.fillRect(X - s * 0.16, Y + s * 0.1, s * 0.32, s * 0.08);
  circle(g, X, Y - s * 0.66, s * 0.17, '#ffd27a');
  circle(g, X, Y - s * 0.66, s * 0.08, '#fff6dc');
}

export function drawPerson(g, X, Y, s, robe, lantern = '#ffd27a') {
  oval(g, X, Y + s * 0.1, s * 0.2, s * 0.28, robe);
  circle(g, X, Y - s * 0.24, s * 0.13, '#d9a878');
  if (lantern) circle(g, X + s * 0.27, Y + s * 0.04, s * 0.075, lantern);
}

// Seen from above, walking up the screen
export function drawElephant(g, X, Y, s, alpha = 1) {
  g.save(); g.globalAlpha = alpha;
  oval(g, X - s * 0.48, Y - s * 0.62, s * 0.3, s * 0.38, '#6c6e76'); // ears
  oval(g, X + s * 0.48, Y - s * 0.62, s * 0.3, s * 0.38, '#6c6e76');
  oval(g, X, Y, s * 0.55, s * 0.8, '#7d7f87'); // body
  circle(g, X, Y - s * 0.72, s * 0.38, '#8a8c94'); // head
  g.strokeStyle = '#8a8c94'; g.lineWidth = s * 0.16; g.lineCap = 'round'; // trunk
  g.beginPath(); g.moveTo(X, Y - s * 1.0); g.lineTo(X, Y - s * 1.4); g.stroke();
  g.strokeStyle = '#f1ead8'; g.lineWidth = s * 0.06; // tusks
  g.beginPath(); g.moveTo(X - s * 0.2, Y - s * 1.0); g.lineTo(X - s * 0.26, Y - s * 1.22);
  g.moveTo(X + s * 0.2, Y - s * 1.0); g.lineTo(X + s * 0.26, Y - s * 1.22); g.stroke();
  g.restore();
}

// Carved stone that marks a ford
export function drawMarker(g, X, Y, s) {
  oval(g, X, Y, s * 0.24, s * 0.2, '#cfcfcf');
  g.strokeStyle = '#7b7b7b'; g.lineWidth = Math.max(1, s * 0.05);
  g.beginPath(); g.arc(X, Y, s * 0.1, 0, Math.PI * 1.5); g.stroke();
}

// Sampati from above. The wings start burnt and short, and widen with every feather.
export function drawBird(g, X, Y, size, color, feathers = 0) {
  const span = size * (0.75 + 0.1 * feathers);
  g.save(); g.translate(X, Y); g.fillStyle = color;
  for (const d of [-1, 1]) {
    g.beginPath(); g.moveTo(0, -size * 0.18);
    g.quadraticCurveTo(d * span * 0.6, -size * 0.6, d * span, -size * 0.1);
    g.quadraticCurveTo(d * span * 0.5, size * 0.02, 0, size * 0.14);
    g.fill();
  }
  g.beginPath(); g.ellipse(0, 0, size * 0.14, size * 0.4, 0, 0, Math.PI * 2); g.fill(); // body
  g.beginPath(); g.moveTo(0, size * 0.25); g.lineTo(-size * 0.16, size * 0.58); g.lineTo(size * 0.16, size * 0.58); g.fill(); // tail
  g.restore();
}

export function drawFeather(g, X, Y, size, rot) {
  g.save(); g.translate(X, Y); g.rotate(rot);
  oval(g, 0, 0, size * 0.3, size, '#ffd27a');
  g.strokeStyle = '#a8782a'; g.lineWidth = Math.max(1, size * 0.1);
  g.beginPath(); g.moveTo(0, -size); g.lineTo(0, size * 1.3); g.stroke();
  g.restore();
}
