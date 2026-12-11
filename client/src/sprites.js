// All art is drawn in code: no image files, nothing to license.
export const T = 40; // pixels per tile in the pre-rendered layers

export const hash = (x, y, n = 0) => {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(n + 1, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const circle = (g, x, y, r, color) => {
  g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
};
const oval = (g, x, y, rx, ry, color, rot = 0) => {
  g.fillStyle = color; g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); g.fill();
};
const layer = (map) => {
  const c = document.createElement('canvas');
  c.width = map.w * T; c.height = map.h * T;
  return [c, c.getContext('2d')];
};
const each = (map, fn) => {
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) fn(x, y, map.tiles[y][x]);
};

// ---------- Pre-rendered layers (painted once, blitted every frame) ----------

export function renderTerrain(map) {
  const [c, g] = layer(map);
  const mid = (x, y) => [(x + 0.5) * T, (y + 0.5) * T];

  // Forest floor: mottled greens
  g.fillStyle = '#2c5632'; g.fillRect(0, 0, c.width, c.height);
  const greens = ['#33623a', '#27502e', '#3a6c3f', '#2a5a35', '#305f31'];
  each(map, (x, y) => {
    for (let i = 0; i < 2; i++) {
      g.globalAlpha = 0.55;
      circle(g, (x + hash(x, y, i)) * T, (y + hash(x, y, i + 2)) * T, T * (0.45 + hash(x, y, i + 4) * 0.5),
        greens[Math.floor(hash(x, y, i + 6) * greens.length)]);
    }
  });
  g.globalAlpha = 1;

  // Pilgrim path: worn earth with a darker verge. One blob per tile gives a soft, hand-laid edge.
  each(map, (x, y, t) => { if (t === 1) circle(g, ...mid(x, y), T * 0.8, '#5b4a30'); });
  each(map, (x, y, t) => { if (t === 1) circle(g, ...mid(x, y), T * 0.66, '#a88f62'); });
  each(map, (x, y, t) => {
    if (t !== 1) return;
    g.globalAlpha = 0.5;
    circle(g, (x + hash(x, y, 20)) * T, (y + hash(x, y, 21)) * T, T * 0.3, '#b9a174');
    g.globalAlpha = 1;
    for (let i = 0; i < 3; i++)
      circle(g, (x + hash(x, y, 22 + i)) * T, (y + hash(x, y, 26 + i)) * T, 1.5 + hash(x, y, 30 + i) * 2,
        i ? '#8a7450' : '#c9b48a');
  });

  // Stream: muddy bank, deep water, lighter current
  const wet = (t) => t === 2 || t === 3;
  each(map, (x, y, t) => { if (wet(t)) circle(g, ...mid(x, y), T * 0.84, '#34422f'); });
  each(map, (x, y, t) => { if (wet(t)) circle(g, ...mid(x, y), T * 0.7, t === 3 ? '#3f7896' : '#1c4a73'); });
  each(map, (x, y, t) => {
    if (!wet(t)) return;
    g.globalAlpha = 0.6;
    circle(g, (x + 0.3 + hash(x, y, 40) * 0.4) * T, (y + 0.5) * T, T * 0.36, t === 3 ? '#5b97b3' : '#24608f');
    g.globalAlpha = 1;
  });
  // Fords: stepping stones
  each(map, (x, y, t) => {
    if (t !== 3) return;
    for (let i = 0; i < 4; i++) {
      const px = (x + 0.14 + i * 0.25) * T, py = (y + 0.3 + hash(x, y, 50 + i) * 0.4) * T;
      oval(g, px, py + 2, T * 0.13, T * 0.1, 'rgba(0,0,0,0.3)');
      oval(g, px, py, T * 0.13, T * 0.1, '#a9b3b6');
      oval(g, px - 1, py - 1.5, T * 0.07, T * 0.045, '#cfd7d8');
    }
  });

  // Grass details
  each(map, (x, y, t) => {
    if (t !== 0) return;
    const r = hash(x, y, 60);
    const px = (x + 0.2 + hash(x, y, 61) * 0.6) * T, py = (y + 0.3 + hash(x, y, 62) * 0.6) * T;
    if (r < 0.45) {
      g.strokeStyle = r < 0.2 ? '#4f8a4c' : '#42783f'; g.lineWidth = 1.6; g.lineCap = 'round'; g.beginPath();
      for (const d of [-4, 0, 4]) { g.moveTo(px, py); g.lineTo(px + d, py - 8 - Math.abs(d) * 0.3); }
      g.stroke();
    } else if (r < 0.52) {
      const col = r < 0.485 ? '#f3e9c8' : '#f0b64a';
      for (let i = 0; i < 3; i++) circle(g, px + (hash(x, y, 63 + i) - 0.5) * 14, py + (hash(x, y, 66 + i) - 0.5) * 14, 1.6, col);
    } else if (r < 0.56) {
      oval(g, px, py, 4, 2, '#7a5a2e', hash(x, y, 69) * 3);
    }
  });

  // Thickets: dense undergrowth
  each(map, (x, y, t) => {
    if (t !== 4) return;
    for (let i = 0; i < 6; i++) {
      const bx = (x + 0.15 + hash(x, y, 70 + i) * 0.7) * T, by = (y + 0.15 + hash(x, y, 80 + i) * 0.7) * T;
      const r = T * (0.2 + hash(x, y, 90 + i) * 0.1);
      circle(g, bx + 1.5, by + 2.5, r, 'rgba(0,0,0,0.3)');
      circle(g, bx, by, r, '#1b3a20');
      circle(g, bx - r * 0.3, by - r * 0.3, r * 0.55, '#2b5a30');
      circle(g, bx - r * 0.45, by - r * 0.45, r * 0.22, '#3d7340');
    }
    if (hash(x, y, 99) < 0.4) for (let i = 0; i < 3; i++)
      circle(g, (x + 0.25 + hash(x, y, 100 + i) * 0.5) * T, (y + 0.25 + hash(x, y, 104 + i) * 0.5) * T, 1.8, '#c8463a');
  });

  // Boulders
  each(map, (x, y, t) => {
    if (t !== 5) return;
    const px = x * T, py = y * T, a = hash(x, y, 110) * 6, b = hash(x, y, 111) * 6;
    oval(g, px + T * 0.55, py + T * 0.78, T * 0.45, T * 0.16, 'rgba(0,0,0,0.35)');
    const poly = (pts, color) => {
      g.fillStyle = color; g.beginPath();
      pts.forEach(([u, v], i) => (i ? g.lineTo(px + u * T, py + v * T) : g.moveTo(px + u * T, py + v * T)));
      g.fill();
    };
    poly([[0.1, 0.72], [0.08 + a / 100, 0.36], [0.36, 0.1 + b / 100], [0.72, 0.14], [0.92, 0.44], [0.86, 0.76], [0.5, 0.86]], '#63666e');
    poly([[0.08 + a / 100, 0.36], [0.36, 0.1 + b / 100], [0.72, 0.14], [0.6, 0.4], [0.3, 0.44]], '#8c9099');
    poly([[0.6, 0.4], [0.72, 0.14], [0.92, 0.44], [0.86, 0.76]], '#4b4e56');
    g.globalAlpha = 0.5; circle(g, px + T * 0.3, py + T * 0.7, 3, '#4f8a4c'); g.globalAlpha = 1; // moss
  });
  return c;
}

