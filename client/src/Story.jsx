import { useEffect, useState } from 'react';
import Scene from './Scene';

const SLIDES = [
  { mood: 'dawn', cast: 'none', text: 'Velliangiri: seven hills rising one behind another out of the forest. People have climbed them on foot for longer than anyone can remember.' },
  { mood: 'fall', cast: 'none', text: 'Your group sets out at dusk, when the heat of the day has gone. Each hill is steeper than the one before.' },
  { mood: 'night', cast: 'none', text: 'Nobody climbs alone. Out there are rock ledges, cold water, elephants and mist, and a lantern burns brighter beside another.' },
  { mood: 'night', cast: 'none', text: 'Some of your companions went on ahead and have strayed from the trail. Find them on the way, and take them with you.' },
  { mood: 'sunrise', cast: 'none', text: 'Seven hills. One group. Walk together, and stand at the top before the night runs out.' },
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
