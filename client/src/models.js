// Everything in the 3D world is built here: the hill from CC0 photo-scanned textures and models (assets.js),
// the people and lamps from simple shapes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { A, LITE } from './assets';

export const hash = (x, y, n = 0) => {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(n + 1, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const noise = (x, y, n, px = 0, py = 0) => { // smooth value noise; px, py: repeat every that many units, for seamless textures
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const wx = (i) => (px ? ((i % px) + px) % px : i), wy = (i) => (py ? ((i % py) + py) % py : i);
  const a = hash(wx(xi), wy(yi), n), b = hash(wx(xi + 1), wy(yi), n), c = hash(wx(xi), wy(yi + 1), n), d = hash(wx(xi + 1), wy(yi + 1), n);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};

// Seamless grain painted once on a canvas, used both as colour detail (it darkens the base colour) and as bumps.
// fx, fy: lumps across and down (whole numbers, so it tiles); speck: share of dark flecks
function grain(seed, { fx = 4, fy = 4, lo = 0.6, speck = 0 } = {}) {
  const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'), img = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let v = 0, amp = 0.52;
    for (let o = 0, k = 1; o < 5; o++, k *= 2, amp /= 2) v += amp * noise((x / N) * fx * k, (y / N) * fy * k, seed + o, fx * k, fy * k);
    if (speck && hash(x, y, seed) < speck) v *= 0.35;
    const b = Math.round((lo + (1 - lo) * Math.min(1, v)) * 255);
    img.data.set([b, b, b, 255], (y * N + x) * 4);
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const TEX = { rock: grain(12, { fx: 3, fy: 3, lo: 0.5, speck: 0.02 }) };
const tex = (name, rx = 1, ry = rx) => { const t = TEX[name].clone(); t.repeat.set(rx, ry); return t; };
const textured = (name, bump, rx, ry) => { const t = tex(name, rx, ry); return { map: t, bumpMap: t, bumpScale: bump }; };

const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...extra });
const part = (geo, material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z); m.castShadow = true;
  return m;
};

