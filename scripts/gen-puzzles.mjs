// Génère des problèmes à partir de parties moteur contre moteur (mats en 2/3 uniques, tactiques)
import { Chess } from 'chess.js';
import { Engine, mateIn } from '../public/js/engine.js';
const e = new Engine();
const out = { mate2: [], mate3: [], win: [] };
const want = { mate2: +process.argv[2] || 6, mate3: +process.argv[3] || 6, win: +process.argv[4] || 6 };
const seen = new Set();
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const deadline = Date.now() + (+process.argv[5] || 240) * 1000;

function analyse(fen, d, t) { e.load(fen); return e.analyseAll({ maxDepth: d, timeMs: t }); }
function best(fen, t = 800) { e.load(fen); return e.bestMove({ timeMs: t }); }

function mateLine(fen, n) {
  const g = new Chess(fen); const line = [];
  for (let i = 0; i < 2 * n - 1; i++) {
    const b = best(g.fen(), 1500);
    if (!b) return null;
    g.move({ from: b.uci.slice(0,2), to: b.uci.slice(2,4), promotion: b.uci[4] });
    line.push(b.uci);
    if (g.isCheckmate()) break;
  }
  return g.isCheckmate() ? line : null;
}

while (Date.now() < deadline && (out.mate2.length < want.mate2 || out.mate3.length < want.mate3 || out.win.length < want.win)) {
  const g = new Chess();
  for (let ply = 0; ply < 140 && !g.isGameOver(); ply++) {
    const fen = g.fen();
    if (ply >= 16 && !seen.has(fen.split(' ')[0])) {
      seen.add(fen.split(' ')[0]);
      const quick = best(fen, 150);
      const m = mateIn(quick.score);
      if (m === 2 || m === 3) {
        const key = m === 2 ? 'mate2' : 'mate3';
        if (out[key].length < want[key]) {
          const a = analyse(fen, 2 * m, 4000);
          const mates = a.moves.filter((x) => mateIn(x.score) > 0 && mateIn(x.score) <= m);
          const material = g.board().flat().filter(Boolean).length;
          if (mates.length === 1 && a.depth >= 2 * m && material >= 10) {
            const line = mateLine(fen, m);
            if (line && line.length === 2 * m - 1 && line[0] === mates[0].uci) { out[key].push({ fen, moves: line, n: m }); console.error(key, fen, line.join(' ')); }
          }
        }
      } else if (!m && out.win.length < want.win && Math.abs(quick.score) < 900) {
        e.load(fen); const stat = e.quiesce(-1e6, 1e6, 0);
        const a = analyse(fen, 4, 1500);
        const [b1, b2] = a.moves;
        if (b1 && b2 && b1.score >= 250 && b1.score - b2.score >= 250 && b1.score - stat >= 250 && Math.abs(stat) < 150) {
          const g2 = new Chess(fen);
          g2.move({ from: b1.uci.slice(0,2), to: b1.uci.slice(2,4), promotion: b1.uci[4] });
          const capFirst = g2.history({ verbose: true })[0].captured;
          const r = best(g2.fen(), 1000);
          if (r && !g2.isGameOver()) {
            g2.move({ from: r.uci.slice(0,2), to: r.uci.slice(2,4), promotion: r.uci[4] });
            if (!g2.isGameOver()) {
              const a2 = analyse(g2.fen(), 4, 1500);
              if (a2.moves.length > 1 && a2.moves[0].score - a2.moves[1].score >= 200 && !capFirst) {
                out.win.push({ fen, moves: [b1.uci, r.uci, a2.moves[0].uci], gain: b1.score - stat });
                console.error('win', fen, b1.uci, r.uci, a2.moves[0].uci, b1.score - stat);
              }
            }
          }
        }
      }
    }
    // coup "humain" : un peu aléatoire
    e.load(g.fen());
    let uci;
    if (ply < 6) { const a = e.analyseAll({ maxDepth: 2, timeMs: 100 }); uci = pick(a.moves.filter((x) => x.score >= a.moves[0].score - 40)).uci; }
    else { const a = e.analyseAll({ maxDepth: 2, timeMs: 150 }); const mg = Math.random() < 0.2 ? 200 : 50; uci = pick(a.moves.filter((x) => x.score >= a.moves[0].score - mg)).uci; }
    g.move({ from: uci.slice(0,2), to: uci.slice(2,4), promotion: uci[4] });
  }
}
console.log(JSON.stringify(out, null, 1));
