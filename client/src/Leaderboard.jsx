export default function Leaderboard({ rows }) {
  if (!rows?.length) return null;
  return (
    <div className="board">
      <h2>Kul leaderboard</h2>
      <ol>
        {rows.slice(0, 5).map((r, i) => (
          <li key={i}>
            <span className="board-kul">{r.kul}</span>
            <span className="board-note">{r.chapter}, {r.feathers} of {r.total} companions</span>
            <span className="board-score">{r.score}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