// A soft round glow, used for every flame and lantern
const FIRE = new THREE.Color('#ffe2a0').multiplyScalar(4); // brighter than any lit surface, so only flames bloom
export const glowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
// A soft, lumpy patch of mist: overlapping faint blobs, fading out at the edge
export const mistTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  for (let i = 0; i < 26; i++) {
    const a = hash(i, 1, 900) * 6.28, d = hash(i, 2, 901) * 34, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d * 0.6, r = 14 + hash(i, 3, 902) * 22;
    const b = g.createRadialGradient(x, y, 0, x, y, r);
    b.addColorStop(0, 'rgba(255,255,255,0.22)'); b.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = b; g.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(c);
})();
// Light falling from a flame: bright at the top, fading to nothing towards the ground (v runs up the cone)
const coneTex = (() => {
  const c = document.createElement('canvas'); c.width = 4; c.height = 64;
  const g = c.getContext('2d'), r = g.createLinearGradient(0, 64, 0, 0);
  r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(1, 'rgba(255,255,255,1)');
  g.fillStyle = r; g.fillRect(0, 0, 4, 64);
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

const ROBES = [{ robe: '#e8892b' }, { robe: '#f2ede0' }, { robe: '#9c2f3a' }, { robe: '#d9b24a' }]; // saffron, white, maroon, ochre
export const companionLook = (i) => ROBES[i % ROBES.length];
export const MY_LOOK = { robe: '#f4f1e6' };
export const MATE_LOOK = { robe: '#a9bde8' }; // teammates in pale blue, to tell them from the companions
const SKIN = ['#ffffff', '#e8d4c4', '#f4e2d0', '#d8bca8']; // multiplies the skin texture: a little variety in tone
const SPEED = 4; // how fast trekkers walk in the game, tiles (metres) a second: the steps are sped up to match

const BODY = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0.1), 1.1);
// A pilgrim: a MakeHuman body (CC0) in a linen kurta and dhoti, barefoot, a brass lantern in the right hand.
// look.robe tints the cloth; seed picks the skin tone, and man or woman unless woman is given.
export function makePerson(look, { seed = 0, woman = seed % 2 } = {}) {
  const src = A.people[woman ? 'woman' : 'man'], g = new THREE.Group();
  const body = cloneSkinned(src.scene);
  body.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    o.boundingSphere = BODY; // one sphere that holds every pose, so people off screen are skipped (shadow passes too)
    if (o.material.name === 'robe') { o.material = o.material.clone(); o.material.color.set(look.robe); }
    if (o.material.name === 'skin') { o.material = o.material.clone(); o.material.color.set(SKIN[seed % SKIN.length]); }
  });
  const mixer = new THREE.AnimationMixer(body), clip = (n) => mixer.clipAction(src.animations.find((a) => a.name === n));
  const walk = clip('walk'), idle = clip('idle');
  walk.play(); idle.play(); walk.setEffectiveWeight(0);
  walk.timeScale = SPEED / src.walkSpeed;
  // The lantern hangs upright from the right hand, whatever the arm is doing
  const flame = new THREE.MeshBasicMaterial({ color: FIRE });
  const lantern = diya(0.3, flame), halo = glow('#ffb24d', 0.9, true);
  halo.position.y = 0.12; lantern.add(halo);
  g.add(body, lantern);
  // GLTFLoader drops the dot from 'wrist.R'
  g.userData = { mixer, walk, idle, hand: body.getObjectByName('wristR'), lantern, flame, halo, last: null, pace: 0 };
  return g;
}
const handAt = new THREE.Vector3();
// phase in seconds (it may run ahead of the clock by a fixed amount); moving and lit are booleans
export function animatePerson(g, phase, moving, lit = true) {
  const u = g.userData, dt = u.last === null ? 0 : Math.min(0.1, Math.max(0, phase - u.last));
  u.last = phase;
  u.pace += ((moving ? 1 : 0) - u.pace) * Math.min(1, dt * 8); // blend smoothly between standing and walking
  u.walk.setEffectiveWeight(u.pace); u.idle.setEffectiveWeight(1 - u.pace);
  u.mixer.update(dt);
  g.updateMatrixWorld(true);
  u.lantern.position.copy(g.worldToLocal(u.hand.getWorldPosition(handAt))).y -= 0.32;
  if (lit) u.flame.color.copy(FIRE); else u.flame.color.set('#5a4a30');
  u.halo.visible = lit;
}

// The brass diya lantern model, size tall, its flame drawn with flameMat (so each can flicker and go out on its own)
export function diya(size, flameMat) {
  const g = new THREE.Group();
  for (const m of A.diya) {
    const mesh = new THREE.Mesh(m.geo, /flame/i.test(m.mat.name) ? flameMat : m.mat);
    mesh.castShadow = !/flame|glass/i.test(m.mat.name);
    g.add(mesh);
  }
  g.scale.setScalar(size);
  g.userData.flame = g.children.find((c) => c.material === flameMat);
  return g;
}

// A stone lamp post with a living flame. big: the tall lamp at the top of the hill.
export function makeLamp(big = false) {
  const g = new THREE.Group(), stone = mat('#6f6a62', textured('rock', 2));
  g.add(part(new THREE.BoxGeometry(0.7, 0.18, 0.7), stone, 0, 0.09), part(new THREE.BoxGeometry(0.5, 0.14, 0.5), stone, 0, 0.25));
  g.add(part(new THREE.CylinderGeometry(0.11, 0.16, 1.35, 8), stone, 0, 0.99));
  g.add(part(new THREE.CylinderGeometry(0.24, 0.12, 0.12, 8), stone, 0, 1.72));
  const lamp = diya(0.5, new THREE.MeshBasicMaterial({ color: FIRE, fog: false })); lamp.position.y = 1.78;
  const flame = lamp.userData.flame;
  const halo = glow('#ffab4a', 3.2); halo.position.y = 1.98;
  // The flame's light seen in the air, spreading down to the ground (strongest in mist: see the game loop)
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 1.5, 1.9, 24, 1, true), new THREE.MeshBasicMaterial({
    color: '#ffb768', alphaMap: coneTex, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  }));
  cone.position.y = 0.95;
  g.add(lamp, halo, cone);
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
  Object.assign(g.userData, { flame, halo, cone });
  return g;
}

