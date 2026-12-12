// All sound is synthesised with Web Audio: no audio files, nothing to license.
let ac, muted = false;

function tone(freq, dur, { to = freq, type = 'sine', gain = 0.15, delay = 0 } = {}) {
  if (muted) return;
  ac ??= new (window.AudioContext || window.webkitAudioContext)();
  if (ac.state === 'suspended') ac.resume(); // browsers need a click first; the lobby provides one
  const t = ac.currentTime + delay;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ac.destination);
  o.start(t); o.stop(t + dur + 0.05);
}
const chord = (freqs, dur, gap, gain) => freqs.forEach((f, i) => tone(f, dur, { delay: i * gap, gain }));

export const sfx = {
  cry: () => { // a kite's falling whistle
    tone(2300, 0.45, { to: 1400, type: 'triangle', gain: 0.12 });
    tone(2100, 0.5, { to: 1250, type: 'triangle', gain: 0.1, delay: 0.4 });
  },
  pickup: () => tone(520, 0.18, { to: 780 }),
  feather: () => chord([784, 988, 1175, 1568], 0.6, 0.09, 0.1),
  mist: () => tone(170, 1.5, { to: 110, gain: 0.1 }),
  herd: () => { tone(90, 1.1, { to: 140, type: 'sawtooth', gain: 0.07 }); tone(140, 0.9, { to: 70, type: 'sawtooth', gain: 0.06, delay: 0.9 }); },
  home: () => chord([523, 659, 784, 1047, 1319], 1.8, 0.2, 0.09),
  night: () => chord([392, 330, 262], 1.6, 0.3, 0.09),
  bell: () => { // a temple bell, rung three times: a few out-of-tune partials that fade slowly
    for (const at of [0, 2.4, 4.8]) [1, 2.01, 2.76, 4.07, 5.43].forEach((k, i) => tone(196 * k, 5 - i * 0.7, { gain: 0.1 / (i + 1), delay: at }));
  },
};

// Night crickets. Returns a function that stops them.
export function startAmbient() {
  const id = setInterval(() => {
    const f = 3900 + Math.random() * 500;
    for (let i = 0; i < 3; i++) tone(f, 0.05, { type: 'triangle', gain: 0.015, delay: i * 0.09 });
  }, 1700);
  return () => clearInterval(id);
}

export const toggleMute = () => (muted = !muted);
