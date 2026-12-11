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
    <div className="crest" role="img" aria-label={`${feathers} of ${total} feathers regrown`}>
      {wing(-1)}{wing(1)}
    </div>
  );
}

export default function End({ result, board, kul, onExit }) {
  const { allHome, feathers, total, score, timeBonus } = result;
  return (
    <div className={`end ${allHome ? 'home' : ''}`}>
      <Scene mood={allHome ? 'sunrise' : 'night'} cast={allHome ? 'rise' : 'watch'}>
        <div className="end-body">
          <Crest feathers={feathers} total={total} />
          <h1>{allHome ? 'Every pilgrim is home' : 'Night has fallen'}</h1>
          <p className="caption">
            {allHome ? 'Every feather was a kindness.' : 'The others will wait by their lanterns for morning.'}
          </p>
          <div className="panel tally">
            <dl>
              <div><dt>{feathers} of {total} pilgrims guided home</dt><dd>{feathers * 100}</dd></div>
              {allHome && <div><dt>No one left behind</dt><dd>300</dd></div>}
              {allHome && <div><dt>Home before nightfall</dt><dd>{timeBonus}</dd></div>}
              <div className="total"><dt>{kul}</dt><dd>{score}</dd></div>
            </dl>
            <Leaderboard rows={board} />
            <button className="btn primary" onClick={onExit}>Back to the room</button>
          </div>
        </div>
      </Scene>
    </div>
  );
}