// A bamboo gate across a way through a ledge (two tiles wide), shut until its lamp is lit
export function makeGate() {
  const g = new THREE.Group(), cane = mat('#d8c08a', { map: A.bark, normalMap: A.barkN, roughness: 0.7 });
  for (let i = 0; i < 9; i++) { // upright canes, a little uneven
    const h = 1.9 + Math.sin(i * 2.7) * 0.12, c = part(new THREE.CylinderGeometry(0.045, 0.05, h, 7), cane, -0.92 + i * 0.23, h / 2, 0);
    c.rotation.z = Math.sin(i * 1.9) * 0.03; g.add(c);
  }
  for (const y of [0.45, 1.5]) { // two cross rails, lashed on
    const rail = part(new THREE.CylinderGeometry(0.04, 0.04, 2.1, 7), cane, 0, y, 0.06); rail.rotation.z = Math.PI / 2; g.add(rail);
  }
  g.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  return g;
}

// The summit shrine: a Swayambhu lingam under three great rocks, garlanded, with small oil lamps before it
export function makeShrine() {
  const g = new THREE.Group(), dark = mat('#1f1e22', { roughness: 0.35 });
  const boulder = (x, y, z, sx, sy, sz, ry) => { // centred at x, y, z with half-sizes sx, sy, sz
    const r = A.rocks[g.children.length % 2], b = part(r.geo, r.mat, x, y - sy, z);
    b.scale.set(sx * 2, (sy * 2) / r.h, sz * 2); b.rotation.y = ry; b.receiveShadow = true; g.add(b);
  };
  g.add(part(new THREE.BoxGeometry(3.4, 0.2, 2.6), mat('#6f6a62', textured('rock', 2, 2, 2)), 0, 0.1, 0.1)); // the stone floor before it
  boulder(-1.45, 1.05, -0.4, 0.85, 1.3, 1.05, 0.4); boulder(1.45, 1.05, -0.4, 0.85, 1.3, 1.05, 2.1); // two side rocks
  boulder(0, 1.1, -1.35, 1.7, 1.25, 0.75, 1.2); // the back rock
  boulder(0, 2.45, -0.5, 2.3, 0.42, 1.5, 0.3); // the overhang across them
  g.add(part(new THREE.CylinderGeometry(0.44, 0.48, 0.2, 18), dark, 0, 0.3, -0.35)); // the base
  g.add(part(new THREE.BoxGeometry(0.16, 0.08, 0.46), dark, 0, 0.32, 0.05)); // its spout, facing the path
  g.add(part(new THREE.CylinderGeometry(0.17, 0.19, 0.46, 18), dark, 0, 0.62, -0.35));
  g.add(part(new THREE.SphereGeometry(0.17, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), dark, 0, 0.85, -0.35));
  const garland = part(new THREE.TorusGeometry(0.3, 0.055, 6, 18), mat('#f29a1d'), 0, 0.44, -0.35); garland.rotation.x = Math.PI / 2;
  g.add(garland);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 6), new THREE.MeshBasicMaterial({ color: FIRE, fog: false }));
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
// The ground layer (GROUND in assets.js) each tile type shows: grass, trail, water, stepping stones, thicket, ledge, wet rock, gate
const LAYER = [0, 1, 2, 2, 3, 5, 4, 1]; // a gate stands on the trail
export const WIND = { value: 0 }; // seconds; the game loop moves it on, and grass and leaves sway with it

