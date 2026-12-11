import { useEffect, useState } from 'react';

const SLIDES = [
  'Long ago, two young eagles, Sampati and Jatayu, raced toward the rising sun.',
  "As the heat grew, Sampati spread his wings over his brother. Jatayu was saved, but Sampati's wings were burnt, and he fell.",
  'Tonight, pilgrims are lost on the slopes of Velliangiri. Sampati can no longer fly high, but he can still see. Guide them home, and his wings may grow again.',
];

export default function Story({ onDone }) {
  const [i, setI] = useState(0);
  const next = () => (i + 1 < SLIDES.length ? setI(i + 1) : onDone());

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onDone();
      else if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className={`story story-${i}`} onClick={next}>
      <div className="sun" />
      <p key={i} className="story-text">{SLIDES[i]}</p>
      <p className="muted story-hint">{i + 1} / {SLIDES.length} · click or press Space · Esc to skip</p>
    </div>
  );
}
