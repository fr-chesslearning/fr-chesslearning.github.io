// Web Worker : exécute les calculs du moteur sans bloquer l'interface
import { Engine, mateIn } from './engine.js';

const engine = new Engine();

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

// Choix du coup selon le niveau de l'ordinateur
function play(level, ply) {
  const legal = engine.legalMoves();
  if (!legal.length) return null;
  switch (level) {
    case 'facile': {
      if (Math.random() < 0.3) return { uci: Engine.uci(pickRandom(legal)) };
      const a = engine.analyseAll({ maxDepth: 1, timeMs: 300 });
      const best = a.moves[0].score;
      return { uci: pickRandom(a.moves.filter((m) => m.score >= best - 220)).uci };
    }
    case 'moyen': {
      const a = engine.analyseAll({ maxDepth: 2, timeMs: 600 });
      const best = a.moves[0].score;
      const margin = Math.random() < 0.15 ? 160 : 45;
      return { uci: pickRandom(a.moves.filter((m) => m.score >= best - margin)).uci };
    }
    case 'difficile': {
      if (ply < 6) {
        const a = engine.analyseAll({ maxDepth: 3, timeMs: 700 });
        const best = a.moves[0].score;
        return { uci: pickRandom(a.moves.filter((m) => m.score >= best - 20)).uci };
      }
      return engine.bestMove({ maxDepth: 4, timeMs: 1200 });
    }
    default: { // expert
      if (ply < 4) {
        const a = engine.analyseAll({ maxDepth: 4, timeMs: 1200 });
        const best = a.moves[0].score;
        return { uci: pickRandom(a.moves.filter((m) => m.score >= best - 12)).uci };
      }
      return engine.bestMove({ maxDepth: 64, timeMs: 2500 });
    }
  }
}

self.onmessage = ({ data }) => {
  const { id, cmd, fen, history, opts = {} } = data;
  let res = null;
  try {
    engine.load(fen);
    engine.setHistory(history);
    if (cmd === 'play') res = play(opts.level, opts.ply || 0);
    else if (cmd === 'best') {
      res = engine.bestMove(opts);
      if (res) res.mate = mateIn(res.score);
    } else if (cmd === 'analyse') {
      res = engine.analyseAll(opts);
      for (const m of res.moves) m.mate = mateIn(m.score);
    }
    self.postMessage({ id, res });
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message || err) });
  }
};