// Sway in the wind, roots still and tips moving: k is how far, at height 1 in the model's own units
function sway(material, k) {
  material.onBeforeCompile = (s) => {
    s.uniforms.uTime = WIND;
    s.vertexShader = `uniform float uTime;\n${s.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 root = modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.);
      float bend = ${k.toFixed(4)} * max(0., position.y) * max(0., position.y);
      transformed.x += sin(uTime * 1.6 + root.x * 0.7 + root.z * 0.3) * bend;
      transformed.z += cos(uTime * 1.2 + root.z * 0.6) * bend * 0.6;`);
  };
  return material;
}

// The ground: six photo-scanned surfaces blended by per-vertex weights, with their normal and roughness maps.
// Each is sampled twice at different scales, so the repeat of the tiling is hard to see.
function groundMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 1 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uColor = { value: A.groundColor }; s.uniforms.uNormal = { value: A.groundNormal };
    s.vertexShader = `attribute vec3 w0;\nattribute vec3 w1;\nvarying vec3 vW0;\nvarying vec3 vW1;\nvarying vec2 vTile;\n${s.vertexShader}`
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW0 = w0; vW1 = w1; vTile = position.xz / 2.5;');
    s.fragmentShader = `uniform highp sampler2DArray uColor;\nuniform highp sampler2DArray uNormal;\nvarying vec3 vW0;\nvarying vec3 vW1;\nvarying vec2 vTile;\n${s.fragmentShader}`
      .replace('#include <map_fragment>', `
        float ws[6] = float[6](vW0.x, vW0.y, vW0.z, vW1.x, vW1.y, vW1.z);
        vec2 far = vTile * 0.29 + vec2(0.37, 0.71), dx = dFdx(vTile), dy = dFdy(vTile);
        vec4 gc = vec4(0.); vec3 gn = vec3(0.);
        for (int i = 0; i < 6; i++) if (ws[i] > 0.003) {
          vec3 a = vec3(vTile, float(i)), b = vec3(far, float(i));
          gc += mix(textureGrad(uColor, a, dx, dy), textureGrad(uColor, b, dx * 0.29, dy * 0.29), 0.35) * ws[i];
          gn += textureGrad(uNormal, a, dx, dy).xyz * ws[i];
        }
        diffuseColor.rgb *= gc.rgb;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gc.a * 1.1, 0.35, 1.);')
      .replace('#include <normal_fragment_maps>', `
        vec3 tn = normalize(gn * 2. - 1.), gT = normalize((viewMatrix * vec4(1., 0., 0., 0.)).xyz);
        gT = normalize(gT - normal * dot(normal, gT));
        normal = normalize(gT * tn.x + cross(gT, normal) * tn.y + normal * tn.z);`);
  };
  return m;
}

// A clump of grass: thin curving blades, dark at the root and lighter at the tip
function grassClump(blades = 9) {
  const pos = [], col = [], idx = [], root = new THREE.Color('#1f2b14'), tip = new THREE.Color('#8a9a52'), c = new THREE.Color();
  for (let b = 0; b < blades; b++) {
    const a = hash(b, 1, 600) * 6.28, r = hash(b, 2, 601) * 0.16, h = 0.22 + hash(b, 3, 602) * 0.32, lean = 0.2 + hash(b, 4, 603) * 0.3, w = 0.014 + hash(b, 5, 604) * 0.01;
    const ox = Math.cos(a), oz = Math.sin(a), base = pos.length / 3;
    for (let k = 0; k <= 3; k++) {
      const t = k / 3, out = r + lean * t * t * h, half = w * (1 - t * 0.92);
      pos.push(ox * out + oz * half, h * t, oz * out - ox * half, ox * out - oz * half, h * t, oz * out + ox * half);
      c.copy(root).lerp(tip, t * (0.7 + hash(b, 6, 605) * 0.3)); col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    }
    for (let k = 0; k < 3; k++) { const i = base + k * 2; idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); // lit like the ground beneath
  geo.setIndex(idx);
  return geo;
}

// A broadleaf tree: a bending trunk with a few limbs, and leaf cards (photographed sprigs) clustered at the limb ends.
// Returns its wood and its leaves as two geometries, and where its crown is.
function treeShape(seed) {
  const r = (n) => hash(seed, n, 700), wood = [], cards = [], up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
  const limb = (from, dir, len, r0, r1) => {
    const g = new THREE.CylinderGeometry(r1, r0, len + 0.2, 9, 3, true); // a little longer, so joints overlap without a gap
    g.translate(0, len / 2 - 0.1, 0); g.applyQuaternion(q.setFromUnitVectors(up, dir)); g.translate(from.x, from.y, from.z);
    wood.push(g);
    return from.clone().addScaledVector(dir, len);
  };
  const H = 2.4 + r(1) * 1.2, lean = new THREE.Vector3((r(2) - 0.5) * 0.25, 1, (r(3) - 0.5) * 0.25).normalize();
  const mid = limb(new THREE.Vector3(0, -0.2, 0), lean, H * 0.6, 0.2, 0.15);
  const top = limb(mid, new THREE.Vector3((r(4) - 0.5) * 0.4, 1, (r(5) - 0.5) * 0.4).normalize(), H * 0.5, 0.15, 0.08);
  const ends = [top];
  const n = 4 + Math.floor(r(6) * 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.28 + r(10 + i), t = 0.55 + r(20 + i) * 0.4;
    const from = new THREE.Vector3().lerpVectors(new THREE.Vector3(0, 0, 0), top, t);
    const dir = new THREE.Vector3(Math.cos(a), 0.55 + r(30 + i) * 0.5, Math.sin(a)).normalize();
    ends.push(limb(from, dir, 0.8 + r(40 + i) * 0.8, 0.08, 0.025));
  }
  const centre = ends.reduce((s, e) => s.add(e), new THREE.Vector3()).divideScalar(ends.length);
  const e = new THREE.Euler(), turn = new THREE.Matrix4(), card = new THREE.PlaneGeometry(1.1, 1.1);
  ends.forEach((end, j) => {
    for (let i = 0; i < (j ? 14 : 22); i++) {
      const k = j * 40 + i, g = card.clone();
      g.applyMatrix4(turn.makeRotationFromEuler(e.set((r(100 + k) - 0.5) * 2.4, r(200 + k) * 6.28, (r(300 + k) - 0.5) * 2.4)));
      const spread = j ? 0.75 : 1.05;
      g.translate(end.x + (r(400 + k) - 0.5) * 2 * spread, end.y + (r(500 + k) - 0.3) * spread, end.z + (r(600 + k) - 0.5) * 2 * spread);
      // Normals point out of the crown, so it shades like one rounded mass of leaves instead of flat cards
      const p = g.attributes.position, nrm = g.attributes.normal, v = new THREE.Vector3();
      for (let m = 0; m < p.count; m++) { v.fromBufferAttribute(p, m).sub(centre); v.y += 0.6; v.normalize(); nrm.setXYZ(m, v.x, v.y, v.z); }
      cards.push(g);
    }
  });
  return { wood: mergeGeometries(wood), leaves: mergeGeometries(cards), crownY: centre.y };
}
let TREES; // three tree shapes, made once
const treeShapes = () => (TREES ??= [1, 2, 3].map(treeShape));

// The lie of the land, in metres: the hill rises towards the top (small z), each rock ledge is a step up to the
// next terrace, and the slope rolls gently from side to side. Everything that stands on the hill is placed with it.
export function terrain(map) {
  const SLOPE = 0.1, STEP = 0.6, ROLL = 0.7;
  const ledges = [];
  map.tiles.forEach((row, y) => { if (row.filter((t) => t === 5 || t === 7).length > map.w / 2) ledges.push(y); });
  // Height along the climb, sampled at each tile's edge and between; past the map it carries on level
  const rise = (z) => {
    z = Math.max(0, Math.min(map.h, z));
    let y = SLOPE * (map.h - z);
    for (const l of ledges) { const k = Math.max(0, Math.min(1, l + 1 - z)); y += STEP * k * k * (3 - 2 * k); } // a smooth step across the ledge row
    return y;
  };
  return (x, z) => rise(z) + (noise(x / 9, z / 9, 77) - 0.5) * ROLL;
}

// The hill itself: ground, stream, rocks, thickets, grass, ferns and trees. Returns the group, a fade for the tree crowns, and the water.
// rocky: the summit, bare stone above the forest
export function buildHill(map, { rocky = false } = {}) {
  const group = new THREE.Group(), height = terrain(map);
  const tile = (x, z) => map.tiles[Math.max(0, Math.min(map.h - 1, Math.floor(z)))][Math.max(0, Math.min(map.w - 1, Math.floor(x)))];
  const shaded = (x, z) => map.canopy[Math.max(0, Math.min(map.h - 1, Math.floor(z)))][Math.max(0, Math.min(map.w - 1, Math.floor(x)))];

  // Ground: one mesh, dipping where the water runs, each vertex weighting the surfaces of the tiles around it.
  // It carries on well past the edge of the map (the edge tiles repeat), so the hill never ends in a void
  const SUB = 2, PAD = 40, gw = map.w + PAD * 2, gh = map.h + PAD * 2, geo = new THREE.PlaneGeometry(gw, gh, gw * SUB, gh * SUB);
  geo.rotateX(-Math.PI / 2); geo.translate(map.w / 2, 0, map.h / 2);
  const pos = geo.attributes.position, w0 = new Float32Array(pos.count * 3), w1 = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), fine = hash(Math.round(x * 2), Math.round(z * 2), 8);
    const exact = [tile(x - 0.01, z - 0.01), tile(x + 0.01, z - 0.01), tile(x - 0.01, z + 0.01), tile(x + 0.01, z + 0.01)];
    pos.setY(i, height(x, z) + (exact.some((t) => WET.has(t)) ? -0.42 : noise(x / 2.2, z / 2.2, 9) * 0.22 + fine * 0.05));
    // Blend over a wobbly half tile, so the edges between surfaces are not straight lines
    const jx = (noise(x * 1.3, z * 1.3, 21) - 0.5) * 0.8, jz = (noise(x * 1.3, z * 1.3, 22) - 0.5) * 0.8, w = [0, 0, 0, 0, 0, 0];
    for (const [ax, az] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) {
      const t = tile(x + ax + jx, z + az + jz);
      if (t !== 0) w[LAYER[t]] += 0.25;
      else if (rocky) w[5] += 0.25;
      else if (shaded(x + ax + jx, z + az + jz)) { w[3] += 0.15; w[0] += 0.1; } // leaf litter under the trees
      else w[0] += 0.25;
    }
    w0.set(w.slice(0, 3), i * 3); w1.set(w.slice(3), i * 3);
  }
  geo.setAttribute('w0', new THREE.BufferAttribute(w0, 3)); geo.setAttribute('w1', new THREE.BufferAttribute(w1, 3));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, groundMaterial());
  ground.receiveShadow = true;
  // Water: a sheet following the land just under the dry ground, so it shows only where the ground dips for the stream and pools
  const wgeo = new THREE.PlaneGeometry(gw, gh, gw * SUB, gh * SUB);
  wgeo.rotateX(-Math.PI / 2); wgeo.translate(map.w / 2, 0, map.h / 2);
  const wpos = wgeo.attributes.position;
  for (let i = 0; i < wpos.count; i++) wpos.setY(i, height(wpos.getX(i), wpos.getZ(i)) - 0.24);
  wgeo.computeVertexNormals();
  const water = new THREE.Mesh(wgeo, new THREE.MeshStandardMaterial({
    color: '#0e2026', roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.72,
  }));
  group.add(ground, water);

  // Scatter: many copies of one shape
  const dummy = new THREE.Object3D(), c = new THREE.Color();
  const place = (o) => {
    dummy.position.set(o.x, o.y + height(o.x, o.z), o.z); dummy.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0);
    dummy.scale.set(o.sx ?? o.s, o.sy ?? o.s, o.sz ?? o.s); dummy.updateMatrix();
    return dummy.matrix;
  };
  // Copies are grouped by patch of the map, so patches out of sight or lost in the fog are skipped (see cull).
  // Each copy remembers its mesh and index in it.
  const CHUNK = 8, chunks = [];
  const scatter = (geometry, material, list, shadow = true) => {
    const patches = new Map();
    for (const o of list) {
      const k = `${Math.floor(o.x / CHUNK)},${Math.floor(o.z / CHUNK)}`;
      if (!patches.has(k)) patches.set(k, []);
      patches.get(k).push(o);
    }
    for (const patch of patches.values()) {
      const mesh = new THREE.InstancedMesh(geometry, material, patch.length);
      patch.forEach((o, i) => { mesh.setMatrixAt(i, place(o)); if (o.color) mesh.setColorAt(i, c.set(o.color)); o.mesh = mesh; o.index = i; });
      mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.computeBoundingSphere();
      group.add(mesh); chunks.push(mesh);
    }
  };
  // Hide every patch further than reach from x, z
  const cull = (x, z, reach) => {
    for (const m of chunks) m.visible = Math.hypot(m.boundingSphere.center.x - x, m.boundingSphere.center.z - z) < reach + m.boundingSphere.radius;
  };
  const rocks = [[], []], ledges = [], shrubs = [], ferns = [], grass = [], trees = [];
  const roomy = (x, z) => [-1, 0, 1].every((dx) => [-1, 0, 1].every((dz) => [0, 4, 6].includes(map.tiles[z + dz]?.[x + dx])));
  for (let z = 0; z < map.h; z++) for (let x = 0; x < map.w; x++) {
    const t = map.tiles[z][x], r = (n) => hash(x, z, n), pick = (n) => rocks[r(n) < 0.5 ? 0 : 1];
    if (t === 5) { // a ledge: a rock filling the tile, its ends overlapping its neighbours' so the ledge is one unbroken wall
      // 1 to 1.3 m above the middle of the step (a little more seen from below), sunk 0.3 m so no rock seems to float
      const W = 1.35 + r(20) * 0.15, H = 1.3 + r(23) * 0.3, D = 1 + r(25) * 0.2;
      ledges.push({ x: x + 0.5, y: -0.3, z: z + 0.5 + (r(22) - 0.5) * 0.1, sx: W, sy: H / A.wall.h, sz: D / A.wall.d, ry: (r(24) - 0.5) * 0.25 + (r(26) < 0.5 ? 0 : Math.PI) });
      if (r(27) < 0.5) pick(32).push({ x: x + 0.2 + r(28) * 0.6, y: -0.05, z: z + 0.2 + r(29) * 0.6, s: 0.35 + r(30) * 0.2, ry: r(31) * 6 });
    } else if (t === 3) { // stepping stones, flat and wet
      for (let i = 0; i < 3; i++) pick(45 + i).push({ x: x + 0.2 + i * 0.3, y: -0.22, z: z + 0.3 + r(40 + i) * 0.4, sx: 0.36, sy: 0.3, sz: 0.3, ry: r(44 + i) * 6 });
    } else if (t === 4) { // a thicket
      shrubs.push({ x: x + 0.3 + r(54) * 0.4, y: -0.05, z: z + 0.3 + r(58) * 0.4, s: 1.1 + r(50) * 0.5, ry: r(62) * 6, color: c.setHSL(0.25, 0.2, 0.75 + r(66) * 0.25).getStyle() });

    } else if (t === 0) {
      const clumps = (rocky ? 0.6 : 3) * (LITE ? 0.4 : 1);
      for (let i = 0, k = 300; i < Math.floor(clumps + r(299)); i++, k += 5) {
        grass.push({ x: x + r(k), y: 0.08, z: z + r(k + 1), s: 0.8 + r(k + 2) * 0.7, ry: r(k + 3) * 6, color: c.setHSL(0.22 + r(k + 4) * 0.06, 0.25, 0.65 + r(k + 4) * 0.35).getStyle() });
      }
      if (map.canopy[z][x] && r(130) < 0.3) ferns.push({ x: x + r(131), y: 0.02, z: z + r(132), s: 0.45 + r(133) * 0.35, ry: r(134) * 6 });
    }
    // Trees stand on open ground only, off the trail and out of narrow places, so a trunk (which you cannot walk through) never shuts a way
    if (map.canopy[z][x] && (t === 0 || t === 4) && roomy(x, z) && r(100) < 0.5) {
      trees.push({ x: x + 0.2 + r(102) * 0.6, y: 0, z: z + 0.2 + r(103) * 0.6, s: 0.85 + r(104) * 0.35, ry: r(106) * 6, kind: Math.floor(r(105) * 3), shown: 1, color: c.setHSL(0.2 + r(107) * 0.06, 0.3, 0.7 + r(108) * 0.3).getStyle() });
    }
  }
  A.rocks.forEach((m, i) => scatter(m.geo, m.mat, rocks[i]));
  scatter(A.wall.geo, A.wall.mat, ledges);
  scatter(A.shrub.geo, A.shrub.mat, shrubs);
  scatter(A.fern.geo, A.fern.mat, ferns, false);
  scatter(grassClump(LITE ? 6 : 9), sway(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 }), 0.5), grass, false);

  // Trees: per shape, one mesh of trunks and one of leaves, so the leaves of each tree can be shrunk on their own
  const bark = new THREE.MeshStandardMaterial({ map: A.bark, normalMap: A.barkN, roughness: 0.95, color: '#c9c0b4' });
  const leaf = sway(new THREE.MeshStandardMaterial({ map: A.leaves, alphaTest: 0.45, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.75 }), 0.004);
  const shapes = treeShapes();
  shapes.forEach((shape, kind) => {
    const list = trees.filter((t) => t.kind === kind);
    scatter(shape.wood, bark, list);
    scatter(shape.leaves, leaf, list); // last, so each tree's mesh and index are those of its leaves
  });

  // Tree crowns shrink away near a point (the player), so the overhead camera can see under them
  const grow = new THREE.Matrix4(), lift = new THREE.Matrix4();
  const fade = (px, pz, dt) => {
    for (const t of trees) {
      const d = Math.hypot(t.x - px, t.z - pz - 2.5); // the camera looks from the south, so open up that side
      const want = Math.max(0.001, Math.min(1, (d - 4) / 2.5));
      if (Math.abs(want - t.shown) < 0.005) continue;
      t.shown += (want - t.shown) * Math.min(1, dt * 6);
      // Shrink about the middle of the crown, not the foot of the tree
      const y = shapes[t.kind].crownY;
      grow.makeTranslation(0, y, 0).multiply(lift.makeScale(t.shown, t.shown, t.shown)).multiply(lift.makeTranslation(0, -y, 0));
      t.mesh.setMatrixAt(t.index, place(t).multiply(grow));
      t.mesh.instanceMatrix.needsUpdate = true;
    }
  };
  // Trunks, for walking into: where each stands and how thick it is at the foot
  const trunks = trees.map((t) => ({ x: t.x, z: t.z, r: 0.2 * t.s }));
  return { group, fade, cull, water, height, trunks };
}