// Sampati's view: opaque tree crowns lit by the moon from the upper left
export function renderCanopySky(map) {
  const [c, g] = layer(map);
  const crowns = ['#14331d', '#183b22', '#112b19', '#1b4126'];
  each(map, (x, y) => {
    if (!map.canopy[y][x]) return;
    const cx = (x + 0.3 + hash(x, y, 11) * 0.4) * T, cy = (y + 0.3 + hash(x, y, 12) * 0.4) * T;
    circle(g, cx + 3, cy + 5, T * 0.82, 'rgba(3,10,8,0.55)');
    circle(g, cx, cy, T * 0.8, crowns[Math.floor(hash(x, y, 13) * crowns.length)]);
  });
  each(map, (x, y) => {
    if (!map.canopy[y][x]) return;
    const cx = (x + 0.3 + hash(x, y, 11) * 0.4) * T, cy = (y + 0.3 + hash(x, y, 12) * 0.4) * T;
    if (hash(x, y, 14) < 0.6) {
      circle(g, cx - T * 0.2, cy - T * 0.22, T * 0.4, 'rgba(46,98,58,0.75)');
      circle(g, cx - T * 0.3, cy - T * 0.32, T * 0.16, 'rgba(88,142,96,0.7)');
    }
  });
  return c;
}

