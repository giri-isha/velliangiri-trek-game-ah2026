import { socket } from './socket';
import Scene, { Feather } from './Scene';
import Leaderboard from './Leaderboard';
import Quiz from './Quiz';

// Wings crest: one feather per pilgrim, lit when that pilgrim came home
function Crest({ feathers, total }) {
  const half = Math.ceil(total / 2);
  const wing = (side) => Array.from({ length: half }, (_, k) => {
    const i = k * 2 + (side === 1 ? 1 : 0);
    if (i >= total) return null;
    const angle = side * (18 + (k / Math.max(1, half - 1)) * 78);
    return (
      <span key={i} className="crest-feather" style={{ transform: `rotate(${angle}deg)`, animationDelay: `${0.4 + i * 0.14}s` }}>
        <Feather lit={i < feathers} />
      </span>
    );
  });
  return (
    <div className="crest" role="img" aria-label={`${feathers} of ${total} hills climbed`}>
      {wing(-1)}{wing(1)}
    </div>
  );
}

const ORDINAL = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'];

// Shown after every hill; after the seventh it becomes the ending
export default function End({ result, board, kul, isHost, onExit }) {
  const { arrived, allHome, feathers, total, score, quizScore, hillScore, timeBonus, hill, last, saved, met, start, climbed, quiz } = result;
  const sunrise = last && arrived;
  const walked = hill - start + 1; // hills attempted this journey
  const journey = climbed === 7 ? 'Seven hills' : `${climbed} of ${walked} ${walked === 1 ? 'hill' : 'hills'} climbed`;
  return (
    <div className={`end ${arrived ? 'home' : ''} ${sunrise ? 'summit' : ''}`}>
      <Scene mood={sunrise ? 'sunrise' : arrived ? 'dawn' : 'night'} cast="none">
        <div className="end-body">
          {/* Seven petals, one lit for each hill climbed this journey */}
          <Crest feathers={climbed} total={7} />
          <h1>{!arrived ? 'Night caught you on the slope' : last ? 'The top of the seventh hill' : `The ${ORDINAL[hill]} hill is climbed`}</h1>
          <p className="caption">
            {sunrise ? `The summit of Thenkailayam, the Kailash of the South. ${journey}, ${saved} of ${met} companions with you, and the sun rising over Shiva's hill.`
              : last ? `${journey}, and ${saved} of ${met} companions brought along.`
              : allHome ? 'The whole group stands at the top together. The next hill waits above.'
              : arrived ? 'You reached the top, though some companions are still out on the slope.'
              : 'You rest where you are, and go on at first light.'}
          </p>
          {quiz && <Quiz quiz={quiz} tag="A question on the way, 50 points if you are right" onAnswer={(i, done) => socket.emit('quiz:answer', i, done)} />}
          <div className="panel tally">
            <dl>
              <div><dt>{feathers} of {total} companions brought to the top</dt><dd>{feathers * 100}</dd></div>
              {arrived && <div><dt>The group arrived together</dt><dd>200</dd></div>}
              {allHome && <div><dt>No one left behind</dt><dd>300</dd></div>}
              {arrived && <div><dt>Time to spare</dt><dd>{timeBonus}</dd></div>}
              {quizScore > 0 && <div><dt>Quiz answers</dt><dd>{quizScore}</dd></div>}
              {score - hillScore - quizScore > 0 && <div><dt>Hills below</dt><dd>{score - hillScore - quizScore}</dd></div>}
              <div className="total"><dt>{kul}</dt><dd>{score}</dd></div>
            </dl>
            <Leaderboard rows={board} />
            {last && arrived ? <button className="btn primary" onClick={onExit}>Back to the room</button>
              : isHost ? <button className="btn primary" onClick={() => socket.emit('game:start')}>
                {arrived ? `Climb the ${ORDINAL[hill + 1]} hill` : `Try the ${ORDINAL[hill]} hill again`}</button>
              : <p className="muted" role="status">Waiting for the host to lead on.</p>}
          </div>
        </div>
      </Scene>
    </div>
  );
}
