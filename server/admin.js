// /admin: every player, ranked by points, with the breakdown. Signed in with the browser's own login box
// (HTTP Basic auth): user ADMIN_USER (default "admin"), password ADMIN_PASSWORD. No password set → no page.
import { createHash, timingSafeEqual } from 'node:crypto';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`); // names are typed by players
const same = (a, b) => timingSafeEqual(createHash('sha256').update(String(a)).digest(), createHash('sha256').update(String(b)).digest());
export const total = (s) => s.companionPoints + s.arrivalPoints + s.timePoints + s.quizPoints + s.bonusPoints;

export function adminRoute(stats, rooms, hillCount) {
  return (req, res) => {
    const password = process.env.ADMIN_PASSWORD, user = process.env.ADMIN_USER || 'admin';
    if (!password) return res.status(404).send('Not found');
    const [u = '', p = ''] = Buffer.from((req.headers.authorization || '').replace(/^Basic /, ''), 'base64').toString().split(/:(.*)/s);
    if (!same(u, user) || !same(p, password)) {
      return res.set('WWW-Authenticate', 'Basic realm="Hill Trek admin", charset="UTF-8"').status(401).send('Sign in to see the admin page.');
    }
    res.set('Cache-Control', 'no-store').send(page(stats, rooms, hillCount));
  };
}

function page(stats, rooms, hillCount) {
  const rows = [...stats].map(([uid, s]) => ({ uid, ...s, total: total(s) })).sort((a, b) => b.total - a.total);
  const when = (t) => (t ? new Date(t).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '');
  const live = [...rooms.values()].map((r) => `<li><b>${esc(r.code)}</b> · ${esc(r.kul)} · ${r.phase === 'playing' ? `climbing hill ${r.hill + 1}` : 'in the room'}
    · ${Object.values(r.players).map((p) => `${esc(p.name)} <small>(${esc(p.uid)})</small>`).join(', ')}</li>`).join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Hill Trek admin</title><style>
body { margin: 0; padding: 28px; background: #060a1a; color: #e8ecf8; font: 15px/1.5 system-ui, sans-serif; }
h1 { margin: 0 0 4px; color: #f2c46d; } h2 { margin: 28px 0 8px; color: #f2c46d; font-size: 18px; }
.muted, small { color: #9aa3c2; } table { border-collapse: collapse; width: 100%; }
th, td { padding: 7px 10px; border-bottom: 1px solid #26304f; text-align: right; white-space: nowrap; }
th:nth-child(-n+3), td:nth-child(-n+3) { text-align: left; } th { color: #9aa3c2; font-weight: 600; position: sticky; top: 0; background: #060a1a; }
td.total { color: #f2c46d; font-weight: 700; } tr:hover td { background: #0e1530; } .wrap { overflow-x: auto; }
</style></head><body>
<h1>Hill Trek admin</h1>
<p class="muted">${rows.length} players · as of ${when(Date.now())}. Hill and group-bonus points are the group's, credited to every player in it; quiz points are the player's own right answers.</p>
<h2>Players</h2><div class="wrap"><table>
<thead><tr><th>#</th><th>Player</th><th>Kul</th><th>Total</th><th>Companions</th><th>Arrivals</th><th>Time</th><th>Quiz</th><th>Group bonus</th>
<th>Right answers</th><th>Hills climbed</th><th>Furthest hill</th><th>Last seen</th></tr></thead><tbody>
${rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.name)} <small>${esc(r.uid)}</small></td><td>${esc(r.kul)}</td><td class="total">${r.total}</td>
<td>${r.companionPoints}</td><td>${r.arrivalPoints}</td><td>${r.timePoints}</td><td>${r.quizPoints}</td><td>${r.bonusPoints}</td>
<td>${r.rightAnswers} of ${r.answers}</td><td>${r.hillsClimbed} of ${r.hillsPlayed}</td><td>${Math.min(r.unlocked + 1, hillCount)} of ${hillCount}</td><td>${when(r.lastSeen)}</td></tr>`).join('')}
</tbody></table></div>
<h2>Rooms open now</h2>${live ? `<ul>${live}</ul>` : '<p class="muted">None.</p>'}
</body></html>`;
}
