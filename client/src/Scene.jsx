// The painted backdrop behind every screen: sky, the seven hills of Velliangiri, lamps, and the eagles.
// One SVG, re-lit by `mood` and re-staged by `cast`.

const rnd = (seed, i) => {
  const x = Math.sin(seed * 127.1 + i * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// A smooth ridge line across the 1600-wide canvas
function ridge(seed, base, amp, humps) {
  const n = humps * 2;
  const pts = Array.from({ length: n + 1 }, (_, i) => [
    (i * 1600) / n,
    base - (i % 2 ? amp * (0.55 + rnd(seed, i) * 0.6) : amp * 0.2 * rnd(seed, i + 40)),
  ]);
  let d = `M0,900 L0,${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [px, py] = pts[i - 1], [x, y] = pts[i];
    d += ` Q${px},${py} ${(px + x) / 2},${(py + y) / 2}`;
  }
  return `${d} L1600,${pts[n][1]} L1600,900 Z`;
}
const HILLS = [ridge(3, 560, 190, 7), ridge(8, 660, 150, 5), ridge(5, 790, 120, 4)];

const MOODS = {
  dawn: { sky: ['#27357a', '#d96f5c', '#ffc468'], orb: [800, 400, 96, '#fff3cc', '#ffb24d'], hills: ['#8a587a', '#5e3b68', '#34254c'] },
  blaze: { sky: ['#4a0f12', '#d9491c', '#ffd88a'], orb: [800, 250, 230, '#fff6dc', '#ff8a2a'], hills: ['#7a2a26', '#4e1a22', '#2a1018'] },
  fall: { sky: ['#140c26', '#5e2038', '#cf6238'], orb: [1220, 210, 64, '#ffe9bd', '#ff8a3a'], hills: ['#5a2a48', '#3a1c3c', '#1e1026'] },
  night: { sky: ['#040714', '#0c1536', '#1c2b5c'], orb: [1250, 180, 50, '#eef2ff', '#7d95e0'], hills: ['#1a2a58', '#111d42', '#090f24'], stars: true },
  sunrise: { sky: ['#2c3a7c', '#e8825c', '#ffd27a'], orb: [800, 600, 110, '#fff3cc', '#ffb24d'], hills: ['#8a5a70', '#5a3a62', '#30224a'] },
};

const EAGLE = 'M0,-17 C4,-17 7,-13 7,-8 C22,-21 50,-35 78,-37 C88,-38 97,-35 105,-29 L93,-27 L101,-19 L89,-20 L95,-11 L83,-14 L86,-5 L74,-10 C60,-3 40,3 22,6 C16,7 11,9 9,12 L15,35 L5,31 L0,38 '
  + 'L-5,31 L-15,35 L-9,12 C-11,9 -16,7 -22,6 C-40,3 -60,-3 -74,-10 L-86,-5 L-83,-14 L-95,-11 L-89,-20 L-101,-19 L-93,-27 L-105,-29 C-97,-35 -88,-38 -78,-37 C-50,-35 -22,-21 -7,-8 C-7,-13 -4,-17 0,-17 Z';

export function Eagle({ x = 0, y = 0, size = 1, rot = 0, fill = '#120a14', className = '' }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${size})`}>
      <path d={EAGLE} fill={fill} className={className} />
    </g>
  );
}

