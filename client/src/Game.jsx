import { useEffect, useRef, useState } from 'react';
import { socket } from './socket';
import { sfx, startAmbient, toggleMute } from './sound';
import {
  hash, renderTerrain, renderCanopySky, renderCanopyGround, drawPerson, drawElephant, drawLamp,
  drawMarker, drawBird, drawFeather, pilgrimLook, SEEKER_LOOK, MATE_LOOK,
} from './sprites';
import { Feather } from './Scene';
import End from './End';

// Tuning
const GROUND_PX = 48; // Seekers' zoom, pixels per tile
const BLOCKED = new Set([2, 5]); // water, rock
const THICKET = 4;
const GROUND_SPEED = 4;
const SKY_SPEED = 6, SKY_SPEED_PER_FEATHER = 0.7;
const SKY_VISION = 7, SKY_VISION_PER_FEATHER = 2.5;
const LIGHT = 4.6, LIGHT_PER_MIST = 0.65, LIGHT_MIN = 2.6;
const HERD_RADIUS = 1.3; // how close a Seeker can get to an elephant
const FEATHER_MS = 1600; // flight time of a feather from the lamp to Sampati
const HEARING = 9; // tiles within which a Seeker hears a lost pilgrim calling
const THANKS = ['Thank you!', 'Namaskaram!', 'At last, a light!', 'Bless you!'];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const walkable = (map, x, y) => {
  const tx = Math.floor(x), ty = Math.floor(y);
  if (tx < 0 || ty < 0 || tx >= map.w || ty >= map.h) return false;
  return !BLOCKED.has(map.tiles[ty][tx]);
};
const fmt = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;