// Seekers' view: the same trees from below, as dappled shade over the forest floor
export function renderCanopyGround(map) {
  const [c, g] = layer(map);
  each(map, (x, y) => {
    if (map.canopy[y][x]) circle(g, (x + 0.5) * T, (y + 0.5) * T, T * 0.95, '#04140b');
  });
  g.globalCompositeOperation = 'destination-out';
  each(map, (x, y) => {
    if (!map.canopy[y][x]) return;
    for (let i = 0; i < 2; i++)
      circle(g, (x + hash(x, y, 120 + i)) * T, (y + hash(x, y, 122 + i)) * T, T * (0.1 + hash(x, y, 124 + i) * 0.16), '#000');
  });
  return c;
}

// ---------- Characters and props, drawn at screen position (X, Y); s = pixels per tile ----------

const ROBES = [
  { robe: '#e8892b', sash: '#f6c56a', head: '#b5451f' }, // saffron
  { robe: '#efe6d2', sash: '#c94f2c', head: '#efe6d2' }, // white with a red shawl
  { robe: '#9c2f3a', sash: '#e9b65a', head: '#e9b65a' }, // maroon
  { robe: '#d9b24a', sash: '#7a3b1c', head: '#7a3b1c' }, // ochre
];
export const SEEKER_LOOK = { robe: '#f4f1e6', sash: '#3f6fb5', head: '#3f6fb5' };
export const MATE_LOOK = { robe: '#b9c8ee', sash: '#5a6fa8', head: '#5a6fa8' };
export const pilgrimLook = (i) => ROBES[i % ROBES.length];

