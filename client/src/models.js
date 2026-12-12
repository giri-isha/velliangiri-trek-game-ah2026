// Everything in the 3D world is built here from simple shapes: no model files, nothing to license.
import * as THREE from 'three';

export const hash = (x, y, n = 0) => {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(n + 1, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const noise = (x, y, n) => { // smooth value noise
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi, n), b = hash(xi + 1, yi, n), c = hash(xi, yi + 1, n), d = hash(xi + 1, yi + 1, n);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true, ...extra });
const part = (geo, material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z); m.castShadow = true;
  return m;
};

// A soft round glow, used for every flame and lantern
const glowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
export function glow(color, size, fog = false) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, blending: THREE.AdditiveBlending, depthWrite: false, fog }));
  s.scale.setScalar(size);
  return s;
}
export function nameTag(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = '600 34px Mukta, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 7; g.strokeStyle = 'rgba(5,8,20,0.85)'; g.strokeText(text, 128, 32);
  g.fillStyle = '#eef2ff'; g.fillText(text, 128, 32);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthWrite: false, fog: false }));
  s.scale.set(1.8, 0.45, 1);
  return s;
}

const ROBES = [
  { robe: '#e8892b', sash: '#f6c56a', head: '#b5451f' }, // saffron
  { robe: '#efe6d2', sash: '#c94f2c', head: '#efe6d2' }, // white with a red shawl
  { robe: '#9c2f3a', sash: '#e9b65a', head: '#e9b65a' }, // maroon
  { robe: '#d9b24a', sash: '#7a3b1c', head: '#7a3b1c' }, // ochre
];
export const companionLook = (i) => ROBES[i % ROBES.length];
export const MY_LOOK = { robe: '#f4f1e6', sash: '#3f6fb5', head: '#3f6fb5' };
export const MATE_LOOK = { robe: '#b9c8ee', sash: '#5a6fa8', head: '#5a6fa8' };
const SKIN = ['#b9824f', '#a06a3c', '#c99562', '#8f5a32'];

// A robed trekker with a head-cloth, a shawl, a lantern in the right hand and sometimes a staff
export function makePerson(look, { staff = false, seed = 0 } = {}) {
  const g = new THREE.Group(), body = new THREE.Group();
  const robe = mat(look.robe), skin = mat(SKIN[seed % SKIN.length], { flatShading: false });
  body.add(part(new THREE.CylinderGeometry(0.19, 0.31, 0.92, 10), robe, 0, 0.5));
  body.add(part(new THREE.CylinderGeometry(0.22, 0.19, 0.42, 10), robe, 0, 1.16));
  body.add(part(new THREE.SphereGeometry(0.22, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), robe, 0, 1.36)); // shoulders
  const sash = part(new THREE.TorusGeometry(0.24, 0.055, 6, 14), mat(look.sash), 0, 1.16);
  sash.rotation.set(Math.PI / 2, 0.75, 0); sash.scale.set(1, 1, 1.9);
  body.add(sash);
  body.add(part(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 8), skin, 0, 1.43)); // neck
  body.add(part(new THREE.SphereGeometry(0.155, 14, 12), skin, 0, 1.6));
  const cloth = part(new THREE.SphereGeometry(0.175, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(look.head), 0, 1.62);
  cloth.rotation.x = -0.25;
  body.add(cloth, part(new THREE.SphereGeometry(0.08, 8, 6), mat(look.head), 0, 1.66, -0.15)); // knot at the back
  const arm = (side) => {
    const pivot = new THREE.Group(); pivot.position.set(side * 0.25, 1.33, 0);
    pivot.add(part(new THREE.CylinderGeometry(0.06, 0.05, 0.52, 8), robe, 0, -0.26));
    pivot.add(part(new THREE.SphereGeometry(0.055, 8, 6), skin, 0, -0.54));
    body.add(pivot);
    return pivot;
  };
  const armL = arm(-1), armR = arm(1);
  // Lantern: a small brass cage round a flame, hanging from the right hand
  const lantern = new THREE.Group(); lantern.position.set(0, -0.7, 0);
  const flame = new THREE.MeshBasicMaterial({ color: '#ffd27a' });
  lantern.add(part(new THREE.CylinderGeometry(0.06, 0.075, 0.15, 6), flame));
  lantern.add(part(new THREE.CylinderGeometry(0.085, 0.085, 0.025, 6), mat('#6b5326'), 0, -0.085));
  lantern.add(part(new THREE.ConeGeometry(0.09, 0.07, 6), mat('#6b5326'), 0, 0.11));
  const halo = glow('#ffb24d', 0.9, true); lantern.add(halo);
  armR.add(lantern);
  if (staff) armL.add(part(new THREE.CylinderGeometry(0.02, 0.025, 1.7, 6), mat('#6a4a2a'), 0, -0.3, 0.06));
  const foot = (side) => { const f = part(new THREE.BoxGeometry(0.12, 0.07, 0.24), mat('#4a3524'), side * 0.1, 0.035, 0.04); g.add(f); return f; };
  g.add(body);
  g.userData = { body, armL, armR, footL: foot(-1), footR: foot(1), flame, halo, staff };
  return g;
}
// phase in seconds; moving and lit are booleans
export function animatePerson(g, phase, moving, lit = true) {
  const { body, armL, armR, footL, footR, flame, halo, staff } = g.userData;
  const s = moving ? Math.sin(phase * 9) : 0;
  body.position.y = moving ? Math.abs(Math.cos(phase * 9)) * 0.04 : Math.sin(phase * 1.6) * 0.008;
  body.rotation.z = s * 0.03;
  armL.rotation.x = staff ? -0.5 + s * 0.2 : s * 0.55;
  armR.rotation.x = -0.75 - s * 0.08; // the lantern is held out in front
  footL.position.z = 0.04 + s * 0.16; footR.position.z = 0.04 - s * 0.16;
  flame.color.set(lit ? '#ffd27a' : '#5a4a30');
  halo.visible = lit;
}

