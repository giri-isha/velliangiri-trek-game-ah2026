import { useEffect, useState } from 'react';
import Scene from './Scene';

const SLIDES = [
  { mood: 'dawn', cast: 'race', text: 'Long ago, two young eagles, Sampati and Jatayu, sons of Aruna the charioteer of the Sun, raced each other toward the rising sun.' },
  { mood: 'blaze', cast: 'shield', text: 'They flew too high. As the heat grew fierce, Sampati spread his great wings over his younger brother.' },
  { mood: 'fall', cast: 'falling', text: "Jatayu was saved. But Sampati's wings were burnt away, and he fell to the mountains far below." },
  { mood: 'night', cast: 'watch', text: 'He would never fly high again. Yet his eyes remained: the far sight of his line, that sees what no one else can.' },
  { mood: 'night', cast: 'none', text: 'Tonight, pilgrims are lost on the slopes of Velliangiri. Dusk is falling, and the mist is rising.' },
  { mood: 'night', cast: 'title', text: 'Be his eyes. Be their feet. Bring every pilgrim home to the lamps, and with each kindness a feather will return.' },
];

export default function Story({ onDone }) {
  const [i, setI] = useState(0);
  const last = i === SLIDES.length - 1;
  const next = () => (last ? onDone() : setI(i + 1));

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onDone();
      else if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') { e.preventDefault(); next(); }
      else if (e.key === 'ArrowLeft') setI(Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const s = SLIDES[i];
  return (
    <Scene mood={s.mood} cast={s.cast}>
      <div className="story" onClick={next}>
        <div className="story-panel">
          <p key={i} className="story-text">{s.text}</p>
          <div className="story-nav" onClick={(e) => e.stopPropagation()}>
            <div className="pips" role="img" aria-label={`Part ${i + 1} of ${SLIDES.length}`}>
              {SLIDES.map((_, k) => <i key={k} className={k <= i ? 'on' : ''} />)}
            </div>
            <button className="btn ghost" onClick={onDone}>Skip the story</button>
            <button className="btn primary" autoFocus onClick={next}>{last ? 'Begin' : 'Next'}</button>
          </div>
        </div>
      </div>
    </Scene>
  );
}
