export default function Leaderboard({ rows }) {
  if (!rows?.length) return null;
  return (
    <div className="board">
      <h3>Kul leaderboard</h3>
      <ol>
        {rows.map((r, i) => (
          <li key={i}><span>{r.kul}</span><span>{r.feathers}/{r.total} home · {r.score}</span></li>
        ))}
      </ol>
    </div>
  );
}
