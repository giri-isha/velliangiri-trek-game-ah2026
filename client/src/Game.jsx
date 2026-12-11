import { useEffect, useRef, useState } from 'react';
import { socket } from './socket';
import { sfx, startAmbient, toggleMute } from './sound';
import {
  renderTerrain, renderCanopy, drawLamp, drawPerson, drawElephant, drawMarker, drawBird, drawFeather,
} from './sprites';
import Leaderboard from './Leaderboard';

const TILE_PX = 32;
const BLOCKED = new Set([2, 5]); // water, rock
const THICKET = 4;
const GROUND_SPEED = 4;
const HERD_RADIUS = 1.3; // how close a Seeker can get to an elephant
const FEATHER_MS = 1400; // flight time of a feather from the lamp to Sampati

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const walkable = (map, x, y) => {
  const tx = Math.floor(x), ty = Math.floor(y);
  if (tx < 0 || ty < 0 || tx >= map.w || ty >= map.h) return false;
  return !BLOCKED.has(map.tiles[ty][tx]);
};
const fmt = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;

// Wings crest for the end screen: one feather per pilgrim, lit when that pilgrim came home
function Crest({ feathers, total }) {
  return (
    <svg viewBox="-100 -72 200 96" className="crest" role="img" aria-label={`${feathers} of ${total} feathers regrown`}>
      {Array.from({ length: total }, (_, i) => {
        const side = i % 2 ? 1 : -1;
        const angle = side * (24 + Math.floor(i / 2) * (132 / total));
        return <ellipse key={i} cx="0" cy="-40" rx="7" ry="32" className={i < feathers ? 'lit' : ''}
          style={{ animationDelay: `${i * 0.12}s` }} transform={`translate(${side * 7} 8) rotate(${angle})`} />;
      })}
      <ellipse cx="0" cy="6" rx="8" ry="15" className="lit" />
    </svg>
  );
}

