import { Engine } from '../public/js/engine.js';
const tests = [
 ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 4, 197281],
 ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3, 97862],
 ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 5, 674624],
 ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 4, 422333],
 ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3, 62379],
];
const e = new Engine();
for (const [fen, d, exp] of tests) { e.load(fen); const t=Date.now(); const n = e.perft(d); console.log(n===exp?'OK ':'FAIL', n, exp, Date.now()-t+'ms'); }
e.load('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
let r = e.bestMove({timeMs: 2000}); console.log('start', r);
e.load('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1'); console.log('mate1', e.bestMove({timeMs:1000}));
e.load('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 4 4'); console.log('scholar', e.bestMove({timeMs:1000}).uci);
e.load('8/8/8/4k3/8/8/8/4K2Q w - - 0 1'); console.log('KQK', e.bestMove({timeMs:1500}));
e.load('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3'); console.log(e.analyseAll({maxDepth:4,timeMs:1500}).moves.slice(0,5));
