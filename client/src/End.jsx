import { socket } from './socket';
import Scene, { Feather } from './Scene';
import Leaderboard from './Leaderboard';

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
  const { arrived, allHome, feathers, total, score, hillScore, timeBonus, hill, last, saved, met, start, climbed } = result;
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
          <div className="panel tally">
            <dl>
              <div><dt>{feathers} of {total} companions brought to the top</dt><dd>{feathers * 100}</dd></div>
              {arrived && <div><dt>The group arrived together</dt><dd>200</dd></div>}
              {allHome && <div><dt>No one left behind</dt><dd>300</dd></div>}
              {arrived && <div><dt>Time to spare</dt><dd>{timeBonus}</dd></div>}
              {score > hillScore && <div><dt>Hills below</dt><dd>{score - hillScore}</dd></div>}
              <div className="total"><dt>{kul}</dt><dd>{score}</dd></div>
            </dl>
            <Leaderboard rows={board} />
            {last ? <button className="btn primary" onClick={onExit}>Back to the room</button>
              : isHost ? <button className="btn primary" onClick={() => socket.emit('game:start')}>Climb the {ORDINAL[hill + 1]} hill</button>
              : <p className="muted" role="status">Waiting for the host to lead on.</p>}
          </div>
        </div>
      </Scene>
    </div>
  );
}
