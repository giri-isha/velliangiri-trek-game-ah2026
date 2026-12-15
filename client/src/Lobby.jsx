import { useState } from 'react';
import { socket, takeSeat } from './socket';
import Scene from './Scene';
import Leaderboard from './Leaderboard';
import Help from './Help';

export default function Lobby({ lobby, board, onStory }) {
  // Remembered in this browser, so a returning trekker finds their ID filled in
  const [name, setName] = useState(() => localStorage.getItem('name') || '');
  const [uid, setUid] = useState(() => localStorage.getItem('uid') || '');
  const [kul, setKul] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const onAck = (res) => { setError(res?.ok ? '' : res?.error || ''); if (res?.token) takeSeat({ code: res.code, name, uid, token: res.token }); };
  const send = (event, data) => { localStorage.setItem('name', name); localStorage.setItem('uid', uid); socket.emit(event, { ...data, name, uid }, onAck); };

  if (!lobby) {
    return (
      <Scene mood="night" cast="none">
        <main className="title-screen">
          <section className="title-block">
            <h1>Hill Trek</h1>
            <p className="pitch">A night pilgrimage up Velliangiri, for one to four friends. Walk by lantern light,
              find the companions who strayed, and reach the top of every hill together.</p>
            <p className="lore">Velliangiri is Thenkailayam, the Kailash of the South. For centuries pilgrims have
              climbed its seven hills to sit before Shiva at the summit.</p>
            <ul className="how">
              <li><strong>Climb</strong> towards the light at the top. Lamps mark the ways through the rock ledges.</li>
              <li><strong>Stay together.</strong> Lanterns burn brighter side by side, and the hill is only climbed when everyone arrives.</li>
              <li><strong>Leave no one.</strong> Walk up to a strayed companion and they join your line.</li>
            </ul>
            <div className="title-links">
              <Help className="btn" />
              <button className="btn ghost" onClick={onStory}>Watch the story again</button>
            </div>
          </section>

          <section className="panel join-panel" aria-label="Play">
            <div className="split">
              <label>Your name
                <input value={name} maxLength={16} placeholder="e.g. Meera" onChange={(e) => setName(e.target.value)} />
              </label>
              <label>Your user ID
                <input value={uid} maxLength={24} placeholder="e.g. meera_k" autoComplete="username" aria-describedby="uid-hint"
                  onChange={(e) => setUid(e.target.value.trim().toLowerCase())} />
              </label>
            </div>
            <p id="uid-hint" className="muted uid-hint">Your progress is saved under your user ID. Use the same one next time to carry on from the hills you have climbed.</p>
            <div className="split">
              <form onSubmit={(e) => { e.preventDefault(); send('room:create', { kul }); }}>
                <h2>Start a room</h2>
                <label>Kul name
                  <input value={kul} maxLength={20} placeholder="For the leaderboard" onChange={(e) => setKul(e.target.value)} />
                </label>
                <button className="btn primary">Create room</button>
              </form>
              <form onSubmit={(e) => { e.preventDefault(); send('room:join', { code }); }}>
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
  const copy = () => navigator.clipboard?.writeText(lobby.code).then(() => {
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  });

  return (
    <Scene mood="night" cast="none">
      <main className="room">
        <header className="room-head">
          <div>
            <p className="room-kul">{lobby.kul}</p>
            <h1>Gather your group</h1>
          </div>
          <button className="room-code" onClick={copy} title="Copy the room code">
            <span>Room code</span>
            <strong>{lobby.code}</strong>
            <em>{copied ? 'Copied' : 'Click to copy'}</em>
          </button>
        </header>

        <div className="roles" style={{ gridTemplateColumns: '1fr' }}>
          <div className="role-card mine">
            <h2>Your trekking group</h2>
            <p>Everyone walks. Share the room code with up to three friends, then set out together.</p>
            <ul className="who">
              {lobby.players.map((p) => <li key={p.id}>{p.name}</li>)}
            </ul>
          </div>
        </div>

        <fieldset className="chapters" disabled={!isHost}>
          <legend>{isHost ? 'Begin the climb from' : 'The climb begins from'}</legend>
          {lobby.hills.map((name, n) => (
            <label key={n} className={lobby.hill === n ? 'on' : n > lobby.unlocked ? 'locked' : ''}>
              <input type="radio" name="hill" checked={lobby.hill === n} disabled={n > lobby.unlocked} onChange={() => socket.emit('hill:pick', n)} />
              <strong>{name}</strong>
              <span>{n > lobby.unlocked ? `Locked: climb hill ${n} first` : `Hill ${n + 1} of ${lobby.hills.length}`}</span>
            </label>
          ))}
        </fieldset>

        <footer className="room-foot">
          <Help />
          <p className={error ? 'error' : 'muted'} role="status">{error || (isHost ? '' : 'Waiting for the host to begin.')}</p>
          {isHost && (
            <button className="btn primary big" onClick={() => socket.emit('game:start', onAck)}>
              Begin the climb
            </button>
          )}
        </footer>
        <Leaderboard rows={board} />
      </main>
    </Scene>
  );
}
