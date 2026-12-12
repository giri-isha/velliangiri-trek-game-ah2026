import { useState } from 'react';

// One multiple-choice question. onAnswer(choice, done) asks the server, which calls done({ correct, answer, note }).
// Between hills on the results screen, and at the question stones on the hill (there with a way back to the climb).
export default function Quiz({ quiz, tag, onAnswer, onClose, className = '' }) {
  const [picked, setPicked] = useState(null);
  const [reply, setReply] = useState(null);
  const answer = (i) => { setPicked(i); onAnswer(i, setReply); };
  return (
    <section className={`panel quiz ${className}`} aria-labelledby="quiz-q">
      <p className="quiz-tag">{tag}</p>
      <h2 id="quiz-q">{quiz.q}</h2>
      <div className="quiz-options">
        {quiz.options.map((o, i) => (
          <button key={i} className={`btn ${reply && i === reply.answer ? 'right' : ''} ${reply && i === picked && !reply.correct ? 'wrong' : ''}`}
            disabled={picked !== null} onClick={(e) => { e.currentTarget.blur(); answer(i); }}>{o}</button>
        ))}
      </div>
      {reply && <p role="status"><strong>{reply.correct ? 'Right! +50.' : 'Not quite.'}</strong> {reply.note}</p>}
      {onClose && <button className="btn ghost" onClick={(e) => { e.currentTarget.blur(); onClose(); }}>{reply ? 'Back to the climb' : 'Not now'}</button>}
    </section>
  );
}