// phase: seconds, for the walk bob. dir: 1 faces right, -1 left. lit: lantern burning.
export function drawPerson(g, X, Y, s, look, { phase = 0, moving = false, dir = 1, lit = true, staff = false } = {}) {
  const bob = moving ? Math.abs(Math.sin(phase * 9)) * s * 0.05 : Math.sin(phase * 2) * s * 0.008;
  const sway = moving ? Math.sin(phase * 9) * s * 0.03 : 0;
  oval(g, X, Y + s * 0.34, s * 0.25, s * 0.09, 'rgba(0,0,0,0.38)');
  const y = Y - bob;
  // feet
  if (moving) {
    oval(g, X - s * 0.08 + sway, Y + s * 0.31, s * 0.05, s * 0.03, '#3a2618');
    oval(g, X + s * 0.08 - sway, Y + s * 0.31, s * 0.05, s * 0.03, '#3a2618');
  }
  // robe
  g.fillStyle = look.robe; g.beginPath();
  g.moveTo(X - s * 0.15, y - s * 0.14);
  g.quadraticCurveTo(X - s * 0.27, y + s * 0.12, X - s * 0.23, y + s * 0.31);
  g.quadraticCurveTo(X, y + s * 0.37, X + s * 0.23, y + s * 0.31);
  g.quadraticCurveTo(X + s * 0.27, y + s * 0.12, X + s * 0.15, y - s * 0.14);
  g.quadraticCurveTo(X, y - s * 0.22, X - s * 0.15, y - s * 0.14);
  g.fill();
  // shawl across the chest
  g.strokeStyle = look.sash; g.lineWidth = s * 0.075; g.lineCap = 'round'; g.beginPath();
  g.moveTo(X - dir * s * 0.13, y - s * 0.12); g.lineTo(X + dir * s * 0.17, y + s * 0.2); g.stroke();
  // head and head-cloth
  circle(g, X, y - s * 0.28, s * 0.125, '#c48a5c');
  g.fillStyle = look.head; g.beginPath(); g.arc(X, y - s * 0.3, s * 0.13, Math.PI, 0); g.fill();
  circle(g, X + dir * s * 0.05, y - s * 0.265, s * 0.016, '#2a1a10');
  // arm and lantern
  const lx = X + dir * s * 0.31, ly = y + s * 0.06 + sway * 0.5;
  g.strokeStyle = look.robe; g.lineWidth = s * 0.07; g.beginPath();
  g.moveTo(X + dir * s * 0.14, y - s * 0.06); g.lineTo(lx, ly - s * 0.08); g.stroke();
  g.strokeStyle = '#2b2118'; g.lineWidth = Math.max(1, s * 0.02); g.beginPath();
  g.moveTo(lx, ly - s * 0.08); g.lineTo(lx, ly - s * 0.02); g.stroke();
  g.fillStyle = '#2b2118'; g.fillRect(lx - s * 0.05, ly - s * 0.03, s * 0.1, s * 0.13);
  g.fillStyle = lit ? '#ffd98a' : '#5d4a2c'; g.fillRect(lx - s * 0.032, ly - s * 0.012, s * 0.064, s * 0.09);
  if (staff) {
    g.strokeStyle = '#6b4a2a'; g.lineWidth = s * 0.035; g.beginPath();
    g.moveTo(X - dir * s * 0.27, y - s * 0.34); g.lineTo(X - dir * s * 0.25, Y + s * 0.34); g.stroke();
  }
}

// From above, walking up the screen
export function drawElephant(g, X, Y, s, { alpha = 1, phase = 0, calf = false } = {}) {
  const k = calf ? 0.58 : 1, u = s * k;
  g.save(); g.globalAlpha = alpha;
  oval(g, X + u * 0.1, Y + u * 0.14, u * 0.72, u * 0.98, 'rgba(0,0,0,0.3)');
  // legs stepping in pairs
  const st = Math.sin(phase * 3.2) * u * 0.13;
  for (const [dx, dy, sg] of [[-0.42, -0.4, 1], [0.42, -0.4, -1], [-0.42, 0.45, -1], [0.42, 0.45, 1]])
    oval(g, X + dx * u, Y + dy * u - st * sg, u * 0.19, u * 0.24, '#5f6169');
  // tail
  g.strokeStyle = '#5f6169'; g.lineWidth = u * 0.06; g.lineCap = 'round'; g.beginPath();
  g.moveTo(X, Y + u * 0.8); g.quadraticCurveTo(X + Math.sin(phase * 2) * u * 0.2, Y + u * 1.0, X + Math.sin(phase * 2) * u * 0.12, Y + u * 1.15); g.stroke();
  // body, lit from the upper left
  const body = g.createRadialGradient(X - u * 0.2, Y - u * 0.25, u * 0.1, X, Y, u * 0.9);
  body.addColorStop(0, '#989aa3'); body.addColorStop(1, '#6d6f78');
  g.fillStyle = body; g.beginPath(); g.ellipse(X, Y, u * 0.56, u * 0.82, 0, 0, Math.PI * 2); g.fill();
  // ears flap gently
  const flap = 1 + Math.sin(phase * 1.7) * 0.08;
  oval(g, X - u * 0.5, Y - u * 0.66, u * 0.3 * flap, u * 0.4, '#62646c', -0.25);
  oval(g, X + u * 0.5, Y - u * 0.66, u * 0.3 * flap, u * 0.4, '#62646c', 0.25);
  oval(g, X - u * 0.5, Y - u * 0.66, u * 0.17 * flap, u * 0.26, '#8a7f86', -0.25);
  oval(g, X + u * 0.5, Y - u * 0.66, u * 0.17 * flap, u * 0.26, '#8a7f86', 0.25);
  // head, trunk, tusks
  circle(g, X, Y - u * 0.74, u * 0.38, '#8d8f98');
  g.strokeStyle = '#8d8f98'; g.lineWidth = u * 0.17; g.beginPath();
  g.moveTo(X, Y - u * 1.0);
  g.quadraticCurveTo(X + Math.sin(phase * 1.3) * u * 0.12, Y - u * 1.25, X + Math.sin(phase * 1.3) * u * 0.2, Y - u * 1.46); g.stroke();
  if (!calf) {
    g.strokeStyle = '#f3ecd8'; g.lineWidth = u * 0.065; g.beginPath();
    g.moveTo(X - u * 0.2, Y - u * 1.0); g.lineTo(X - u * 0.27, Y - u * 1.25);
    g.moveTo(X + u * 0.2, Y - u * 1.0); g.lineTo(X + u * 0.27, Y - u * 1.25); g.stroke();
  }
  circle(g, X - u * 0.17, Y - u * 0.86, u * 0.035, '#1c1c22');
  circle(g, X + u * 0.17, Y - u * 0.86, u * 0.035, '#1c1c22');
  g.restore();
}

