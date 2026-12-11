import { Chess } from 'chess.js';
import { Engine, mateIn } from '../public/js/engine.js';
import { PUZZLES } from '../public/js/puzzles.js';
const e = new Engine();
let bad = 0;
for (const p of PUZZLES) {
  const errs = [];
  let g;
  try { g = new Chess(p.fen); } catch (x) { console.log('FEN INVALID', p.id, x.message); bad++; continue; }
  for (const u of p.moves) {
    try { g.move({ from: u.slice(0,2), to: u.slice(2,4), promotion: u[4] }); } catch { errs.push('illegal ' + u); break; }
  }
  e.load(p.fen);
  const a = e.analyseAll({ maxDepth: p.goal === 'mate' ? p.n * 2 : 5, timeMs: 6000 });
  const top = a.moves.slice(0, 3).map(m => `${m.uci}:${mateIn(m.score) ? '#'+mateIn(m.score) : m.score}`).join(' ');
  if (p.goal === 'mate') {
    if (!g.isCheckmate()) errs.push('final not mate');
    if (p.moves.length !== p.n * 2 - 1) errs.push('length mismatch');
    const mates = a.moves.filter(m => mateIn(m.score) > 0 && mateIn(m.score) <= p.n);
    if (!mates.length) errs.push('no forced mate in ' + p.n);
    if (!mates.some(m => m.uci === p.moves[0])) errs.push('first move not mating');
    if (mates.length > 1 && p.n > 1) errs.push('multiple: ' + mates.map(m=>m.uci).join(','));
  } else {
    if (a.moves[0].uci !== p.moves[0]) errs.push('engine prefers ' + a.moves[0].uci);
    if (a.moves[1] && a.moves[0].score - a.moves[1].score < 100) errs.push('not unique (gap ' + (a.moves[0].score - a.moves[1].score) + ')');
  }
  console.log(errs.length ? 'FAIL' : 'ok  ', p.id.padEnd(22), 'd' + a.depth, top, errs.join('; '));
  if (errs.length) bad++;
}
console.log(bad ? bad + ' problem(s)' : 'all good');