export default function Game({ map, role, result, board, onExit }) {
  const canvasRef = useRef(null);
  const stateRef = useRef({ players: [], pilgrims: [], elephants: [], feathers: 0, timeLeft: 0, mist: 0 });
  const meRef = useRef({ ...map.spawn });
  const cryRef = useRef(null);
  const [hud, setHud] = useState({ feathers: 0, timeLeft: 0, mist: 0 });
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    if (result) (result.allHome ? sfx.home : sfx.night)();
  }, [result]);

  useEffect(() => {
    const sky = role === 'sky';
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const terrain = renderTerrain(map), canopy = renderCanopy(map);
    const stopAmbient = startAmbient();
    const keys = {};
    const seen = {}; // last known state of each pilgrim, to spot pickups and homecomings
    const fx = []; // feathers in flight
    let vis = sky ? 6 : 4.5; // eased, so growth and mist are visible rather than a jump

    const onTick = (s) => {
      for (const p of s.pilgrims) {
        if (seen[p.id] && seen[p.id] !== p.state) {
          if (p.state === 'home') { fx.push({ x: p.x, y: p.y, at: performance.now() }); sfx.feather(); }
          else if (p.state === 'following' && p.followId === socket.id) sfx.pickup();
        }
        seen[p.id] = p.state;
      }
      if (s.mist > stateRef.current.mist) sfx.mist();
      stateRef.current = s;
      // Only re-render React when the HUD numbers actually change
      setHud((h) => (h.feathers === s.feathers && h.timeLeft === s.timeLeft && h.mist === s.mist
        ? h : { feathers: s.feathers, timeLeft: s.timeLeft, mist: s.mist }));
    };
    const onCry = (c) => { cryRef.current = { ...c, at: performance.now() }; sfx.cry(); };
    const onKeyDown = (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (k === 'm' && !e.repeat) setMuted(toggleMute());
      keys[k] = true;
      if (k === ' ' && sky) socket.emit('sky:cry');
    };
    const onKeyUp = (e) => { keys[e.key.toLowerCase()] = false; };
    const resize = () => { canvas.width = window.innerWidth; canvas.height = window.innerHeight; };

    socket.on('game:tick', onTick);
    socket.on('sky:cry', onCry);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', resize);
    resize();

    let raf, last = performance.now(), lastSent = 0;

    const move = (dt, now) => {
      let dx = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
      let dy = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0);
      if (!dx && !dy) return;
      const len = Math.hypot(dx, dy); dx /= len; dy /= len;
      const me = meRef.current;
      if (sky) {
        const speed = 5 + stateRef.current.feathers * 0.6; // wings regrow → faster
        me.x = clamp(me.x + dx * speed * dt, 0, map.w);
        me.y = clamp(me.y + dy * speed * dt, 0, map.h);
      } else {
        const herd = stateRef.current.elephants;
        // Elephants block the way, but you can always back off if one walks up to you
        const free = (x, y) => walkable(map, x, y) && !herd.some((e) => {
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
      const s = stateRef.current, me = meRef.current;
      const W = canvas.width, H = canvas.height;
      const scale = sky ? Math.min(W / map.w, H / map.h) : TILE_PX;
      const camX = sky ? map.w / 2 : me.x, camY = sky ? map.h / 2 : me.y;
      const sx = (x) => (x - camX) * scale + W / 2;
      const sy = (y) => (y - camY) * scale + H / 2;
      const blit = (img) => ctx.drawImage(img, sx(0), sy(0), map.w * scale, map.h * scale);

      const dot = (x, y, r, color) => {
        ctx.fillStyle = color; ctx.beginPath();
        ctx.arc(sx(x), sy(y), r, 0, Math.PI * 2); ctx.fill();
      };
      const glow = (x, y, r, color) => {
        const g = ctx.createRadialGradient(sx(x), sy(y), 0, sx(x), sy(y), r);
        g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.fillRect(sx(x) - r, sy(y) - r, r * 2, r * 2);
      };
      const darkness = (c, radius, color) => {
        const g = ctx.createRadialGradient(sx(c.x), sy(c.y), radius * 0.6, sx(c.x), sy(c.y), radius);
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, color);
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      };
      // Elephants fade out as they walk into the forest
      const herd = () => s.elephants.forEach((e) =>
        drawElephant(ctx, sx(e.x), sy(e.y), scale, clamp((e.y - (map.h - 13)) / 2, 0, 1)));

      const target = sky ? 6 + s.feathers * 3 : Math.max(2.4, 4.5 - s.mist * 0.7);
      vis += (target - vis) * Math.min(1, dt * 2);

      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
      blit(terrain);

      const active = s.pilgrims.filter((p) => p.state !== 'home');
      const others = s.players.filter((p) => p.role === 'ground' && p.id !== socket.id);
      const skyPlayer = s.players.find((p) => p.role === 'sky');

      if (sky) {
        herd(); // under the canopy, so a herd in the trees is hidden from above
        ctx.globalAlpha = 0.95; blit(canopy); ctx.globalAlpha = 1;
        // Lanterns show through the leaves
        map.lamps.forEach((l) => glow(l.x, l.y, scale * 2, 'rgba(255,210,120,0.9)'));
        active.forEach((p) => glow(p.x, p.y, scale * 1.5, 'rgba(255,160,60,0.9)'));
        others.forEach((p) => dot(p.x, p.y, scale * 0.35, '#e8f0ff'));
        // Burnt wings: vision grows with every feather
        darkness(me, vis * scale, 'rgba(5,10,30,0.88)');
      } else {
        // Ground details only Seekers can see
        map.markers.forEach((m) => drawMarker(ctx, sx(m.x + 0.5), sy(m.y + 0.5), scale));
        map.lamps.forEach((l) => drawLamp(ctx, sx(l.x), sy(l.y), scale));
        herd();
        active.forEach((p) => drawPerson(ctx, sx(p.x), sy(p.y), scale,
          p.state === 'following' ? '#ffcf8a' : '#ff8c1a', p.state === 'following' ? '#ffd27a' : '#7a5a30'));
        others.forEach((p) => drawPerson(ctx, sx(p.x), sy(p.y), scale, '#b9c8ee'));
        drawPerson(ctx, sx(me.x), sy(me.y), scale, '#ffffff');
        // Dusk: a small circle of light that shrinks as mist rises
        darkness(me, vis * scale, 'rgba(0,0,12,0.96)');
        // Visible from afar: lamp posts, teammates' lanterns, Sampati's moonlit shadow
        map.lamps.forEach((l) => glow(l.x, l.y - 0.66, scale * 2.5, 'rgba(255,210,120,0.8)'));
        others.forEach((p) => glow(p.x, p.y, 14, 'rgba(232,240,255,0.6)'));
        if (skyPlayer) drawBird(ctx, sx(skyPlayer.x), sy(skyPlayer.y), 26, 'rgba(190,210,255,0.45)', s.feathers);
      }

      // Each pilgrim brought home sends a feather flying back to Sampati
      const dest = sky ? me : skyPlayer;
      for (let i = fx.length - 1; i >= 0; i--) {
        const f = fx[i], t = (now - f.at) / FEATHER_MS;
        if (t >= 1 || !dest) { fx.splice(i, 1); continue; }
        const e = t * t * (3 - 2 * t);
        const x = f.x + (dest.x - f.x) * e, y = f.y + (dest.y - f.y) * e - Math.sin(t * Math.PI) * 2;
        glow(x, y, scale * 1.4, 'rgba(255,220,140,0.7)');
        drawFeather(ctx, sx(x), sy(y), Math.max(9, scale * 0.45), t * 7);
      }
      if (sky) drawBird(ctx, sx(me.x), sy(me.y), scale * 1.1, '#ffd27a', s.feathers);

      // Kite cry: an expanding ring, pinned to the screen edge if off-screen
      const cry = cryRef.current;
      if (cry && now - cry.at < 1500) {
        const t = (now - cry.at) / 1500;
        const X = clamp(sx(cry.x), 24, W - 24), Y = clamp(sy(cry.y), 24, H - 24);
        ctx.strokeStyle = `rgba(255,230,150,${1 - t})`; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(X, Y, 10 + t * 60, 0, Math.PI * 2); ctx.stroke();
      }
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
  }, [map, role]);

  return (
    <>
      <canvas ref={canvasRef} className="game-canvas" />
      <div className="hud">
        <span>Feathers: {hud.feathers}</span>
        <span>{fmt(hud.timeLeft)}</span>
        <span>Mist: {'●'.repeat(hud.mist)}{'○'.repeat(3 - hud.mist)}</span>
        <span>{role === 'sky' ? 'Sampati · WASD to fly · Space to cry' : 'Seeker · WASD to walk · follow the shadow'}</span>
        <span className="muted">M: sound {muted ? 'off' : 'on'}</span>
      </div>
      {result && (
        <div className={`overlay ${result.allHome ? 'sunrise' : ''}`}>
          <div className="card">
            <Crest feathers={result.feathers} total={result.total} />
            <h2>{result.allHome ? 'Every pilgrim is home' : 'Night has fallen'}</h2>
            <p>{result.feathers} of {result.total} pilgrims guided home</p>
            {result.allHome
              ? <p className="caption">Every feather was a kindness.</p>
              : <p className="muted">The others will wait for morning.</p>}
            <p>Score: {result.score}</p>
            <Leaderboard rows={board} />
            <button onClick={onExit}>Back to lobby</button>
          </div>
        </div>
      )}
    </>
  );
}
