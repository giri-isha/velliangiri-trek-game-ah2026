import { useEffect, useState } from 'react';
import { socket } from './socket';
import Story from './Story';
import Lobby from './Lobby';
import Game from './Game';
import { assetsReady } from './assets';

export default function App() {
  const [story, setStory] = useState(true);
  const [lobby, setLobby] = useState(null);
  const [game, setGame] = useState(null);
  const [result, setResult] = useState(null);
  const [board, setBoard] = useState([]);
  const [ready, setReady] = useState(false); // the hill's textures and models

  useEffect(() => { assetsReady.then(() => setReady(true), () => setReady('failed')); }, []);
  useEffect(() => {
    const onState = (s) => setLobby(s);
    // The same hill again after a dropped connection: carry on where you were, not from the start
    const onStart = (g) => setGame((cur) => { if (cur?.map.seed === g.map.seed) return cur; setResult(null); return g; });
    const onOver = (r) => setResult(r);
    const onQuiz = (q) => setResult((r) => r && { ...r, ...q }); // a right answer raised the Kul's score
    socket.on('room:state', onState);
    socket.on('game:start', onStart);
    socket.on('game:over', onOver);
    socket.on('quiz:score', onQuiz);
    socket.on('leaderboard', setBoard);
    socket.emit('leaderboard:get', setBoard);
    return () => {
      socket.off('room:state', onState);
      socket.off('game:start', onStart);
      socket.off('game:over', onOver);
      socket.off('quiz:score', onQuiz);
      socket.off('leaderboard', setBoard);
    };
  }, []);

  if (game && ready !== true) {
    return <div className="loading">{ready ? 'The hill could not be loaded. Refresh the page to try again.' : 'Lighting the lamps…'}</div>;
  }
  if (game) {
    return <Game game={game} isHost={lobby?.hostId === socket.id} kul={lobby?.kul} result={result} board={board}
      onExit={() => { setGame(null); setResult(null); }} />;
  }
  if (story) return <Story onDone={() => setStory(false)} />;
  return <Lobby lobby={lobby} board={board} onStory={() => setStory(true)} />;
}