export function makeElephant(calf) {
  const g = new THREE.Group(), hide = mat('#6f6a70', { roughness: 1 }), dark = mat('#5b565c', { roughness: 1 });
  const body = part(new THREE.SphereGeometry(1, 14, 10), hide, 0, 1.75); body.scale.set(0.95, 0.9, 1.5);
  const head = part(new THREE.SphereGeometry(0.62, 12, 10), hide, 0, 2.05, -1.55); head.scale.set(1, 1.1, 0.95);
  g.add(body, head);
  const legs = [[-0.55, -0.85], [0.55, -0.85], [-0.55, 0.9], [0.55, 0.9]].map(([x, z]) => {
    const leg = part(new THREE.CylinderGeometry(0.27, 0.3, 1.2, 8), dark, x, 0.6, z); g.add(leg); return leg;
  });
  for (const side of [-1, 1]) {
    const ear = part(new THREE.SphereGeometry(0.55, 10, 8), dark, side * 0.72, 2.1, -1.3); ear.scale.set(0.16, 1, 0.8); ear.rotation.y = side * 0.5;
    const tusk = part(new THREE.ConeGeometry(0.06, 0.6, 6), mat('#efe6d2'), side * 0.3, 1.55, -2.05); tusk.rotation.x = -2.0;
    g.add(ear); if (!calf) g.add(tusk);
  }
  const trunk = new THREE.Group(); trunk.position.set(0, 1.95, -2.05);
  [0.24, 0.2, 0.16, 0.12].forEach((r, i) => trunk.add(part(new THREE.SphereGeometry(r, 8, 6), hide, 0, -i * 0.36, -Math.sin(i * 0.5) * 0.12)));
  g.add(trunk, part(new THREE.CylinderGeometry(0.03, 0.02, 0.8, 5), dark, 0, 1.6, 1.5));
  g.scale.setScalar(calf ? 0.5 : 0.85);
  g.userData = { legs, trunk };
  return g;
}
export function animateElephant(g, phase) {
  g.userData.legs.forEach((leg, i) => { leg.position.y = 0.6 + Math.max(0, Math.sin(phase * 2.4 + (i % 3) * 2.1)) * 0.12; });
  g.userData.trunk.rotation.x = Math.sin(phase * 1.2) * 0.2;
}

