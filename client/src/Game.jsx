import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { A, LITE } from './assets';
import { socket } from './socket';
import { sfx, startAmbient, toggleMute } from './sound';
import {
  hash, buildHill, makePerson, animatePerson, makeLamp, makeGate, makeShrine, glow, glowTex, mistTex, nameTag,
  companionLook, MY_LOOK, MATE_LOOK, WIND,
} from './models';
import End from './End';
import Help from './Help';
import { BLOCKED } from './route';
import Quiz from './Quiz';

// Tuning
const SPEED = 4; // tiles per second
const TURN = 2.4; // first-person turning, radians per second
const LIGHT = 4.4, LIGHT_PER_MATE = 0.9, LIGHT_PER_MIST = 0.6, LIGHT_MIN = 2.6; // lantern reach, tiles
const TOGETHER = 5; // a teammate this close makes both lanterns burn brighter
const HEARING = 11; // tiles within which a strayed companion's lantern shows through the dark
const ANSWER_MS = 5000; // after anyone calls out, every strayed companion shows on the map this long
const LAMP_LIGHTS = 6; // real lights shared among the nearest lamps
const HILLS = 7;
const MAP_R = 15; // round map: tiles from you to its rim
const MAP_COLORS = ['#1f3b27', '#8a7351', '#2c5c9c', '#a8d4ff', '#163020', '#55545c', '#4f6b78', '#55545c']; // by tile type; stepping stones stand out, a shut gate looks like the ledge
const THICKET = 4, SLICK = 6;
const BODY = 0.22; // your half-width: you stop with your shoulder at a rock face or a trunk, not your eyes
const NIGHT = new THREE.Color('#060a1a'), MIST = new THREE.Color('#1b2236'), DAWN = new THREE.Color('#e7a274');

