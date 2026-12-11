import { useState } from 'react';
import { socket } from './socket';
import Leaderboard from './Leaderboard';

export default function Lobby({ lobby, board }) {
  const [name, setName] = useState('');
  const [kul, setKul] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const onAck = (res) => setError(res?.ok ? '' : res?.error || '');

  if (!lobby) {
    return (
      <div className="lobby">
        <h1>Sampati's Eye</h1>
        <p className="muted">by Team Garuda</p>
        <input placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} />
        <input placeholder="Kul name (for the leaderboard)" value={kul} onChange={(e) => setKul(e.target.value)} />
        <button onClick={() => socket.emit('room:create', { name, kul }, onAck)}>Create room</button>
        <p className="muted or">or join your Kul's room</p>
        <input placeholder="Room code (e.g. KITE42)" value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())} />
        <button onClick={() => socket.emit('room:join', { code, name }, onAck)}>Join room</button>
        {error && <p className="error">{error}</p>}
        <Leaderboard rows={board} />
      </div>
    );
  }

  const isHost = lobby.hostId === socket.id;
  return (
    <div className="lobby">
      <h2>Room {lobby.code}</h2>
      <p className="muted">Kul: {lobby.kul}</p>
      <ul>
        {lobby.players.map((p) => (
          <li key={p.id}>{p.name}: {p.role === 'sky' ? 'Sampati (Sky)' : 'Seeker (Ground)'}</li>
        ))}
      </ul>
      <button onClick={() => socket.emit('role:pick', 'sky')}>Be Sampati</button>
      <button onClick={() => socket.emit('role:pick', 'ground')}>Be a Seeker</button>
      {isHost && <button className="primary" onClick={() => socket.emit('game:start', onAck)}>Start round</button>}
      {error && <p className="error">{error}</p>}
      <Leaderboard rows={board} />
    </div>
  );
}