// A stone lamp post with a living flame. big: the tall lamp at the top of the hill.
export function makeLamp(big = false) {
  const g = new THREE.Group(), stone = mat('#8d8a84');
  g.add(part(new THREE.BoxGeometry(0.7, 0.18, 0.7), stone, 0, 0.09), part(new THREE.BoxGeometry(0.5, 0.14, 0.5), stone, 0, 0.25));
  g.add(part(new THREE.CylinderGeometry(0.11, 0.16, 1.35, 8), stone, 0, 0.99));
  g.add(part(new THREE.CylinderGeometry(0.3, 0.12, 0.16, 8), stone, 0, 1.74));
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.32, 8), new THREE.MeshBasicMaterial({ color: '#ffe2a0', fog: false }));
  flame.position.y = 1.98;
  const halo = glow('#ffab4a', 3.2); halo.position.y = 1.98;
  g.add(flame, halo);
  if (big) {
    g.scale.setScalar(2.2);
    // A column of light standing over the top of the hill, seen from anywhere on it
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.5, 30, 16, 1, true), new THREE.MeshBasicMaterial({
      color: '#ffdc9a', transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide,
    }));
    beam.position.y = 17;
    g.add(beam);
    g.userData.beam = beam;
  }
  Object.assign(g.userData, { flame, halo });
  return g;
}

// The summit shrine: a Swayambhu lingam under three great rocks, garlanded, with small oil lamps before it
export function makeShrine() {
  const g = new THREE.Group(), rock = mat('#6f6a66'), dark = mat('#1f1e22', { roughness: 0.4, flatShading: false });
  const boulder = (x, y, z, sx, sy, sz, ry) => { const b = part(new THREE.IcosahedronGeometry(1, 0), rock, x, y, z); b.scale.set(sx, sy, sz); b.rotation.y = ry; g.add(b); };
  g.add(part(new THREE.BoxGeometry(3.4, 0.2, 2.6), mat('#8d8a84'), 0, 0.1, 0.1)); // the stone floor before it
  boulder(-1.45, 1.05, -0.4, 0.85, 1.3, 1.05, 0.4); boulder(1.45, 1.05, -0.4, 0.85, 1.3, 1.05, 2.1); // two side rocks
  boulder(0, 1.1, -1.35, 1.7, 1.25, 0.75, 1.2); // the back rock
  boulder(0, 2.45, -0.5, 2.3, 0.42, 1.5, 0.3); // the overhang across them
  g.add(part(new THREE.CylinderGeometry(0.44, 0.48, 0.2, 18), dark, 0, 0.3, -0.35)); // the base
  g.add(part(new THREE.BoxGeometry(0.16, 0.08, 0.46), dark, 0, 0.32, 0.05)); // its spout, facing the path
  g.add(part(new THREE.CylinderGeometry(0.17, 0.19, 0.46, 18), dark, 0, 0.62, -0.35));
  g.add(part(new THREE.SphereGeometry(0.17, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), dark, 0, 0.85, -0.35));
  const garland = part(new THREE.TorusGeometry(0.3, 0.055, 6, 18), mat('#f29a1d'), 0, 0.44, -0.35); garland.rotation.x = Math.PI / 2;
  g.add(garland);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 6), new THREE.MeshBasicMaterial({ color: '#ffe2a0', fog: false }));
  for (const x of [-0.65, 0.65]) { // two small clay lamps
    g.add(part(new THREE.CylinderGeometry(0.1, 0.06, 0.07, 8), mat('#9a5a32'), x, 0.24, 0.2));
    const f = flame.clone(); f.position.set(x, 0.34, 0.2); g.add(f);
  }
  const halo = glow('#ffb45a', 3); halo.position.set(0, 0.8, -0.2); g.add(halo);
  // The column of light over the top, seen from anywhere on the hill
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.6, 30, 16, 1, true), new THREE.MeshBasicMaterial({
    color: '#ffdc9a', transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide,
  }));
  beam.position.y = 17.5; g.add(beam);
  g.scale.setScalar(1.35);
  g.userData = { flame, halo, beam };
  return g;
}

