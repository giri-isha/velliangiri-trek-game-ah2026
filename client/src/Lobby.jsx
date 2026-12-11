import { useState } from 'react';
import { socket } from './socket';
import Scene, { Eagle } from './Scene';
import Leaderboard from './Leaderboard';

const CHAPTERS = [
  { id: 'foothills', name: 'Dusk on the Foothills', note: '6 pilgrims, 6 minutes. A gentle first night.' },
  { id: 'stream', name: 'The Forest Stream', note: '8 pilgrims, 8 minutes. More forest, more elephants.' },
  { id: 'mist', name: 'Night of Mist', note: '10 pilgrims, 10 minutes. The widest slopes and the thickest mist.' },
];

const Lantern = () => (
  <svg viewBox="0 0 60 80" className="role-art" aria-hidden="true">
    <circle cx="30" cy="48" r="28" fill="#ffb24d" opacity="0.25" />
    <path d="M30,6 a9,9 0 0 1 9,9 h-18 a9,9 0 0 1 9,-9 Z M18,18 h24 v6 h-24 Z M20,24 h20 l3,34 h-26 Z M15,58 h30 v8 h-30 Z" fill="#2a2018" />
    <path d="M23,27 h14 l2,28 h-18 Z" fill="#ffd98a" />
    <path d="M30,32 c5,7 5,13 0,19 c-5,-6 -5,-12 0,-19 Z" fill="#ff8a2a" />
  </svg>
);

export default function Lobby({ lobby, board, onStory }) {
  const [name, setName] = useState('');
  const [kul, setKul] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const onAck = (res) => setError(res?.ok ? '' : res?.error || '');

  if (!lobby) {
    return (
      <Scene mood="night" cast="title">
        <main className="title-screen">
          <section className="title-block">
            <h1>Sampati's Eye</h1>
            <p className="pitch">One of you is the eagle who sees everything but cannot land. The rest carry
              lanterns through the dark. Together, bring the lost pilgrims of Velliangiri home.</p>
            <ul className="how">
              <li><strong>Sampati</strong> sees every lantern from the sky, but not the ground beneath the trees.</li>
              <li><strong>Seekers</strong> see only a few steps ahead, and must find the fords and the way through.</li>
              <li>Talk to each other. Every pilgrim who reaches a lamp regrows one of Sampati's feathers.</li>
            </ul>
            <button className="btn ghost" onClick={onStory}>Watch the story again</button>
          </section>

          <section className="panel join-panel" aria-label="Play">
            <label>Your name
              <input value={name} maxLength={16} placeholder="e.g. Meera" onChange={(e) => setName(e.target.value)} />
            </label>
            <div className="split">
              <form onSubmit={(e) => { e.preventDefault(); socket.emit('room:create', { name, kul }, onAck); }}>
                <h2>Start a room</h2>
                <label>Kul name
                  <input value={kul} maxLength={20} placeholder="For the leaderboard" onChange={(e) => setKul(e.target.value)} />
                </label>
                <button className="btn primary">Create room</button>
              </form>
              <form onSubmit={(e) => { e.preventDefault(); socket.emit('room:join', { code, name }, onAck); }}>
                <h2>Join your Kul</h2>
                <label>Room code
                  <input value={code} placeholder="KITE42" className="code-input"
                    onChange={(e) => setCode(e.target.value.toUpperCase())} />
                </label>
                <button className="btn">Join room</button>
              </form>
            </div>
            {error && <p className="error" role="alert">{error}</p>}
            <Leaderboard rows={board} />
          </section>
        </main>
      </Scene>
    );
  }

  const isHost = lobby.hostId === socket.id;
  const me = lobby.players.find((p) => p.id === socket.id);
  const skyPlayer = lobby.players.find((p) => p.role === 'sky');
  const seekers = lobby.players.filter((p) => p.role === 'ground');
  const ready = skyPlayer && seekers.length > 0;
  const waiting = !skyPlayer ? 'Someone needs to be Sampati.'
    : !seekers.length ? 'At least one Seeker is needed.'
    : isHost ? '' : 'Waiting for the host to begin.';
  const copy = () => navigator.clipboard?.writeText(lobby.code).then(() => {
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  });

  return (
    <Scene mood="night" cast="none">
      <main className="room">
        <header className="room-head">
          <div>
            <p className="room-kul">{lobby.kul}</p>
            <h1>Gather your Kul</h1>
          </div>
          <button className="room-code" onClick={copy} title="Copy the room code">
            <span>Room code</span>
            <strong>{lobby.code}</strong>
            <em>{copied ? 'Copied' : 'Click to copy'}</em>
          </button>
        </header>

        <div className="roles">
          <button className={`role-card ${me?.role === 'sky' ? 'mine' : ''}`}
            disabled={!!skyPlayer && skyPlayer.id !== socket.id} onClick={() => socket.emit('role:pick', 'sky')}>
            <svg viewBox="-110 -42 220 84" className="role-art wide" aria-hidden="true"><Eagle fill="#f2c46d" /></svg>
            <h2>Sampati</h2>
            <p>Fly above the forest. You see every lantern, but the ground under the trees is hidden from you. One player.</p>
            <ul className="who">
              {skyPlayer ? <li>{skyPlayer.name}</li> : <li className="empty">No one yet</li>}
            </ul>
          </button>
          <button className={`role-card ${me?.role === 'ground' ? 'mine' : ''}`} onClick={() => socket.emit('role:pick', 'ground')}>
            <Lantern />
            <h2>Seekers</h2>
            <p>Walk the slopes by lantern light. Find the lost, cross at the fords, lead them to the lamps. Up to three players.</p>
            <ul className="who">
              {seekers.length ? seekers.map((p) => <li key={p.id}>{p.name}</li>) : <li className="empty">No one yet</li>}
            </ul>
          </button>
        </div>

        <fieldset className="chapters" disabled={!isHost}>
          <legend>{isHost ? 'Choose the night' : 'Tonight'}</legend>
          {CHAPTERS.map((c) => (
            <label key={c.id} className={lobby.chapter === c.id ? 'on' : ''}>
              <input type="radio" name="chapter" checked={lobby.chapter === c.id}
                onChange={() => socket.emit('chapter:pick', c.id)} />
              <strong>{c.name}</strong>
              <span>{c.note}</span>
            </label>
          ))}
        </fieldset>

        <footer className="room-foot">
          <p className={error ? 'error' : 'muted'} role="status">{error || waiting}</p>
          {isHost && (
            <button className="btn primary big" disabled={!ready} onClick={() => socket.emit('game:start', onAck)}>
              Begin the night
            </button>
          )}
        </footer>
        <Leaderboard rows={board} />
      </main>
    </Scene>
  );
}