// Stone lamp pillar with a living flame
export function drawLamp(g, X, Y, s, t) {
  oval(g, X, Y + s * 0.3, s * 0.3, s * 0.1, 'rgba(0,0,0,0.4)');
  g.fillStyle = '#5a5d66'; g.fillRect(X - s * 0.24, Y + s * 0.16, s * 0.48, s * 0.14);
  g.fillStyle = '#747781'; g.fillRect(X - s * 0.17, Y + s * 0.06, s * 0.34, s * 0.11);
  g.fillStyle = '#676a73'; g.fillRect(X - s * 0.075, Y - s * 0.52, s * 0.15, s * 0.6);
  g.fillStyle = '#8b8e98'; g.fillRect(X - s * 0.075, Y - s * 0.52, s * 0.05, s * 0.6);
  g.fillStyle = '#747781'; g.beginPath();
  g.moveTo(X - s * 0.2, Y - s * 0.62); g.lineTo(X + s * 0.2, Y - s * 0.62);
  g.lineTo(X + s * 0.11, Y - s * 0.5); g.lineTo(X - s * 0.11, Y - s * 0.5); g.fill();
  const f = 1 + Math.sin(t * 11 + X) * 0.1 + Math.sin(t * 23) * 0.05;
  g.fillStyle = '#ff9a2e'; g.beginPath();
  g.moveTo(X, Y - s * (0.62 + 0.3 * f));
  g.quadraticCurveTo(X + s * 0.13, Y - s * 0.72, X, Y - s * 0.62);
  g.quadraticCurveTo(X - s * 0.13, Y - s * 0.72, X, Y - s * (0.62 + 0.3 * f)); g.fill();
  oval(g, X, Y - s * 0.68, s * 0.045, s * 0.08 * f, '#fff3c9');
}