const WET = new Set([2, 3]);
// The hill itself: ground, stream, rocks, thickets, grass and trees. Returns the group and its trees (for fading).
// rocky: the summit, bare stone above the forest
export function buildHill(map, { rocky = false } = {}) {
  const group = new THREE.Group();
  const tile = (x, z) => map.tiles[Math.max(0, Math.min(map.h - 1, Math.floor(z)))][Math.max(0, Math.min(map.w - 1, Math.floor(x)))];

  // Ground: one mesh, coloured per tile, dipping where the water runs
  // It carries on well past the edge of the map (the edge tiles repeat), so the hill never ends in a void
  const SUB = 2, PAD = 40, gw = map.w + PAD * 2, gh = map.h + PAD * 2, geo = new THREE.PlaneGeometry(gw, gh, gw * SUB, gh * SUB);
  geo.rotateX(-Math.PI / 2); geo.translate(map.w / 2, 0, map.h / 2);
  const pos = geo.attributes.position, colors = new Float32Array(pos.count * 3), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const around = [tile(x - 0.01, z - 0.01), tile(x + 0.01, z - 0.01), tile(x - 0.01, z + 0.01), tile(x + 0.01, z + 0.01)];
    const n = noise(x / 3, z / 3, 7), fine = hash(Math.round(x * 2), Math.round(z * 2), 8);
    if (around.some((t) => WET.has(t))) { pos.setY(i, -0.42); c.set('#22362c'); }
    else {
      pos.setY(i, noise(x / 2.2, z / 2.2, 9) * 0.22 + fine * 0.05);
      if (around.includes(1)) c.set('#8a7551').offsetHSL(0, 0, (fine - 0.5) * 0.06);
      else if (around.includes(6)) c.set('#7d8c99').offsetHSL(0, 0, (fine - 0.5) * 0.08);
      else if (around.includes(5)) c.set('#4c5348');
      else if (rocky) c.setHSL(0.09 + n * 0.04, 0.13, 0.2 + n * 0.09 + fine * 0.03);
      else c.setHSL(0.31 + n * 0.05, 0.42, 0.17 + n * 0.07 + fine * 0.03);
    }
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, mat('#ffffff', { vertexColors: true, roughness: 1 }));
  ground.receiveShadow = true;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(gw, gh), new THREE.MeshStandardMaterial({
    color: '#2f6b96', roughness: 0.12, metalness: 0.35, transparent: true, opacity: 0.84,
  }));
  water.rotation.x = -Math.PI / 2; water.position.set(map.w / 2, -0.14, map.h / 2);
  group.add(ground, water);

  // Scatter: many copies of one shape, each placed by a callback
  const dummy = new THREE.Object3D();
  const scatter = (geometry, material, list, shadow = true) => {
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((o, i) => {
      dummy.position.set(o.x, o.y, o.z); dummy.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0);
      dummy.scale.set(o.sx ?? o.s, o.sy ?? o.s, o.sz ?? o.s); dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (o.color) mesh.setColorAt(i, c.set(o.color));
    });
    mesh.castShadow = shadow; mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const rocks = [], stones = [], bushes = [], blades = [], berries = [], trunks = [], crowns = [], trees = [];
  for (let z = 0; z < map.h; z++) for (let x = 0; x < map.w; x++) {
    const t = map.tiles[z][x], r = (n) => hash(x, z, n);
    if (t === 5) {
      const s = 0.5 + r(20) * 0.28;
      rocks.push({ x: x + 0.5 + (r(21) - 0.5) * 0.2, y: s * 0.45, z: z + 0.5 + (r(22) - 0.5) * 0.2, sx: s, sy: s * (0.75 + r(23) * 0.5), sz: s, ry: r(24) * 6, rx: r(25), color: r(26) < 0.5 ? '#84878f' : '#70747c' });
      if (r(27) < 0.5) rocks.push({ x: x + 0.2 + r(28) * 0.6, y: 0.12, z: z + 0.2 + r(29) * 0.6, s: 0.2 + r(30) * 0.12, ry: r(31) * 6, color: '#62666e' });
    } else if (t === 3) {
      for (let i = 0; i < 3; i++) stones.push({ x: x + 0.2 + i * 0.3, y: -0.12, z: z + 0.3 + r(40 + i) * 0.4, sx: 0.2, sy: 0.09, sz: 0.17, ry: r(44 + i) * 6 });
    } else if (t === 4) {
      for (let i = 0; i < 4; i++) {
        const s = 0.24 + r(50 + i) * 0.16, bx = x + 0.15 + r(54 + i) * 0.7, bz = z + 0.15 + r(58 + i) * 0.7;
        bushes.push({ x: bx, y: s * 0.7, z: bz, sx: s, sy: s * 0.85, sz: s, ry: r(62 + i) * 6, color: r(66 + i) < 0.5 ? '#214a2a' : '#2b5a30' });
        if (r(70 + i) < 0.35) berries.push({ x: bx + s * 0.5, y: s * 1.2, z: bz + s * 0.4, s: 0.045 });
      }
    } else if (t === 0 && rocky && r(120) < 0.1) { // loose stones on the bare summit
      rocks.push({ x: x + r(121), y: 0.1, z: z + r(122), s: 0.14 + r(123) * 0.16, ry: r(124) * 6, color: '#77736e' });
    } else if (t === 0 && r(80) < (rocky ? 0.2 : 0.6)) {
      for (let i = 0; i < 3; i++) blades.push({ x: x + r(81 + i), y: 0.2, z: z + r(84 + i), sx: 1, sy: 0.5 + r(87 + i) * 0.6, sz: 1, ry: r(90 + i) * 6, rz: (r(93 + i) - 0.5) * 0.5, color: r(96 + i) < 0.5 ? '#5f9a52' : '#74ad5c' });
    }
    if (map.canopy[z][x] && t !== 2 && t !== 3 && t !== 5 && r(100) < 0.5) {
      const h = 2.6 + r(101) * 1.6, tx = x + 0.2 + r(102) * 0.6, tz = z + 0.2 + r(103) * 0.6, w = 1.15 + r(104) * 0.7;
      const hue = 0.3 + r(105) * 0.08, first = crowns.length;
      trunks.push({ x: tx, y: h / 2, z: tz, sx: 1, sy: h, sz: 1, ry: r(106) * 6, rz: (r(107) - 0.5) * 0.08 });
      crowns.push({ x: tx, y: h + w * 0.45, z: tz, sx: w, sy: w * 0.8, sz: w, ry: r(108) * 6, color: c.setHSL(hue, 0.45, 0.16 + r(109) * 0.05).getStyle() });
      crowns.push({ x: tx + (r(110) - 0.5) * 0.7, y: h + w * 1.05, z: tz + (r(111) - 0.5) * 0.7, sx: w * 0.7, sy: w * 0.62, sz: w * 0.7, ry: r(112) * 6, color: c.setHSL(hue, 0.5, 0.21 + r(113) * 0.05).getStyle() });
      crowns.push({ x: tx + (r(114) - 0.5) * 1.1, y: h + w * 0.3, z: tz + (r(115) - 0.5) * 1.1, sx: w * 0.6, sy: w * 0.5, sz: w * 0.6, ry: r(116) * 6, color: c.setHSL(hue + 0.02, 0.4, 0.13).getStyle() });
      trees.push({ x: tx, z: tz, first, shown: 1 });
    }
  }
  scatter(new THREE.IcosahedronGeometry(1, 0), mat('#ffffff'), rocks);
  scatter(new THREE.IcosahedronGeometry(1, 1), mat('#aab3b6', { roughness: 0.6 }), stones);
  scatter(new THREE.IcosahedronGeometry(1, 1), mat('#ffffff'), bushes);
  scatter(new THREE.SphereGeometry(1, 6, 5), new THREE.MeshBasicMaterial({ color: '#c8463a' }), berries, false);
  scatter(new THREE.ConeGeometry(0.05, 0.4, 3), mat('#ffffff'), blades, false);
  scatter(new THREE.CylinderGeometry(0.08, 0.16, 1, 7), mat('#2e2219', { roughness: 1 }), trunks);
  const crownMesh = scatter(new THREE.IcosahedronGeometry(1, 1), mat('#ffffff'), crowns);

  // Tree crowns shrink away near a point (the player), so the overhead camera can see under them
  const fade = (px, pz, dt) => {
    let dirty = false;
    for (const t of trees) {
      const d = Math.hypot(t.x - px, t.z - pz - 2.5); // the camera looks from the south, so open up that side
      const want = Math.max(0.001, Math.min(1, (d - 4) / 2.5));
      if (Math.abs(want - t.shown) < 0.005) continue;
      t.shown += (want - t.shown) * Math.min(1, dt * 6);
      for (let i = 0; i < 3; i++) {
        const o = crowns[t.first + i];
        dummy.position.set(o.x, o.y, o.z); dummy.rotation.set(0, o.ry, 0);
        dummy.scale.set(o.sx * t.shown, o.sy * t.shown, o.sz * t.shown); dummy.updateMatrix();
        crownMesh.setMatrixAt(t.first + i, dummy.matrix);
      }
      dirty = true;
    }
    if (dirty) crownMesh.instanceMatrix.needsUpdate = true;
  };
  return { group, fade, water };
}