export function Feather({ lit, className = '' }) {
  return (
    <svg viewBox="0 0 20 44" className={`feather ${lit ? 'lit' : ''} ${className}`} aria-hidden="true">
      <path d="M10,1 C19,12 18,27 10,36 C2,27 1,12 10,1 Z" />
      <path d="M10,6 L10,43" fill="none" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

const TRAIL = Array.from({ length: 15 }, (_, i) => [300 + i * 54 + Math.sin(i * 1.3) * 26, 872 - i * 11 - Math.sin(i * 0.9) * 12]);

// cast: who is on stage. See Story.jsx for the order they appear in.
export default function Scene({ mood = 'night', cast = 'title', children }) {
  const m = MOODS[mood];
  const [ox, oy, or, oc, og] = m.orb;
  const lamps = mood === 'night' || mood === 'sunrise';
  const embers = cast === 'shield' || cast === 'falling';
  return (
    <div className="scene">
      <svg key={mood} className="scene-art" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={m.sky[0]} /><stop offset="0.6" stopColor={m.sky[1]} /><stop offset="1" stopColor={m.sky[2]} />
          </linearGradient>
          <radialGradient id="halo">
            <stop offset="0" stopColor={og} stopOpacity="0.85" /><stop offset="1" stopColor={og} stopOpacity="0" />
          </radialGradient>
          <radialGradient id="lampglow">
            <stop offset="0" stopColor="#ffcf7a" stopOpacity="0.9" /><stop offset="1" stopColor="#ff9a2e" stopOpacity="0" />
          </radialGradient>
          <filter id="soft"><feGaussianBlur stdDeviation="26" /></filter>
        </defs>
        <rect width="1600" height="900" fill="url(#sky)" />
        {m.stars && Array.from({ length: 90 }, (_, i) => (
          <circle key={i} className="star" cx={rnd(1, i) * 1600} cy={rnd(2, i) * 520} r={0.6 + rnd(3, i) * 1.5}
            fill="#fff" style={{ animationDelay: `${rnd(4, i) * 5}s` }} />
        ))}
        <circle cx={ox} cy={oy} r={or * 3.2} fill="url(#halo)" />
        <circle cx={ox} cy={oy} r={or} fill={oc} />

        {/* The eagles */}
        {cast === 'race' && <g className="soar"><Eagle x={730} y={370} size={1.05} /><Eagle x={900} y={425} size={0.75} /></g>}
        {cast === 'shield' && <>
          <g className="hover"><Eagle x={800} y={400} size={3.4} fill="#1a0808" /></g>
          <Eagle x={800} y={590} size={1.1} fill="#2a0e0c" />
        </>}
        {cast === 'falling' && <>
          <Eagle x={1150} y={250} size={0.5} fill="#2a1420" />
          <g className="tumble"><Eagle x={640} y={400} size={1.8} rot={155} fill="#1a0a12" /></g>
        </>}
        {cast === 'watch' && <g className="hover"><Eagle x={520} y={330} size={1.5} fill="#060a1c" /></g>}
        {cast === 'title' && <g className="hover"><Eagle x={1010} y={300} size={1.25} fill="#060a1c" /></g>}
        {cast === 'rise' && <g className="soar"><Eagle x={1340} y={120} size={1.1} fill="#3a2440" /></g>}

        <path d={HILLS[0]} fill={m.hills[0]} />
        <ellipse className="drift" cx="500" cy="640" rx="620" ry="46" fill="#fff" opacity="0.1" filter="url(#soft)" />
        <path d={HILLS[1]} fill={m.hills[1]} />
        <ellipse className="drift slow" cx="1100" cy="740" rx="700" ry="50" fill="#fff" opacity="0.09" filter="url(#soft)" />
        <path d={HILLS[2]} fill={m.hills[2]} />

        {/* The lamp-lit path home */}
        {lamps && TRAIL.map(([x, y], i) => (
          <g key={i} className="lamp" style={{ animationDelay: `${i * 0.35}s` }}>
            <circle cx={x} cy={y} r={26 - i * 0.9} fill="url(#lampglow)" />
            <circle cx={x} cy={y} r={3.6 - i * 0.12} fill="#fff1c9" />
          </g>
        ))}
        {embers && Array.from({ length: 26 }, (_, i) => (
          <circle key={i} className="ember" cx={520 + rnd(6, i) * 560} cy={330 + rnd(7, i) * 330} r={1.5 + rnd(8, i) * 2.5}
            fill={i % 3 ? '#ffb24d' : '#ff6a2a'} style={{ animationDelay: `${rnd(9, i) * 4}s` }} />
        ))}
      </svg>
      {/* Takes focus unless something inside has it, so arrow keys, Page Down and Space scroll the screen */}
      <div className="scene-body" tabIndex={-1} ref={(el) => { if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true }); }}>
        {children}
      </div>
    </div>
  );
}