// Carved stone that marks a ford
export function drawMarker(g, X, Y, s) {
  oval(g, X + 1, Y + s * 0.12, s * 0.25, s * 0.1, 'rgba(0,0,0,0.35)');
  g.fillStyle = '#9da1a8'; g.beginPath();
  g.moveTo(X - s * 0.2, Y + s * 0.14); g.lineTo(X - s * 0.17, Y - s * 0.2);
  g.quadraticCurveTo(X, Y - s * 0.36, X + s * 0.17, Y - s * 0.2); g.lineTo(X + s * 0.2, Y + s * 0.14); g.fill();
  g.strokeStyle = '#4d5057'; g.lineWidth = Math.max(1, s * 0.035); g.lineCap = 'round';
  g.beginPath(); g.arc(X, Y - s * 0.07, s * 0.09, 0.3, Math.PI * 1.8); g.stroke(); // spiral
  g.beginPath(); g.moveTo(X - s * 0.1, Y + s * 0.07); g.quadraticCurveTo(X, Y + s * 0.02, X + s * 0.1, Y + s * 0.07); g.stroke(); // water line
}

// Sampati from above. Each wing has `slots` primary feathers: charred stubs until a pilgrim's
// homecoming regrows one, long and golden. mono = a flat colour, for his shadow on the ground.
export function drawBird(g, X, Y, size, { feathers = 0, slots = 8, t = 0, mono = null } = {}) {
  const perWing = Math.ceil(slots / 2);
  const flap = Math.sin(t * 3.2) * 0.1;
  g.save(); g.translate(X, Y);
  for (const d of [-1, 1]) {
    for (let i = perWing - 1; i >= 0; i--) {
      const grown = i * 2 + (d === 1 ? 1 : 0) < feathers;
      const a = d * (0.5 + (i / Math.max(1, perWing - 1)) * 1.15 + flap);
      const len = size * (grown ? 0.95 - i * 0.03 : 0.42);
      g.save(); g.rotate(a);
      g.fillStyle = mono || (grown ? (i % 2 ? '#f2c46d' : '#e3a94a') : '#4a2f22');
      g.beginPath(); g.ellipse(0, -len * 0.55, size * 0.085, len * 0.5, 0, 0, Math.PI * 2); g.fill();
      if (!mono && grown) {
        g.strokeStyle = 'rgba(140,90,30,0.7)'; g.lineWidth = Math.max(0.6, size * 0.012);
        g.beginPath(); g.moveTo(0, -len * 0.1); g.lineTo(0, -len); g.stroke();
      }
      g.restore();
    }
    // shoulder
    g.fillStyle = mono || '#7a4c22'; g.beginPath();
    g.ellipse(d * size * 0.2, -size * 0.06, size * 0.26, size * 0.13, d * 0.5, 0, Math.PI * 2); g.fill();
  }
  // tail fan
  g.fillStyle = mono || '#6a3f1c';
  for (const a of [-0.35, 0, 0.35]) {
    g.save(); g.rotate(Math.PI + a); g.beginPath();
    g.ellipse(0, -size * 0.42, size * 0.07, size * 0.2, 0, 0, Math.PI * 2); g.fill(); g.restore();
  }
  // body, head, beak
  g.fillStyle = mono || '#8a5a2b'; g.beginPath(); g.ellipse(0, 0, size * 0.15, size * 0.34, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = mono || '#efe6d2'; g.beginPath(); g.arc(0, -size * 0.33, size * 0.11, 0, Math.PI * 2); g.fill();
  g.fillStyle = mono || '#f0a92e'; g.beginPath();
  g.moveTo(-size * 0.045, -size * 0.41); g.lineTo(0, -size * 0.54); g.lineTo(size * 0.045, -size * 0.41); g.fill();
  g.restore();
}

export function drawFeather(g, X, Y, size, rot) {
  g.save(); g.translate(X, Y); g.rotate(rot);
  g.fillStyle = '#f2c46d'; g.beginPath();
  g.moveTo(0, -size); g.quadraticCurveTo(size * 0.42, -size * 0.2, 0, size * 0.8);
  g.quadraticCurveTo(-size * 0.42, -size * 0.2, 0, -size); g.fill();
  g.strokeStyle = '#9a6a22'; g.lineWidth = Math.max(1, size * 0.09);
  g.beginPath(); g.moveTo(0, -size * 0.9); g.lineTo(0, size * 1.25); g.stroke();
  g.restore();
}