// The camera's own look, applied to the lit scene before tone mapping: moonlit blue in the shadows and lamp gold in the
// light, colour held back a little like film, the corners darkened, and a fine moving grain
const FINISH = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      vec3 col = c.rgb * mix(vec3(0.9, 0.97, 1.14), vec3(1.08, 1.0, 0.88), smoothstep(0.02, 0.7, l));
      col = mix(vec3(l), col, 0.88);
      vec2 d = vUv - 0.5; col *= 1.0 - dot(d, d) * 0.95;
      float n = fract(sin(dot(vUv * 913.0 + fract(uTime) * 71.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      gl_FragColor = vec4(col * (1.0 + n * 0.07), c.a);
    }`,
};
const MIST_PATCHES = LITE ? 10 : 26, MIST_REACH = 18; // drifting banks of ground mist kept round you, and how far out

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const fmt = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
const walkable = (map, x, y) => {
  const tx = Math.floor(x), ty = Math.floor(y);
  return tx >= 0 && ty >= 0 && tx < map.w && ty < map.h && !BLOCKED.has(map.tiles[ty][tx]);
};
const turnTo = (obj, angle, k) => { // rotate the short way round
  const d = Math.atan2(Math.sin(angle - obj.rotation.y), Math.cos(angle - obj.rotation.y));
  obj.rotation.y += d * k;
};

export default function Game({ game, kul, isHost, result, board, onExit }) {
  const { map, total, hill } = game;
  const canvasRef = useRef(null);
  const mapRef = useRef(null);
  const resultRef = useRef(null);
  resultRef.current = result;
  const [hud, setHud] = useState({ found: 0, timeLeft: game.seconds, mist: 0 });
  const [toast, setToast] = useState(null);
  const [muted, setMuted] = useState(false);
  const [pov, setPov] = useState(true); // first person to begin with; V or the button switches to the view from above
  const povRef = useRef(false);
  povRef.current = pov;
  const [bigMap, setBigMap] = useState(false); // clicked open: the whole hill, large
  const bigMapRef = useRef(false);
  bigMapRef.current = bigMap;
  const [spotQ, setSpotQ] = useState(null); // the question stone you are standing at: { id, q, options }
  const spotsDone = useRef(new Set()); // question stones you have answered on this hill
  // Touch: a thumb stick, read by the game loop without re-rendering
  const stickRef = useRef({ x: 0, y: 0 });
  const knobRef = useRef(null);
  const onStick = (e) => {
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId);
    else if (e.type !== 'pointermove' || !e.currentTarget.hasPointerCapture(e.pointerId)) {
      if (e.type !== 'pointermove') { stickRef.current = { x: 0, y: 0 }; knobRef.current.style.transform = ''; }
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    let x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1;
    const len = Math.max(1, Math.hypot(x, y)); x /= len; y /= len;
    stickRef.current = { x, y };
    knobRef.current.style.transform = `translate(${x * 34}px, ${y * 34}px)`;
  };

  useEffect(() => {
    if (result) (result.arrived ? (result.last ? sfx.bell : sfx.home) : sfx.night)();
  }, [result]);

  useEffect(() => {
    spotsDone.current = new Set(); setSpotQ(null); // a new hill, new stones
    const canvas = canvasRef.current;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    const sharpest = Math.min(LITE ? 1.5 : 2, window.devicePixelRatio || 1);
    let sharpness = sharpest; // lowered when frames come too slowly (see loop)
    renderer.setPixelRatio(sharpness);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    const scene = new THREE.Scene();
    // The photographed night sky, which also lights the hill faintly (a cool sky glow from above)
    scene.background = A.sky; // already graded for night (see public/assets/README.md)
    scene.environment = A.env; scene.environmentIntensity = 0.18;
    scene.fog = new THREE.FogExp2(NIGHT.clone(), 0.05);
    const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 160);
    const sky = new THREE.HemisphereLight('#8ea2e6', '#16241a', 0.85); // moonlit night
    const moon = new THREE.DirectionalLight('#a9bcff', 0.55);
    moon.position.set(-0.5, 1, -0.3);
    scene.add(sky, moon, moon.target);
    // Moonlight casts shadows on laptops: trees and rocks over the ground round you, redrawn as you walk (and every other frame, for people)
    const moonDir = moon.position.clone().normalize(), moonAt = new THREE.Vector3(1e9, 0, 0);
    if (!LITE) {
      moon.castShadow = true; moon.shadow.mapSize.set(1024, 1024); moon.shadow.autoUpdate = false;
      Object.assign(moon.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 90 });
      moon.shadow.bias = -0.0006; moon.shadow.normalBias = 0.04;
    }
    // Flames and lanterns bleed light into the dark around them
    const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
    const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.8, 0.6, 2);
    composer.addPass(new RenderPass(scene, camera));
    // Soft shadow in every crevice and under every rock (laptops only: too slow for phones)
    const gtao = LITE ? null : new GTAOPass(scene, camera, 1, 1);
    if (gtao) { gtao.blendIntensity = 0.9; composer.addPass(gtao); }
    const finish = new ShaderPass(FINISH);
    composer.addPass(bloom); composer.addPass(finish); composer.addPass(new OutputPass());
    // The moon, in the sky where the moonlight comes from, carried along with the camera so it stays far away
    const heavens = new THREE.Group();
    const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(3.2, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff8e6').multiplyScalar(1.6), fog: false, transparent: true }));
    moonDisc.position.copy(moon.position).normalize().multiplyScalar(130); moonDisc.lookAt(0, 0, 0);
    const moonHalo = glow('#7d95e0', 40); moonHalo.material.fog = false; moonHalo.material.opacity = 0.35; moonHalo.position.copy(moonDisc.position);
    heavens.add(moonHalo, moonDisc); scene.add(heavens);

    const summit = hill === HILLS - 1;
    const world = buildHill(map, { rocky: summit }), H = world.height; // H(x, z): the ground's height there
    const trunksNear = new Map(); // tile → the solid things (trunks, marker stones) that reach into it or the tiles round it
    const solid = (x, z, r) => { for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const k = `${Math.floor(x) + dx},${Math.floor(z) + dz}`;
      if (!trunksNear.has(k)) trunksNear.set(k, []);
      trunksNear.get(k).push({ x, z, r });
    } };
    for (const t of world.trunks) solid(t.x, t.z, t.r);
    scene.add(world.group);
    const stopAmbient = startAmbient();

    // Lamps at the ways through the ledges, and at the top a tall lamp, or on the summit the shrine
    const lamps = map.lamps.map((l) => { const m = makeLamp(); m.position.set(l.x, H(l.x, l.y) + 0.1, l.y); scene.add(m); return m; });
    // On some hills the lamps are out and a gate shuts each way through, until a trekker lights the lamp (the server says when)
    const lit = map.lamps.map((l) => l.lit !== false);
    const gates = map.lamps.map((l, i) => { if (lit[i]) return null; const m = makeGate(); m.position.set(l.x, H(l.x, l.y - 0.4), l.y - 0.4); scene.add(m); return m; });
    const openGate = (i) => {
      lit[i] = true; scene.remove(gates[i]);
      const l = map.lamps[i], x = Math.floor(l.x), y = Math.floor(l.y);
      map.tiles[y][x - 1] = map.tiles[y][x] = 1; // trail
      tg.fillStyle = MAP_COLORS[1]; tg.fillRect(x - 1, y, 2, 1);
    };
    const top = summit ? makeShrine() : makeLamp(true);
    const topY = H(map.goal.x, map.goal.y);
    top.position.set(map.goal.x, topY + 0.1, map.goal.y - (summit ? 0.6 : 0)); scene.add(top);
    if (summit) for (let i = 0; i <= 4; i++) { // a half ring of small lamps on the path side of the shrine
      const m = makeLamp(); m.scale.setScalar(0.55);
      const x = map.goal.x + Math.cos(i * Math.PI / 4) * 2.6, z = map.goal.y + Math.sin(i * Math.PI / 4) * 2.6;
      m.position.set(x, H(x, z) + 0.1, z); scene.add(m);
    }
    // The sun, rising beyond the top of the hill when the group arrives
    const sun = glow('#ffd59a', 46); sun.position.set(map.goal.x, topY - 10, -60); scene.add(sun);
    // Gusts of wind, seen as streaks blowing down the trail
    const streaks = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(90 * 6), 3)),
      new THREE.LineBasicMaterial({ color: '#dbe6ff', transparent: true, opacity: 0, depthWrite: false }),
    );
    streaks.frustumCulled = false; scene.add(streaks);
    const topLight = new THREE.PointLight('#ffc98a', 60, 22, 1.6); topLight.position.set(map.goal.x, topY + 4.6, map.goal.y); scene.add(topLight);
    const lampLights = Array.from({ length: Math.min(LAMP_LIGHTS, lamps.length) }, () => {
      const l = new THREE.PointLight('#ffae5a', 22, 11, 1.7); scene.add(l); return l;
    });
    for (const m of map.markers) { // carved stones beside the stepping stones, solid like the trunks
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.7, 0.16), new THREE.MeshStandardMaterial({ color: '#6f6a62', roughness: 0.95 }));
      solid(m.x + 0.5, m.y + 0.5, 0.25);
      s.position.set(m.x + 0.5, H(m.x + 0.5, m.y + 0.5) + 0.4, m.y + 0.5); s.castShadow = true; scene.add(s);
    }

    // Question stones: a small rock with a blue light hovering over it, until you have answered its question
    const spots = map.quizSpots.map((q) => {
      const g = new THREE.Group(), orb = glow('#9fe8ff', 1.5);
      const stone = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 2), new THREE.MeshStandardMaterial({ color: '#7d86a8', roughness: 0.8 }));
      stone.position.y = 0.3; stone.castShadow = true; orb.position.y = 1.2;
      g.add(stone, orb); g.position.set(q.x, H(q.x, q.y), q.y); scene.add(g);
      return { g, orb };
    });
    // Banks of ground mist, kept within reach of you (see draw)
    const mist = Array.from({ length: MIST_PATCHES }, (_, i) => {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: mistTex, color: '#46557a', transparent: true, depthWrite: false, opacity: 0 }));
      m.userData = { x: 0, z: 0, size: 7 + hash(i, 1, 910) * 6 };
      m.scale.set(m.userData.size, m.userData.size * 0.4, 1);
      scene.add(m);
      return m;
    });
    const placeMist = (m, anywhere) => {
      const a = Math.random() * 6.28, d = MIST_REACH * (anywhere ? Math.sqrt(Math.random()) : 0.75 + Math.random() * 0.25);
      Object.assign(m.userData, { x: me.x + Math.cos(a) * d, z: me.y + Math.sin(a) * d });
    };
    let atSpot = -1; // the stone you are standing at, so its question opens once each time you walk up

    // Me, my lantern, and everyone else (created as the server first mentions them)
    const meModel = makePerson(MY_LOOK); scene.add(meModel);
    const lantern = new THREE.PointLight('#ffb46a', 30, 12, 1.2);
    lantern.castShadow = true; lantern.shadow.mapSize.set(512, 512); lantern.shadow.bias = -0.004; lantern.shadow.camera.near = 0.2;
    scene.add(lantern);
    const actors = {}; // key → { model, light?, beacon?, tag? }
    const actor = (key, make) => (actors[key] ??= make());
    const drop = (key) => { const a = actors[key]; if (!a) return; scene.remove(a.model, ...(a.extra || [])); delete actors[key]; };

    const fireflies = new THREE.Points(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(Math.round(map.w * map.h / 12) * 3), 3)),
      new THREE.PointsMaterial({ color: '#d2ff8c', size: 0.16, map: glowTex, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    scene.add(fireflies);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 64), new THREE.MeshBasicMaterial({
      color: '#ffe296', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide,
    }));
    ring.rotation.x = -Math.PI / 2; ring.visible = false; scene.add(ring);

    // Map overlay: the terrain is drawn once, one pixel a tile, then scaled up each frame under the markers
    const terrain = document.createElement('canvas'); terrain.width = map.w; terrain.height = map.h;
    const tg = terrain.getContext('2d');
    map.tiles.forEach((row, y) => row.forEach((t, x) => { tg.fillStyle = MAP_COLORS[t]; tg.fillRect(x, y, 1, 1); }));
    const mm = mapRef.current, mg = mm.getContext('2d'), C = 200, S = C / MAP_R, BIG = 800, SB = BIG / map.w; // C: centre and radius in canvas pixels; BIG: width of the whole-hill map
    let u = 2.6, mapBig = false; // u: marker size unit
    mm.width = mm.height = C * 2;
    mg.imageSmoothingEnabled = false;

    let state = { players: [], pilgrims: [], timeLeft: game.seconds, mist: 0 };
    const me = { ...(game.you ?? map.spawn) }; // back after a dropped connection: where you were
    mist.forEach((m) => placeMist(m, true));
    if (import.meta.env.DEV) window.me = me; // lets a dev-server test script move you, like window.socket
    const keys = {};
    const seen = {}; // last known state of each companion
    const moved = {}; // per character: when it last moved
    let cry = null, toastId = 0;
    let raf, last = performance.now(), lastSent = 0;
    let frames = 0, since = performance.now(), calm = 0;
    let vis = LIGHT, dawn = 0, yaw = 0, pitch = 0, facing = 0, meMovedAt = 0, dragId = null;
    let slide = { dx: 0, dy: 0 }; // the way you were going when you stepped on wet rock
    const camPos = new THREE.Vector3(me.x, H(me.x, me.y) + 6.6, me.y + 5.6), camLook = new THREE.Vector3(me.x, H(me.x, me.y) + 1, me.y);
    const say = (text) => setToast({ text, id: ++toastId });

    const onTick = (s) => {
      const now = performance.now();
      const found = s.pilgrims.filter((p) => p.state !== 'lost').length;
      for (const p of s.pilgrims) {
        if (seen[p.id] === 'lost' && p.state === 'following') {
          sfx.pickup();
          say(found === total ? 'The whole group is together. Climb!' : `${found} of ${total} companions found`);
        }
        seen[p.id] = p.state;
      }
      if (s.mist > state.mist) { sfx.mist(); say('The mist thickens. Stay close to each other.'); }
      s.lit?.forEach((on, i) => { if (on && !lit[i]) { openGate(i); sfx.pickup(); say('A lamp is lit, and its gate swings open.'); } });
      state = s;
      // Only re-render React when the HUD numbers actually change
      setHud((h) => (h.found === found && h.timeLeft === s.timeLeft && h.mist === s.mist
        ? h : { found, timeLeft: s.timeLeft, mist: s.mist }));
    };
    const onCry = (c) => { cry = { ...c, at: performance.now() }; sfx.cry(); };
    const onKeyDown = (e) => {
      if (resultRef.current) return; // round over: leave arrows and Space to scroll the end screen
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (k === 'm' && !e.repeat) setMuted(toggleMute());
      if (k === 'v' && !e.repeat) setPov((p) => !p);
      keys[k] = true;
      if (k === ' ' && !e.repeat) socket.emit('sky:cry'); // call out: shows the group where you are
    };
    const onKeyUp = (e) => { keys[e.key.toLowerCase()] = false; };
    // First person: click to capture the mouse and look around (Esc lets go); on touch, drag to look
    const mouseLook = () => document.pointerLockElement === canvas;
    const onPointerDown = (e) => {
      if (!povRef.current) return;
      dragId = e.pointerId; // dragging always works; capturing the mouse is a bonus some browsers refuse
      if (e.pointerType === 'mouse') Promise.resolve(canvas.requestPointerLock?.()).catch(() => {});
    };
    const onPointerMove = (e) => {
      if (!povRef.current || (!mouseLook() && e.pointerId !== dragId)) return;
      const k = mouseLook() ? 0.0025 : 0.006;
      yaw += e.movementX * k; pitch = clamp(pitch - e.movementY * k, -0.9, 0.9);
    };
    const onPointerUp = (e) => { if (e.pointerId === dragId) dragId = null; };
    const resize = () => {
      renderer.setSize(window.innerWidth, window.innerHeight, false);
      composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(window.innerWidth, window.innerHeight);
      gtao?.setSize(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio());
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
    };

    socket.on('game:tick', onTick);
    socket.on('sky:cry', onCry);
    const onBonus = ({ points }) => say(`Everyone got it right: +${points} group bonus`);
    socket.on('quiz:bonus', onBonus);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', resize);
    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    resize();

    const move = (dt, now) => {
      if (resultRef.current) return;
      const stick = stickRef.current, dead = (v) => (Math.abs(v) < 0.18 ? 0 : v);
      const right = clamp((keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0) + dead(stick.x), -1, 1);
      const back = clamp((keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0) + dead(stick.y), -1, 1);
      let dx, dy;
      if (povRef.current && mouseLook()) { // first person with the mouse: A and D step sideways
        dx = -Math.sin(yaw) * back + Math.cos(yaw) * right; dy = Math.cos(yaw) * back + Math.sin(yaw) * right;
      } else if (povRef.current) { // first person, keys only: turn with A and D, walk with W and S
        yaw += right * TURN * dt;
        dx = -Math.sin(yaw) * back; dy = Math.cos(yaw) * back;
      } else { dx = right; dy = back; }
      if (dx || dy) { const len = Math.hypot(dx, dy); dx /= len; dy /= len; }
      const tile = map.tiles[Math.floor(me.y)][Math.floor(me.x)];
      // Wet rock: you keep sliding the way you were going until you leave it or hit something
      if (tile === SLICK && (slide.dx || slide.dy)) { dx = slide.dx; dy = slide.dy; }
      // On the open hills the wind comes in gusts and pushes everyone back down the trail
      const push = -game.wind * 0.8 * Math.max(0, Math.sin(now / 1700));
      if (!dx && !dy && !push) { slide = { dx: 0, dy: 0 }; return; }
      if (dx || dy) { meMovedAt = now; facing = Math.atan2(dx, dy); if (!povRef.current) yaw = Math.atan2(dx, -dy); }
      // Every side of you must be on open ground, clear of every trunk (if a reload left you overlapping something, you may step out)
      const clear = (x, y) => [[-BODY, -BODY], [BODY, -BODY], [-BODY, BODY], [BODY, BODY]].every(([ox, oy]) => walkable(map, x + ox, y + oy))
        && !(trunksNear.get(`${Math.floor(x)},${Math.floor(y)}`) || []).some((t) => Math.hypot(t.x - x, t.z - y) < t.r + BODY);
      const free = clear(me.x, me.y) ? clear : (x, y) => walkable(map, x, y);
      const speed = SPEED * (tile === THICKET ? 0.5 : tile === SLICK ? 1.5 : 1);
      const ox = me.x, oy = me.y;
      const nx = me.x + (dx * speed + push) * dt, ny = me.y + dy * speed * dt;
      if (free(nx, me.y)) me.x = nx;
      if (free(me.x, ny)) me.y = ny;
      slide = me.x !== ox || me.y !== oy ? { dx, dy } : { dx: 0, dy: 0 };
      if (now - lastSent > 66) {
        socket.volatile.emit('player:move', { x: me.x, y: me.y });
        lastSent = now;
      }
    };

    // Move a model towards where the server says it is, turn it to face its way, and report if it is walking
    const follow = (key, a, e, dt, now) => {
      const p = a.model.position, dx = e.x - p.x, dz = e.y - p.z, d = Math.hypot(dx, dz);
      if (d > 4) p.set(e.x, 0, e.y);
      else { p.x += dx * Math.min(1, dt * 12); p.z += dz * Math.min(1, dt * 12); }
      p.y = H(p.x, p.z) + 0.1;
      if (d > 0.03) { moved[key] = now; turnTo(a.model, Math.atan2(dx, dz), Math.min(1, dt * 8)); }
      return now - (moved[key] || 0) < 250;
    };

    const draw = (now, dt) => {
      const s = state, t = now / 1000, over = resultRef.current, first = povRef.current;
      const ease = (rate) => Math.min(1, dt * rate);
      const mates = s.players.filter((p) => p.id !== socket.id);
      const near = mates.filter((p) => Math.hypot(p.x - me.x, p.y - me.y) < TOGETHER).length;
      dawn += ((over?.arrived ? 1 : 0) - dawn) * ease(0.5);
      vis += (Math.max(LIGHT_MIN, LIGHT + near * LIGHT_PER_MATE - s.mist * LIGHT_PER_MIST) - vis) * ease(2);
      const flicker = 1 + Math.sin(t * 9) * 0.04 + Math.sin(t * 23) * 0.03;

      // Sky, mist and first light
      scene.fog.color.copy(NIGHT).lerp(MIST, s.mist / 3).lerp(DAWN, dawn);
      // At first light the night photograph gives way to the dawn colour
      scene.background = dawn > 0.02 ? scene.fog.color : A.sky; scene.backgroundIntensity = 1 - s.mist * 0.2;
      scene.environmentIntensity = 0.18 + dawn * 0.9; WIND.value = t;
      scene.fog.density = (0.045 + s.mist * 0.03) * (1 - dawn * 0.75);
      sky.intensity = 0.85 + dawn * 2; moon.intensity = 0.55 + dawn * 1.2;
      moon.color.set('#a9bcff').lerp(DAWN, dawn);
      sun.visible = dawn > 0.01; sun.position.y = topY - 10 + dawn * 24;
      heavens.position.copy(camera.position); moonDisc.material.opacity = 1 - dawn; moonHalo.material.opacity = (1 - dawn) * 0.35;

      // Moonlight follows you, so its shadows are always round you
      if (!LITE) {
        if (Math.hypot(moonAt.x - me.x, moonAt.z - me.y) > 2) { moonAt.set(me.x, H(me.x, me.y), me.y); moon.target.position.copy(moonAt); moon.position.copy(moonAt).addScaledVector(moonDir, 45); }
        moon.shadow.needsUpdate = (frames & 1) === 0;
      }
      finish.uniforms.uTime.value = t;

      // Ground mist: soft banks drifting slowly across the hill, thicker as the mist rises, never right in your face
      for (const m of mist) {
        const u = m.userData;
        u.x += dt * 0.25;
        if (Math.hypot(u.x - me.x, u.z - me.y) > MIST_REACH) placeMist(m, false);
        const d = Math.hypot(u.x - camera.position.x, u.z - camera.position.z);
        m.position.set(u.x, H(u.x, u.z) + u.size * 0.16, u.z);
        m.material.opacity = (0.22 + s.mist * 0.14) * clamp((d - 2.5) / 4, 0, 1) * (1 - dawn);
      }

      // Me and my lantern
      const ground = H(me.x, me.y);
      meModel.position.set(me.x, ground + 0.1, me.y);
      turnTo(meModel, first ? Math.PI - yaw : facing, ease(12));
      meModel.visible = !first;
      animatePerson(meModel, t, now - meMovedAt < 120);
      lantern.position.set(me.x + Math.sin(meModel.rotation.y) * 0.5, ground + 1.9, me.y + Math.cos(meModel.rotation.y) * 0.5);
      lantern.distance = vis * 2.6; lantern.intensity = (9 + vis * 1.6) * flicker;

      // Teammates
      const live = new Set();
      for (const p of mates) {
        const key = 'p' + p.id; live.add(key);
        const a = actor(key, () => {
          const model = makePerson(MATE_LOOK, { seed: p.id.charCodeAt(0) }), light = new THREE.PointLight('#ffb46a', 18, 9, 1.6), tag = nameTag(p.name);
          model.position.set(p.x, H(p.x, p.y) + 0.1, p.y); scene.add(model, light, tag);
          return { model, light, tag, extra: [light, tag] };
        });
        animatePerson(a.model, t + 1, follow(key, a, p, dt, now));
        a.light.position.set(a.model.position.x, a.model.position.y + 1.1, a.model.position.z);
        a.tag.position.set(a.model.position.x, a.model.position.y + 2.05, a.model.position.z);
      }
      // Companions: the strayed stand looking about, their lantern showing faintly through the dark.
      // In the hidden hill's mist they only show for a moment after someone calls out.
      const heard = !!cry && now - cry.at < ANSWER_MS;
      for (const p of s.pilgrims) {
        const key = 'g' + p.id;
        if (p.state === 'home') { drop(key); continue; }
        live.add(key);
        const a = actor(key, () => {
          const model = makePerson(companionLook(p.look ?? p.id), { seed: p.id, woman: false }), beacon = glow('#ff8f3a', 2.4);
          model.position.set(p.x, H(p.x, p.y) + 0.1, p.y); scene.add(model, beacon);
          return { model, beacon, extra: [beacon] };
        });
        const lost = p.state === 'lost', walking = follow(key, a, p, dt, now);
        if (lost) a.model.rotation.y += Math.sin(t * 0.7 + p.id) * dt * 0.8;
        animatePerson(a.model, t + p.id, walking, !lost);
        a.beacon.position.set(a.model.position.x, a.model.position.y + 1.2, a.model.position.z);
        a.beacon.visible = lost && (game.hidden ? heard : Math.hypot(p.x - me.x, p.y - me.y) < HEARING);
        a.beacon.scale.setScalar(2.2 + Math.sin(t * 2.4 + p.id) * 0.7);
      }
      for (const key of Object.keys(actors)) if (!live.has(key)) drop(key);

      // Lamps: every flame flickers, and the nearest few cast real light
      lamps.forEach((m, i) => {
        m.userData.halo.visible = m.userData.flame.visible = m.userData.cone.visible = lit[i];
        m.userData.cone.material.opacity = (0.05 + s.mist * 0.035) * (1 - dawn);
        m.userData.halo.scale.setScalar(3.2 * (1 + Math.sin(t * 8 + i) * 0.06)); m.userData.flame.scale.y = 1 + Math.sin(t * 11 + i * 2) * 0.15;
      });
      top.userData.halo.scale.setScalar(4 * flicker); topLight.intensity = 60 * flicker;
      if (top.userData.beam) top.userData.beam.material.opacity = 0.2 * (1 - dawn); // gone by sunrise
      for (const l of lampLights) l.intensity = 0;
      map.lamps.filter((l, i) => lit[i]).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))
        .slice(0, lampLights.length).forEach((l, i) => { lampLights[i].position.set(l.x, H(l.x, l.y) + 2.2, l.y); lampLights[i].intensity = 22 * flicker; });

      // Fireflies drift about the hill
      const fp = fireflies.geometry.attributes.position;
      for (let i = 0; i < fp.count; i++) {
        const ph = hash(i, 3, 202) * 6.28;
        const fx = hash(i, 1, 200) * map.w + Math.sin(t * 0.5 + ph) * 0.6, fz = hash(i, 2, 201) * map.h + Math.cos(t * 0.4 + ph * 2) * 0.6;
        fp.setXYZ(i, fx, H(fx, fz) + 0.5 + hash(i, 4, 203) * 1.6 + Math.sin(t * 0.8 + ph) * 0.25, fz);
      }
      fp.needsUpdate = true;
      fireflies.material.opacity = 0.9 * (1 - dawn);

      const gust = game.wind ? Math.max(0, Math.sin(now / 1700)) : 0;
      streaks.visible = gust > 0.05;
      if (streaks.visible) {
        const sp = streaks.geometry.attributes.position, len = 0.5 + gust * 1.2;
        for (let i = 0; i < sp.count / 2; i++) {
          const x = me.x + 15 - ((t * (8 + hash(i, 1, 500) * 7) + hash(i, 2, 501) * 30) % 30);
          const y = ground + 0.3 + hash(i, 3, 502) * 3.2, z = me.y - 11 + hash(i, 4, 503) * 20;
          sp.setXYZ(i * 2, x, y, z); sp.setXYZ(i * 2 + 1, x + len, y + 0.03, z);
        }
        sp.needsUpdate = true;
        streaks.material.opacity = gust * 0.55;
      }

      // Question stones: bob the lights, hide the answered, and open a question when you walk up to one
      spots.forEach(({ g, orb }, i) => { g.visible = !spotsDone.current.has(i); orb.position.y = 1.2 + Math.sin(t * 2 + i) * 0.12; });
      const stoneNear = over ? -1 : map.quizSpots.findIndex((q, i) => !spotsDone.current.has(i) && Math.hypot(q.x - me.x, q.y - me.y) < 1.6);
      if (stoneNear !== atSpot) {
        atSpot = stoneNear;
        const id = stoneNear;
        if (id >= 0) { socket.emit('player:move', { x: me.x, y: me.y }); socket.emit('spot:open', id, (r) => r.ok && setSpotQ({ id, ...r })); }
      }

      // A call: a ring of light spreading from whoever called
      ring.visible = !!cry && now - cry.at < 2200;
      if (ring.visible) {
        const k = (now - cry.at) / 2200;
        ring.position.set(cry.x, H(cry.x, cry.y) + 0.5, cry.y); ring.scale.setScalar(1 + k * 16); ring.material.opacity = 1 - k;
      }

      // Round map, centred on you (and turning with you in first person). The top, and strayed companions
      // just heard answering a call, stay pinned to the rim when out of range, pointing the way to them.
      // Opened large, it shows the whole hill instead, north up
      const big = bigMapRef.current;
      if (big !== mapBig) {
        mapBig = big; u = big ? 1.6 : 2.6;
        mm.width = big ? BIG : C * 2; mm.height = big ? Math.round(BIG * map.h / map.w) : C * 2;
        mg.imageSmoothingEnabled = false; // resizing a canvas resets this
      }
      const rot = first && !big ? -yaw : 0, cos = Math.cos(rot), sin = Math.sin(rot), rim = C - 13 * u;
      const at = big ? (x, y) => ({ x: x * SB, y: y * SB, off: false }) : (x, y) => {
        const dx = (x - me.x) * S, dy = (y - me.y) * S, rx = dx * cos - dy * sin, ry = dx * sin + dy * cos, d = Math.hypot(rx, ry);
        return d > rim ? { x: C + rx * rim / d, y: C + ry * rim / d, off: true } : { x: C + rx, y: C + ry, off: false };
      };
      const dot = (p, r, color) => { mg.fillStyle = color; mg.beginPath(); mg.arc(p.x, p.y, r * u, 0, 7); mg.fill(); };
      const pulse = 0.5 + Math.sin(t * 4) * 0.5;
      mg.fillStyle = '#0c1810'; mg.fillRect(0, 0, mm.width, mm.height); // forest beyond the hill
      if (big) mg.drawImage(terrain, 0, 0, mm.width, mm.height);
      else {
        mg.save(); mg.translate(C, C); mg.rotate(rot); mg.translate(-me.x * S, -me.y * S);
        mg.drawImage(terrain, 0, 0, map.w * S, map.h * S);
        mg.restore();
      }
      // Lamps: the ways through the ledges
      map.lamps.forEach((l, i) => { const p = at(l.x, l.y); if (lit[i] && !p.off) { dot(p, 5, 'rgba(255, 174, 90, 0.3)'); dot(p, 2.6, '#ffae5a'); } });
      map.quizSpots.forEach((q, i) => { const p = at(q.x, q.y); if (!p.off && !spotsDone.current.has(i)) { dot(p, 5.5, 'rgba(159, 232, 255, 0.3)'); dot(p, 3, '#9fe8ff'); } });
      for (const m of mates) { const p = at(m.x, m.y); if (!p.off) { dot(p, 4, '#050814'); dot(p, 3, '#9fc3ff'); } }
      // Companions: those walking with the group, and the strayed, who are the task
      for (const pg of s.pilgrims) {
        if (pg.state === 'home') continue;
        const p = at(pg.x, pg.y);
        if (pg.state === 'following') { if (!p.off) dot(p, 2.4, '#ff8f3a'); continue; }
        if (!heard && (game.hidden || Math.hypot(pg.x - me.x, pg.y - me.y) > HEARING)) continue; // still to be found
        mg.strokeStyle = `rgba(255, 143, 58, ${0.9 - pulse * 0.6})`; mg.lineWidth = 2 * u;
        mg.beginPath(); mg.arc(p.x, p.y, (5 + pulse * 5) * u, 0, 7); mg.stroke();
        dot(p, 4.6, '#050814'); dot(p, 3.6, '#ff8f3a');
      }
      // The top of the hill: a gold star
      const g = at(map.goal.x, map.goal.y);
      dot(g, 9 + pulse * 3, 'rgba(255, 201, 138, 0.3)');
      mg.fillStyle = '#ffe7a0'; mg.strokeStyle = '#050814'; mg.lineWidth = u; mg.beginPath();
      for (let k = 0; k < 10; k++) { const r = (k % 2 ? 2.8 : 7) * u, a = k * Math.PI / 5; mg.lineTo(g.x + Math.sin(a) * r, g.y - Math.cos(a) * r); }
      mg.closePath(); mg.fill(); mg.stroke();
      // You, facing the way you are going (in the middle of the round map)
      const mp = big ? at(me.x, me.y) : { x: C, y: C };
      mg.save(); mg.translate(mp.x, mp.y); mg.rotate(yaw + rot); mg.fillStyle = '#fff'; mg.strokeStyle = '#050814'; mg.lineWidth = 1.5 * u;
      mg.beginPath(); mg.moveTo(0, -8 * u); mg.lineTo(5.5 * u, 6 * u); mg.lineTo(0, 3 * u); mg.lineTo(-5.5 * u, 6 * u); mg.closePath(); mg.fill(); mg.stroke(); mg.restore();
      // North marker on the rim, so a turning map still makes sense
      const n = at(me.x, me.y - 1e3);
      mg.fillStyle = '#c4d2ff'; mg.font = `600 ${11 * u}px Mukta, sans-serif`; mg.textAlign = 'center'; mg.textBaseline = 'middle';
      if (first && !big) mg.fillText('N', n.x, n.y);

      // Camera: over the shoulder of the group, or through your own eyes
      if (first) {
        camPos.set(me.x, ground + 1.62 + (now - meMovedAt < 120 ? Math.sin(t * 9) * 0.03 : 0), me.y);
        camLook.set(me.x + Math.sin(yaw) * Math.cos(pitch) * 5, camPos.y - 0.35 + Math.sin(pitch) * 5, me.y - Math.cos(yaw) * Math.cos(pitch) * 5);
        camera.position.copy(camPos); camera.lookAt(camLook);
        world.fade(1e6, 1e6, dt);
      } else {
        // On arrival the camera lifts and looks out over the hill towards the sunrise
        camPos.lerp(new THREE.Vector3(me.x, ground + 6.6 + dawn * 5, me.y + 5.6 + dawn * 7), ease(over?.arrived ? 0.8 : 6));
        camLook.lerp(new THREE.Vector3(me.x, ground + 0.9 + dawn * 6, me.y - 1.4 - dawn * 10), ease(over?.arrived ? 0.8 : 8));
        camera.position.copy(camPos); camera.lookAt(camLook);
        world.fade(me.x, me.y, dt);
        if (mouseLook()) document.exitPointerLock();
      }
      world.cull(camera.position.x, camera.position.z, Math.min(160, 2.6 / scene.fog.density)); // beyond this the fog hides everything
      composer.render();
    };

    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      move(dt, now);
      draw(now, dt);
      // Keep it smooth: each second, if frames came too slowly, first drop the ambient occlusion, then draw fewer
      // pixels and let the browser scale the picture up. Sharpness creeps back after a few calm seconds.
      frames++;
      if (now - since > 1000) {
        const fps = frames / ((now - since) / 1000);
        canvas.dataset.fps = fps.toFixed(0);
        const was = sharpness;
        if (now - since > 2000) {} // the tab was hidden or the page stalled: not a fair measure
        else if (fps < 50 && gtao?.enabled) gtao.enabled = false;
        else if (fps < 50) { sharpness = Math.max(0.5, sharpness * Math.max(0.7, fps / 58)); calm = 0; }
        else if (fps >= 57 && sharpness < sharpest && ++calm >= 5) { sharpness = Math.min(sharpest, sharpness * 1.1); calm = 0; }
        if (sharpness !== was) { renderer.setPixelRatio(sharpness); resize(); }
        frames = 0; since = now;
      }
      raf = requestAnimationFrame(loop);
    };
    renderer.compile(scene, camera); // build every shader now, not mid-walk the first time something comes into view
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      stopAmbient();
      socket.off('game:tick', onTick);
      socket.off('sky:cry', onCry);
      socket.off('quiz:bonus', onBonus);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      if (mouseLook()) document.exitPointerLock();
      scene.traverse((o) => { o.geometry?.dispose(); [o.material].flat().forEach((m) => m?.dispose()); });
      composer.dispose();
      renderer.dispose();
    };
  }, [game]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <canvas ref={canvasRef} className="game-canvas" />
      <div className="vignette" aria-hidden="true" />
      <div className={`minimap ${bigMap ? 'big' : ''}`}>
        <button type="button" className="map-btn" title={bigMap ? 'Click to close the map' : 'Click to see the whole hill'}
          onClick={(e) => { setBigMap(!bigMap); e.currentTarget.blur(); }}>
          <canvas ref={mapRef} role="img" aria-label={bigMap ? 'Map of the whole hill' : 'Map around you, with the direction of the top, lamps and strayed companions'} />
        </button>
        <ul className="map-key">
          <li><i className="k-top" />Top</li>
          <li><i className="k-lost" />Strayed</li>
          <li><i className="k-lamp" />Lamp</li>
          <li><i className="k-quiz" />Question</li>
        </ul>
      </div>
      <header className="hud">
        <div className="hud-side">
          <strong className="role-chip sky">Hill {hill + 1} of {HILLS}</strong>
          <span className="hud-chapter">{game.chapter}</span>
        </div>
        <div className="hud-feathers">{hud.found} of {total} companions found</div>
        <div className="hud-side hud-right">
          <span className="hud-mist" title={`Mist level ${hud.mist} of 3`}>
            Mist {[0, 1, 2].map((i) => <i key={i} className={i < hud.mist ? 'on' : ''} />)}
          </span>
          <span className={`hud-time ${hud.timeLeft <= 60 ? 'low' : ''}`}>{fmt(hud.timeLeft)}</span>
          <button className="hud-btn" onClick={(e) => { setPov(!pov); e.currentTarget.blur(); }}>
            {pov ? 'View from above' : 'First-person view'}
          </button>
          <Help className="hud-btn" hotkey />
          <button className="hud-btn" onClick={(e) => { setMuted(toggleMute()); e.currentTarget.blur(); }}>
            {muted ? 'Sound off' : 'Sound on'}
          </button>
        </div>
      </header>

      <div className="touch">
        <div className="stick" onPointerDown={onStick} onPointerMove={onStick} onPointerUp={onStick} onPointerCancel={onStick}>
          <i ref={knobRef} />
        </div>
        <button className="touch-call" onClick={() => socket.emit('sky:cry')}>Call out</button>
      </div>

      {toast && <div key={toast.id} className="toast" role="status">{toast.text}</div>}

      <div className="brief">
        <p className="brief-chapter">{game.chapter}</p>
        <p>{game.intro}</p>
      </div>
      <p className="keys">
        {pov ? <><kbd>W</kbd><kbd>S</kbd> walk <kbd>A</kbd><kbd>D</kbd> turn, or drag with the mouse to look</> : <><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk</>}
        <kbd>V</kbd> change view <kbd>Space</kbd> call out <kbd>H</kbd> help <kbd>M</kbd> sound
      </p>

      {spotQ && !result && (
        <Quiz key={spotQ.id} quiz={spotQ} className="spot-quiz" tag="A question stone, 50 points if you are right"
          onAnswer={(choice, done) => socket.emit('spot:answer', { id: spotQ.id, choice }, (r) => { spotsDone.current.add(spotQ.id); done(r); })}
          onClose={() => setSpotQ(null)} />
      )}
      {result?.last && result.arrived && (
        <div className="summit-moment" role="status">
          <h2>Thenkailayam</h2>
          <p>Your group stands at the summit as the sun comes up over the seven hills. Sit a while.</p>
        </div>
      )}
      {result && <End result={result} board={board} kul={kul} isHost={isHost} onExit={onExit} />}
    </>
  );
}