export default function Game({ game, role, kul, result, board, onExit }) {
  const { map, total } = game;
  const sky = role === 'sky';
  const canvasRef = useRef(null);
  const resultRef = useRef(null);
  resultRef.current = result;
  const [hud, setHud] = useState({ feathers: 0, timeLeft: game.seconds, mist: 0 });
  const [toast, setToast] = useState(null);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    if (result) (result.allHome ? sfx.home : sfx.night)();
  }, [result]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const terrain = renderTerrain(map);
    const canopy = sky ? renderCanopySky(map) : renderCanopyGround(map);
    const light = document.createElement('canvas'); // darkness with holes cut by every light
    const lg = light.getContext('2d');
    const stopAmbient = startAmbient();

    let state = { players: [], pilgrims: [], elephants: [], feathers: 0, timeLeft: game.seconds, mist: 0 };
    const me = { ...map.spawn };
    const cam = { ...map.spawn };
    const keys = {};
    const seen = {}; // last known state of each pilgrim
    const walk = {}; // per character: facing and when it last moved
    const shown = {}; // smoothed positions (the server only speaks 15 times a second)
    const fx = []; // feathers in flight
    const floaters = []; // short texts that rise and fade
    let cry = null, toastId = 0;
    let W = 0, H = 0, raf, last = performance.now(), lastSent = 0;
    let vis = sky ? SKY_VISION : LIGHT, alt = 0, dawn = 0, meDir = 1, meMovedAt = 0;

    const fireflies = Array.from({ length: Math.round((map.w * map.h) / 40) }, (_, i) => ({
      x: hash(i, 1, 200) * map.w, y: hash(i, 2, 201) * map.h, p: hash(i, 3, 202) * 6.28,
    }));
    const clouds = Array.from({ length: 8 }, (_, i) => ({
      x: hash(i, 5, 210) * map.w, y: hash(i, 6, 211) * map.h, r: 5 + hash(i, 7, 212) * 6, v: 0.2 + hash(i, 8, 213) * 0.4,
    }));
    const say = (text) => setToast({ text, id: ++toastId });

    const onTick = (s) => {
      const now = performance.now();
      for (const p of s.pilgrims) {
        const was = seen[p.id];
        if (was && was !== p.state) {
          if (p.state === 'home') {
            fx.push({ x: p.x, y: p.y, at: now });
            sfx.feather();
            say(s.feathers === total ? 'Every pilgrim is home!' : `${s.feathers} of ${total} pilgrims are home`);
          } else if (p.state === 'following') {
            floaters.push({ x: p.x, y: p.y, text: THANKS[p.id % THANKS.length], at: now });
            if (p.followId === socket.id) sfx.pickup();
          }
        }
        seen[p.id] = p.state;
      }
      for (const e of [...s.players, ...s.pilgrims]) {
        const w = (walk[(e.role ? 'p' : 'g') + e.id] ??= { x: e.x, y: e.y, dir: 1, at: 0 });
        if (Math.hypot(e.x - w.x, e.y - w.y) > 0.01) {
          w.at = now;
          if (Math.abs(e.x - w.x) > 0.01) w.dir = e.x > w.x ? 1 : -1;
        }
        w.x = e.x; w.y = e.y;
      }
      if (s.mist > state.mist) { sfx.mist(); say('The mist thickens. Stay close to the light.'); }
      if (s.elephants.length && !state.elephants.length) {
        sfx.herd(); say('Elephants are crossing the path. Wait for them to pass.');
      }
      state = s;
      // Only re-render React when the HUD numbers actually change
      setHud((h) => (h.feathers === s.feathers && h.timeLeft === s.timeLeft && h.mist === s.mist
        ? h : { feathers: s.feathers, timeLeft: s.timeLeft, mist: s.mist }));
    };
    const onCry = (c) => { cry = { ...c, at: performance.now() }; sfx.cry(); };
    const onKeyDown = (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (k === 'm' && !e.repeat) setMuted(toggleMute());
      keys[k] = true;
      if (k === ' ' && sky && !e.repeat) socket.emit('sky:cry');
    };
    const onKeyUp = (e) => { keys[e.key.toLowerCase()] = false; };
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = window.innerWidth; H = window.innerHeight;
      canvas.width = W * dpr; canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      light.width = W; light.height = H;
    };

    socket.on('game:tick', onTick);
    socket.on('sky:cry', onCry);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', resize);
    resize();

    const move = (dt, now) => {
      if (resultRef.current) return;
      let dx = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
      let dy = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0);
      if (!dx && !dy) return;
      const len = Math.hypot(dx, dy); dx /= len; dy /= len;
      if (dx) meDir = dx > 0 ? 1 : -1;
      meMovedAt = now;
      if (sky) {
        const speed = SKY_SPEED + state.feathers * SKY_SPEED_PER_FEATHER; // wings regrow → faster
        me.x = clamp(me.x + dx * speed * dt, 0, map.w);
        me.y = clamp(me.y + dy * speed * dt, 0, map.h);
      } else {
        // Elephants block the way, but you can always back off if one walks up to you
        const free = (x, y) => walkable(map, x, y) && !state.elephants.some((e) => {
          const d = Math.hypot(e.x - x, e.y - y);
          return d < HERD_RADIUS && d < Math.hypot(e.x - me.x, e.y - me.y);
        });
        const onThicket = map.tiles[Math.floor(me.y)][Math.floor(me.x)] === THICKET;
        const speed = GROUND_SPEED * (onThicket ? 0.5 : 1);
        const nx = me.x + dx * speed * dt, ny = me.y + dy * speed * dt;
        if (free(nx, me.y)) me.x = nx;
        if (free(me.x, ny)) me.y = ny;
      }
      if (now - lastSent > 66) {
        socket.volatile.emit('player:move', { x: me.x, y: me.y });
        lastSent = now;
      }
    };

    const draw = (now, dt) => {
      const s = state, t = now / 1000, over = resultRef.current;
      const ease = (rate) => Math.min(1, dt * rate);

      // Sampati flies higher with every feather: the camera pulls back until the whole map fits
      alt += ((over?.allHome ? 1 : s.feathers / total) - alt) * ease(1.2);
      dawn += ((over?.allHome ? 1 : 0) - dawn) * ease(0.5);
      const fit = Math.min(W / map.w, H / map.h);
      const scale = sky ? fit * (2 - alt) : GROUND_PX;
      const target = sky ? SKY_VISION + s.feathers * SKY_VISION_PER_FEATHER
        : Math.max(LIGHT_MIN, LIGHT - s.mist * LIGHT_PER_MIST);
      vis += (target - vis) * ease(2);

      cam.x += (me.x - cam.x) * ease(8); cam.y += (me.y - cam.y) * ease(8);
      const halfW = W / 2 / scale, halfH = H / 2 / scale;
      const camX = map.w <= halfW * 2 ? map.w / 2 : clamp(cam.x, halfW, map.w - halfW);
      const camY = map.h <= halfH * 2 ? map.h / 2 : clamp(cam.y, halfH, map.h - halfH);
      const sx = (x) => (x - camX) * scale + W / 2;
      const sy = (y) => (y - camY) * scale + H / 2;
      const x0 = Math.max(0, Math.floor(camX - halfW)), x1 = Math.min(map.w, Math.ceil(camX + halfW));
      const y0 = Math.max(0, Math.floor(camY - halfH)), y1 = Math.min(map.h, Math.ceil(camY + halfH));
      const blit = (img) => ctx.drawImage(img, sx(0), sy(0), map.w * scale, map.h * scale);
      const smooth = (key, e) => {
        const p = (shown[key] ??= { x: e.x, y: e.y });
        if (Math.hypot(e.x - p.x, e.y - p.y) > 4) { p.x = e.x; p.y = e.y; }
        p.x += (e.x - p.x) * ease(14); p.y += (e.y - p.y) * ease(14);
        return p;
      };
      const glow = (x, y, r, color) => { // additive light
        const g = ctx.createRadialGradient(sx(x), sy(y), 0, sx(x), sy(y), r);
        g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.fillRect(sx(x) - r, sy(y) - r, r * 2, r * 2);
      };
      const hole = (x, y, r, strength = 1, inner = 0.45) => { // cut the darkness
        const g = lg.createRadialGradient(sx(x), sy(y), r * inner, sx(x), sy(y), r);
        g.addColorStop(0, `rgba(0,0,0,${strength})`); g.addColorStop(1, 'rgba(0,0,0,0)');
        lg.fillStyle = g; lg.fillRect(sx(x) - r, sy(y) - r, r * 2, r * 2);
      };
      const label = (text, x, y, color = '#eef2ff') => {
        ctx.font = '600 13px Mukta, sans-serif'; ctx.textAlign = 'center';
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(5,8,20,0.8)'; ctx.strokeText(text, x, y);
        ctx.fillStyle = color; ctx.fillText(text, x, y);
      };

      const active = s.pilgrims.filter((p) => p.state !== 'home');
      const mates = s.players.filter((p) => p.role === 'ground' && p.id !== socket.id);
      const skyPlayer = s.players.find((p) => p.role === 'sky');
      const bird = sky ? me : skyPlayer && smooth('sky', skyPlayer);
      const herd = () => s.elephants.forEach((e, i) => {
        const p = smooth('e' + i, e);
        // Elephants fade as they walk off into the forest
        drawElephant(ctx, sx(p.x), sy(p.y), scale, { alpha: clamp((e.y - (map.h - 13)) / 2, 0, 1), phase: t + i, calf: e.calf });
      });

      ctx.fillStyle = '#050814'; ctx.fillRect(0, 0, W, H);
      blit(terrain);

      // Moonlight glinting on the stream
      ctx.lineWidth = Math.max(1, scale * 0.045); ctx.lineCap = 'round'; ctx.strokeStyle = '#cfe2ff';
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        if (map.tiles[y][x] !== 2 && map.tiles[y][x] !== 3) continue;
        const ph = (t * 0.35 + hash(x, y, 300)) % 1;
        ctx.globalAlpha = Math.sin(ph * Math.PI) * 0.4;
        ctx.beginPath();
        ctx.arc(sx(x + 0.25 + hash(x, y, 301) * 0.5), sy(y + 0.2 + ph * 0.6), scale * 0.14, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      lg.globalCompositeOperation = 'source-over';
      lg.clearRect(0, 0, W, H);

      if (sky) {
        herd(); // below the canopy, so a herd in the trees is hidden from above
        blit(canopy);
        ctx.fillStyle = `rgba(16,28,70,${0.4 * (1 - dawn)})`; ctx.fillRect(0, 0, W, H); // moonlight

        // What burnt wings can still see: a circle that widens with every feather
        lg.fillStyle = `rgba(3,6,20,${0.74 * (1 - dawn)})`; lg.fillRect(0, 0, W, H);
        lg.globalCompositeOperation = 'destination-out';
        hole(me.x, me.y, vis * scale, 1, 0.6);
        map.lamps.forEach((l) => hole(l.x, l.y, scale * 2.4, 0.6, 0.1));
        ctx.drawImage(light, 0, 0, W, H);

        // Lanterns show through the leaves and the dark
        ctx.globalCompositeOperation = 'lighter';
        map.lamps.forEach((l) => glow(l.x, l.y, scale * 2.2, 'rgba(255,190,90,0.55)'));
        active.forEach((p) => {
          const q = smooth('g' + p.id, p), lost = p.state === 'lost';
          const pulse = lost ? 0.75 + Math.sin(t * 2.4 + p.id) * 0.25 : 1;
          glow(q.x, q.y, scale * 1.9 * pulse, lost ? 'rgba(255,140,40,0.9)' : 'rgba(255,215,130,0.9)');
        });
        mates.forEach((p) => { const q = smooth('p' + p.id, p); glow(q.x, q.y, scale * 1.5, 'rgba(170,200,255,0.8)'); });
        ctx.globalCompositeOperation = 'source-over';
        active.forEach((p) => { const q = shown['g' + p.id]; ctx.fillStyle = '#fff3d0'; ctx.beginPath(); ctx.arc(sx(q.x), sy(q.y), Math.max(2, scale * 0.14), 0, 7); ctx.fill(); });
        mates.forEach((p) => {
          const q = shown['p' + p.id];
          ctx.fillStyle = '#eef3ff'; ctx.beginPath(); ctx.arc(sx(q.x), sy(q.y), Math.max(2.5, scale * 0.18), 0, 7); ctx.fill();
          label(p.name, sx(q.x), sy(q.y) - scale * 0.5 - 6, '#cfdcff');
        });

        // Night clouds drifting below
        clouds.forEach((c) => {
          const cx = ((c.x + t * c.v) % (map.w + 30)) - 15;
          for (let i = 0; i < 3; i++) {
            const r = c.r * scale * (0.7 + i * 0.2);
            const X = sx(cx + i * c.r * 0.5), Y = sy(c.y + Math.sin(i * 2) * c.r * 0.2);
            const g = ctx.createRadialGradient(X, Y, 0, X, Y, r);
            g.addColorStop(0, 'rgba(200,215,255,0.09)'); g.addColorStop(1, 'rgba(200,215,255,0)');
            ctx.fillStyle = g; ctx.fillRect(X - r, Y - r, r * 2, r * 2);
          }
        });
      } else {
        // The forest floor, as only Seekers see it. Drawn back to front.
        map.markers.forEach((m) => drawMarker(ctx, sx(m.x + 0.5), sy(m.y + 0.5), scale));
        const cs = scale * 1.25; // characters read better a little larger than a tile
        const things = [
          ...map.lamps.map((l) => ({ y: l.y, draw: () => drawLamp(ctx, sx(l.x), sy(l.y), scale * 1.2, t) })),
          ...active.map((p) => {
            const q = smooth('g' + p.id, p), w = walk['g' + p.id];
            const lost = p.state === 'lost';
            return { y: q.y, draw: () => drawPerson(ctx, sx(q.x), sy(q.y), cs, pilgrimLook(p.look ?? p.id), {
              phase: t + p.id, moving: now - (w?.at || 0) < 250, lit: !lost, staff: p.id % 2 === 0,
              dir: lost ? (Math.sin(t * 0.7 + p.id) > 0 ? 1 : -1) : w?.dir || 1, // the lost look about them
            }) };
          }),
          ...mates.map((p) => {
            const q = smooth('p' + p.id, p), w = walk['p' + p.id];
            return { y: q.y, draw: () => drawPerson(ctx, sx(q.x), sy(q.y), cs, MATE_LOOK,
              { phase: t, moving: now - (w?.at || 0) < 250, dir: w?.dir || 1 }) };
          }),
          { y: me.y, draw: () => drawPerson(ctx, sx(me.x), sy(me.y), cs, SEEKER_LOOK,
            { phase: t, moving: now - meMovedAt < 120, dir: meDir }) },
        ].sort((a, b) => a.y - b.y);
        herd();
        things.forEach((d) => d.draw());
        ctx.globalAlpha = 0.5; blit(canopy); ctx.globalAlpha = 1; // shade under the trees

        // Night, cut open by every light
        const flicker = 1 + Math.sin(t * 9) * 0.012 + Math.sin(t * 23) * 0.008;
        lg.fillStyle = `rgba(3,5,18,${0.975 * (1 - dawn * 0.9)})`; lg.fillRect(0, 0, W, H);
        lg.globalCompositeOperation = 'destination-out';
        hole(me.x, me.y, vis * scale * flicker);
        map.lamps.forEach((l) => hole(l.x, l.y - 0.4, scale * 3.2 * flicker, 1, 0.2));
        mates.forEach((p) => { const q = shown['p' + p.id]; hole(q.x, q.y, scale * 2.6, 0.9, 0.3); });
        active.forEach((p) => { if (p.state === 'following') { const q = shown['g' + p.id]; hole(q.x, q.y, scale * 1.5, 0.7, 0.2); } });
        // Where Sampati hovers, moonlight falls through: follow the shadow
        if (bird) hole(bird.x, bird.y, scale * (2.6 + s.feathers * 0.3), 0.5, 0.2);
        ctx.drawImage(light, 0, 0, W, H);

        ctx.globalCompositeOperation = 'lighter';
        glow(me.x, me.y, vis * scale, 'rgba(255,150,60,0.13)');
        map.lamps.forEach((l) => glow(l.x, l.y - 0.4, scale * 3, 'rgba(255,165,70,0.2)'));
        if (bird) glow(bird.x, bird.y, scale * 2.8, 'rgba(120,150,255,0.14)');
        // Fireflies
        for (const f of fireflies) {
          const a = Math.sin(t * 1.3 + f.p);
          if (a <= 0) continue;
          const X = sx(f.x + Math.sin(t * 0.5 + f.p) * 0.6), Y = sy(f.y + Math.cos(t * 0.4 + f.p * 2) * 0.6);
          if (X < -10 || Y < -10 || X > W + 10 || Y > H + 10) continue;
          ctx.fillStyle = `rgba(210,255,140,${a * 0.75})`;
          ctx.beginPath(); ctx.arc(X, Y, 1.6, 0, 7); ctx.fill();
        }
        ctx.globalCompositeOperation = 'source-over';

        // Mist rolling through the light
        for (let i = 0; i < s.mist * 3; i++) {
          const X = sx(me.x) + Math.sin(t * 0.13 + i * 2.1) * vis * scale * 1.1;
          const Y = sy(me.y) + Math.cos(t * 0.11 + i * 1.3) * vis * scale * 0.7;
          const r = scale * 3.2;
          const g = ctx.createRadialGradient(X, Y, 0, X, Y, r);
          g.addColorStop(0, 'rgba(200,210,235,0.11)'); g.addColorStop(1, 'rgba(200,210,235,0)');
          ctx.fillStyle = g; ctx.fillRect(X - r, Y - r, r * 2, r * 2);
        }

        // A lost pilgrim calling from the dark: a faint ripple at the edge of your light
        for (const p of active) {
          if (p.state !== 'lost') continue;
          const d = Math.hypot(p.x - me.x, p.y - me.y), ph = (t * 0.25 + p.id * 0.37) % 1;
          if (d < vis || d > HEARING || ph > 0.3) continue;
          const a = Math.atan2(p.y - me.y, p.x - me.x);
          ctx.strokeStyle = `rgba(255,190,110,${(1 - ph / 0.3) * 0.75})`; ctx.lineWidth = 2.5;
          for (let i = 0; i < 3; i++) {
            ctx.beginPath(); ctx.arc(sx(me.x), sy(me.y), vis * scale * 0.86 + i * 9 + ph * 30, a - 0.16, a + 0.16); ctx.stroke();
          }
        }
        mates.forEach((p) => { const q = shown['p' + p.id]; label(p.name, sx(q.x), sy(q.y) - cs * 0.55); });
        if (bird) drawBird(ctx, sx(bird.x), sy(bird.y), scale * 1.5,
          { feathers: s.feathers, slots: total, t, mono: 'rgba(196,212,255,0.32)' });
      }

      // Words that rise and fade
      for (let i = floaters.length - 1; i >= 0; i--) {
        const f = floaters[i], k = (now - f.at) / 1800;
        if (k >= 1) { floaters.splice(i, 1); continue; }
        ctx.globalAlpha = 1 - k * k;
        label(f.text, sx(f.x), sy(f.y) - scale * 0.9 - k * 26, '#ffe2a8');
        ctx.globalAlpha = 1;
      }

      // Each pilgrim brought home sends a feather flying back to Sampati
      for (let i = fx.length - 1; i >= 0; i--) {
        const f = fx[i], k = (now - f.at) / FEATHER_MS;
        if (k >= 1 || !bird) { fx.splice(i, 1); continue; }
        const e = k * k * (3 - 2 * k);
        const x = f.x + (bird.x - f.x) * e, y = f.y + (bird.y - f.y) * e - Math.sin(k * Math.PI) * 2.5;
        ctx.globalCompositeOperation = 'lighter';
        glow(x, y, Math.max(26, scale * 1.6), 'rgba(255,215,130,0.6)');
        ctx.globalCompositeOperation = 'source-over';
        drawFeather(ctx, sx(x), sy(y), Math.max(11, scale * 0.5), k * 7);
      }

      if (sky) {
        const size = Math.max(36, scale * 2);
        drawBird(ctx, sx(me.x) + size * 0.5, sy(me.y) + size * 0.7, size, { slots: total, feathers: s.feathers, t, mono: 'rgba(0,0,10,0.3)' });
        drawBird(ctx, sx(me.x), sy(me.y), size, { feathers: s.feathers, slots: total, t });
      }

      // Kite cry: rings from Sampati; pinned to the screen edge when he is out of sight
      if (cry && now - cry.at < 2200) {
        const k = (now - cry.at) / 2200;
        const X = clamp(sx(cry.x), 30, W - 30), Y = clamp(sy(cry.y), 30, H - 30);
        ctx.lineWidth = 3;
        for (let i = 0; i < 3; i++) {
          const kk = k - i * 0.14;
          if (kk <= 0) continue;
          ctx.strokeStyle = `rgba(255,226,150,${(1 - kk) * 0.9})`;
          ctx.beginPath(); ctx.arc(X, Y, 8 + kk * 110, 0, Math.PI * 2); ctx.stroke();
        }
      }

      // Sunrise, when everyone is home
      if (dawn > 0.01) {
        const g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, `rgba(255,140,110,${0.12 * dawn})`); g.addColorStop(1, `rgba(255,190,90,${0.4 * dawn})`);
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      }
      // Vignette
      const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.max(W, H) * 0.75);
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(2,3,12,0.55)');
      ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    };

    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      move(dt, now);
      draw(now, dt);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      stopAmbient();
      socket.off('game:tick', onTick);
      socket.off('sky:cry', onCry);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', resize);
    };
  }, [game, role]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <canvas ref={canvasRef} className="game-canvas" />
      <header className="hud">
        <div className="hud-side">
          <strong className={`role-chip ${sky ? 'sky' : ''}`}>{sky ? 'Sampati' : 'Seeker'}</strong>
          <span className="hud-chapter">{game.chapter}</span>
        </div>
        <div className="hud-feathers" role="img" aria-label={`${hud.feathers} of ${total} pilgrims home`}>
          {Array.from({ length: total }, (_, i) => <Feather key={i} lit={i < hud.feathers} />)}
        </div>
        <div className="hud-side hud-right">
          <span className="hud-mist" title={`Mist level ${hud.mist} of 3`}>
            Mist {[0, 1, 2].map((i) => <i key={i} className={i < hud.mist ? 'on' : ''} />)}
          </span>
          <span className={`hud-time ${hud.timeLeft <= 60 ? 'low' : ''}`}>{fmt(hud.timeLeft)}</span>
          <button className="hud-btn" onClick={(e) => { setMuted(toggleMute()); e.currentTarget.blur(); }}>
            {muted ? 'Sound off' : 'Sound on'}
          </button>
        </div>
      </header>

      {toast && <div key={toast.id} className="toast" role="status">{toast.text}</div>}

      <div className="brief">
        <p className="brief-chapter">{game.chapter}</p>
        {sky ? (
          <p>You are Sampati. You see the lanterns of the lost, but not the ground beneath the trees.
            Fly to them and call the Seekers over.</p>
        ) : (
          <p>You are a Seeker. Your lantern shows only a few steps. Follow Sampati's shadow, walk up to
            lost pilgrims, and lead them to a lamp on the path.</p>
        )}
      </div>
      <p className="keys">
        {sky ? <><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> fly <kbd>Space</kbd> cry out</>
          : <><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk</>}
        <kbd>M</kbd> sound
      </p>

      {result && <End result={result} board={board} kul={kul} onExit={onExit} />}
    </>
  );
}
