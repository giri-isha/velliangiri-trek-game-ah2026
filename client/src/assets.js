// Photo-scanned textures, models and the night sky, all CC0 from Poly Haven (polyhaven.com), loaded once at start.
// Files are in public/assets, already shrunk for the web (see the README there).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

// Phones get the light version: smaller ground textures, fewer grass clumps, no ambient occlusion
export const LITE = matchMedia('(pointer: coarse)').matches;
export const GROUND = ['grass', 'trail', 'streambed', 'litter', 'wetrock', 'summit']; // layers of the ground texture

export const A = {}; // filled in when ready
const url = (f) => `${import.meta.env.BASE_URL}assets/${f}`;
const img = (f) => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = url(f); });
const tex = (f, srgb) => new THREE.TextureLoader().loadAsync(url(f)).then((t) => {
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
});

// Several same-sized images stacked into one texture array, so the ground shader can blend them with one sampler
function stack(images, srgb) {
  const N = LITE ? 512 : 1024, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d', { willReadFrequently: true }), data = new Uint8Array(N * N * 4 * images.length);
  images.forEach((im, i) => { g.clearRect(0, 0, N, N); g.drawImage(im, 0, 0, N, N); data.set(g.getImageData(0, 0, N, N).data, i * N * N * 4); });
  const t = new THREE.DataArrayTexture(data, N, N, images.length);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// A model's meshes, moved together so the model stands on the ground at its centre, scaled to size tall (or wide when wide is set)
function meshes(gltf, size, wide = false) {
  const list = [], box = new THREE.Box3();
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => { if (o.isMesh) list.push({ geo: o.geometry.clone().applyMatrix4(o.matrixWorld), mat: o.material }); });
  for (const m of list) { m.geo.computeBoundingBox(); box.union(m.geo.boundingBox); }
  const s = size / (wide ? Math.max(box.max.x - box.min.x, box.max.z - box.min.z) : box.max.y - box.min.y);
  for (const m of list) m.geo.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2).scale(s, s, s);
  list.h = (box.max.y - box.min.y) * s; // height, for models sized by width
  return list;
}

// A boulder for walling (already turned with its long, flat face along x): 1 wide, base at 0; h and d its height and depth
function walling(gltf) {
  const [m] = meshes(gltf, 1, true), s = new THREE.Vector3();
  m.geo.computeBoundingBox(); m.geo.boundingBox.getSize(s);
  return { ...m, h: s.y, d: s.z };
}

// A photo-scanned tree as it comes (its origin at the foot of the trunk), scaled to 1 tall.
// Its parts in drawing order: trunk, then branches, then leaves (which sway, and blend their cut-out edges smoothly)
function treeModel(gltf) {
  const parts = [], box = new THREE.Box3(), rank = (p) => (/leaves/.test(p.mat.name) ? 2 : /branch/.test(p.mat.name) ? 1 : 0);
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => { if (o.isMesh) parts.push({ geo: o.geometry.clone().applyMatrix4(o.matrixWorld), mat: o.material }); });
  for (const p of parts) { p.geo.computeBoundingBox(); box.union(p.geo.boundingBox); }
  for (const p of parts) { p.geo.scale(1 / box.max.y, 1 / box.max.y, 1 / box.max.y); p.crown = rank(p) > 0; }
  for (const p of parts) if (rank(p) === 2) p.mat.alphaToCoverage = true;
  return parts.sort((a, b) => rank(a) - rank(b));
}

export const assetsReady = (async () => {
  const gltf = new GLTFLoader(), glb = (f) => gltf.loadAsync(url(f));
  const [colors, normals, bark, barkN, sky, env, rock7, rock9, boulderA, boulderB, treeA, treeB, treeC, shrub, fern, diya, man, woman] = await Promise.all([
    Promise.all(GROUND.map((n) => img(`${n}.webp`))), Promise.all(GROUND.map((n) => img(`${n}_n.webp`))),
    tex('bark.webp', true), tex('bark_n.webp'), tex('sky.webp', true),
    new HDRLoader().loadAsync(url('sky.hdr')),
    glb('rock_07.glb'), glb('rock_09.glb'), glb('boulder_a.glb'), glb('boulder_b.glb'),
    glb('tree_a.glb'), glb('tree_b.glb'), glb('tree_c.glb'), glb('shrub_03.glb'), glb('fern_02.glb'), glb('brass_diya_lantern.glb'),
    glb('people/man.glb'), glb('people/woman.glb'),
  ]);
  sky.mapping = THREE.EquirectangularReflectionMapping;
  env.mapping = THREE.EquirectangularReflectionMapping;
  Object.assign(A, {
    groundColor: stack(colors, true), groundNormal: stack(normals, false), bark, barkN, sky, env,
    rocks: [rock7, rock9].map((r) => { const l = meshes(r, 1, true); return { ...l[0], h: l.h }; }),
    walls: [boulderA, boulderB].map(walling),
    trees: [treeA, treeB, treeC].map(treeModel),
    shrub: meshes(shrub, 1)[0], fern: meshes(fern, 1)[0], diya: meshes(diya, 1),
    // People: a scene to clone per person, its walk and idle, and how fast the walk goes (metres a second)
    people: Object.fromEntries([['man', man], ['woman', woman]].map(([k, g]) => [k, { scene: g.scene, animations: g.animations, walkSpeed: g.scene.userData.walkSpeed || 2.5 }])),
  });
})();
