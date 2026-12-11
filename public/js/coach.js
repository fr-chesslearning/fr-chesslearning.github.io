// Le coach : explique en français pourquoi un coup est bon ou mauvais
import { Chess } from '../lib/chess.js';

export const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const NAME = { p: 'pion', n: 'cavalier', b: 'fou', r: 'tour', q: 'dame', k: 'roi' };
const LE = { p: 'le pion', n: 'le cavalier', b: 'le fou', r: 'la tour', q: 'la dame', k: 'le roi' };
const UN = { p: 'un pion', n: 'un cavalier', b: 'un fou', r: 'une tour', q: 'la dame', k: 'le roi' };
const TON = { p: 'ton pion', n: 'ton cavalier', b: 'ton fou', r: 'ta tour', q: 'ta dame', k: 'ton roi' };
const MATE = 100000;

export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const frSan = (san) => san.replace(/[NBRQK]/g, (c) => ({ N: 'C', B: 'F', R: 'T', Q: 'D', K: 'R' })[c]);

const opp = (c) => (c === 'w' ? 'b' : 'w');
const parseUci = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

/** score (point de vue du joueur au trait) converti en centipions comparables */
export function cpOf(score) {
  if (score > MATE - 1000) return 20000 - (MATE - score) * 10;
  if (score < -MATE + 1000) return -20000 + (MATE + score) * 10;
  return score;
}
export function mateOf(score) {
  if (score > MATE - 1000) return Math.ceil((MATE - score) / 2);
  if (score < -MATE + 1000) return -Math.ceil((MATE + score) / 2);
  return 0;
}

function allPieces(ch) {
  const res = [];
  ch.board().forEach((row) => row.forEach((p) => p && res.push(p)));
  return res;
}

/** Pièce attaquée et insuffisamment défendue ? */
export function danger(ch, sq) {
  const p = ch.get(sq);
  if (!p || p.type === 'k') return null;
  const attackers = ch.attackers(sq, opp(p.color));
  if (!attackers.length) return null;
  const defenders = ch.attackers(sq, p.color);
  const minAtt = Math.min(...attackers.map((s) => VALUE[ch.get(s).type]));
  if (!defenders.length || minAtt < VALUE[p.type]) return { piece: p, sq, attackers, minAtt, defended: defenders.length > 0 };
  return null;
}

function hangingOf(ch, color) {
  return allPieces(ch).filter((p) => p.color === color).map((p) => danger(ch, p.square)).filter(Boolean)
    .sort((a, b) => VALUE[b.piece.type] - VALUE[a.piece.type]);
}

function chessFrom(fen) {
  return new Chess(fen, { skipValidation: true });
}

/**
 * Analyse "humaine" d'un coup : retourne les idées positives et les dangers.
 * fen = position avant le coup ; uci = coup joué
 */
export function describeMove(fen, uci) {
  const before = chessFrom(fen);
  const me = before.turn();
  let mv;
  try {
    mv = before.move(parseUci(uci));
  } catch {
    return null;
  }
  const after = before; // la position après le coup
  const prev = chessFrom(fen);
  const fullmove = +fen.split(' ')[5] || 1;
  const pros = [], cons = [];
  const piece = mv.piece;

  if (after.isCheckmate()) {
    pros.push({ k: 'mate', t: "c'est échec et mat !" });
    return { san: frSan(mv.san), move: mv, pros, cons };
  }

  // captures
  if (mv.captured) {
    const wasHanging = danger(prev, mv.to);
    const gain = VALUE[mv.captured] - VALUE[piece];
    if (mv.isEnPassant && mv.isEnPassant()) pros.push({ k: 'capture', t: 'capture un pion en passant' });
    else if (wasHanging && !wasHanging.defended) pros.push({ k: 'win', t: `gagne ${UN[mv.captured]} gratuitement (il n'était pas défendu)`, v: VALUE[mv.captured] });
    else if (gain > 0) pros.push({ k: 'win', t: `gagne du matériel : ${UN[mv.captured]} contre ${UN[piece]}`, v: gain });
    else if (gain === 0) pros.push({ k: 'trade', t: `échange ${piece === mv.captured ? 'les ' + NAME[piece] + 's' : 'des pièces de même valeur'}` });
    else pros.push({ k: 'capture', t: `capture ${UN[mv.captured]}` });
  }
  if (mv.promotion) pros.push({ k: 'promo', t: `promeut le pion en ${NAME[mv.promotion]}` });
  if (mv.san.includes('O-O')) pros.push({ k: 'castle', t: 'met le roi à l’abri en roquant et active la tour' });
  if (after.inCheck()) pros.push({ k: 'check', t: 'met le roi adverse en échec' });

  // fourchette / menace
  if (piece !== 'k') {
    const targets = allPieces(after).filter((p) => p.color !== me && after.attackers(p.square, me).includes(mv.to));
    const juicy = targets.filter((p) => p.type === 'k' || VALUE[p.type] > VALUE[piece] || !after.attackers(p.square, opp(me)).length);
    const safeSquare = !danger(after, mv.to);
    if (juicy.length >= 2 && (safeSquare || juicy.some((p) => p.type === 'k'))) {
      pros.push({ k: 'fork', t: `fourchette : ${LE[piece]} attaque à la fois ${juicy.map((p) => `${LE[p.type]} en ${p.square}`).join(' et ')}` });
    } else if (juicy.length === 1 && juicy[0].type !== 'k' && safeSquare) {
      pros.push({ k: 'threat', t: `menace ${LE[juicy[0].type]} adverse en ${juicy[0].square}` });
    }
  }

  // mise à l'abri
  const wasInDanger = danger(prev, mv.from);
  if (wasInDanger && !danger(after, mv.to)) pros.push({ k: 'escape', t: `met ${LE[piece]} à l'abri (il était menacé en ${mv.from})` });

  // protège une autre pièce
  const prevHang = hangingOf(prev, me).filter((h) => h.sq !== mv.from);
  for (const h of prevHang) {
    if (!danger(after, h.sq) && after.get(h.sq)) { pros.push({ k: 'defend', t: `protège ${LE[h.piece.type]} en ${h.sq}` }); break; }
  }

  // principes d'ouverture
  if (fullmove <= 12) {
    const homeRank = me === 'w' ? '1' : '8';
    if ((piece === 'n' || piece === 'b') && mv.from[1] === homeRank) pros.push({ k: 'develop', t: `développe ${LE[piece]} : une pièce de plus prête au combat` });
    if (piece === 'p' && ['d4', 'e4', 'd5', 'e5'].includes(mv.to)) pros.push({ k: 'center', t: 'occupe le centre avec un pion' });
    else if (piece === 'p' && ['c4', 'c5', 'f4', 'f5'].includes(mv.to) && !mv.captured) pros.push({ k: 'center', t: 'lutte pour le contrôle du centre' });
    if (piece === 'q' && fullmove <= 6 && !mv.captured && !after.inCheck()) cons.push({ k: 'queen', t: 'sortir la dame si tôt l’expose aux attaques des pièces adverses' });
    if (piece === 'k' && !mv.san.includes('O-O')) {
      const rights = prev.getCastlingRights(me);
      if (rights.k || rights.q) cons.push({ k: 'king', t: 'déplacer le roi fait perdre le droit de roquer' });
    }
    if (piece === 'n' && (mv.to[0] === 'a' || mv.to[0] === 'h') && !mv.captured) cons.push({ k: 'rim', t: 'un cavalier au bord de l’échiquier contrôle peu de cases' });
    if (piece === 'p' && ['f', 'g'].includes(mv.to[0]) && !mv.captured && fullmove <= 8) {
      const rights = prev.getCastlingRights(me);
      if (rights.k) cons.push({ k: 'weak', t: 'avancer ce pion affaiblit la protection de ton roi' });
    }
  }

  // la pièce jouée est-elle en prise ?
  const d = danger(after, mv.to);
  if (d && piece !== 'k') {
    const net = VALUE[piece] - (mv.captured ? VALUE[mv.captured] : 0);
    if (net > 0) cons.push({ k: 'hang', t: `${LE[piece]} en ${mv.to} peut être capturé${piece === 'r' || piece === 'q' ? 'e' : ''} : ${d.defended ? 'il est attaqué par une pièce de moindre valeur' : "il n'est pas défendu"}`, v: net });
  }
  // laisse une autre pièce sans défense
  const nowHang = hangingOf(after, me).filter((h) => h.sq !== mv.to && !prevHang.some((p) => p.sq === h.sq));
  if (nowHang.length) cons.push({ k: 'leave', t: `laisse ${LE[nowHang[0].piece.type]} en ${nowHang[0].sq} sans protection suffisante`, v: VALUE[nowHang[0].piece.type] });

  return { san: frSan(mv.san), move: mv, pros, cons };
}

function joinIdeas(list, max = 2) {
  const t = list.slice(0, max).map((x) => x.t);
  if (t.length <= 1) return t.join('');
  return t.slice(0, -1).join(', ') + ' et ' + t[t.length - 1];
}

const CATEGORIES = {
  best: { label: 'Excellent !', icon: '★', cls: 'best' },
  good: { label: 'Bon coup', icon: '✓', cls: 'good' },
  ok: { label: 'Coup correct', icon: '•', cls: 'ok' },
  inaccuracy: { label: 'Imprécision', icon: '?!', cls: 'inacc' },
  mistake: { label: 'Erreur', icon: '?', cls: 'mistake' },
  blunder: { label: 'Gaffe !', icon: '??', cls: 'blunder' },
};

/**
 * Juge le coup joué.
 * analysis : résultat engine.analyse sur fenBefore (scores pour le joueur au trait)
 * reply : meilleur coup adverse après le coup joué ({uci, score, mate}) ou null
 */
export function judgeMove(fenBefore, uci, analysis, reply) {
  const list = analysis.moves;
  const best = list[0];
  const played = list.find((m) => m.uci === uci) || best;
  const loss = cpOf(best.score) - cpOf(played.score);
  const desc = describeMove(fenBefore, uci);
  const bestDesc = best.uci !== uci ? describeMove(fenBefore, best.uci) : null;
  let cat;
  if (played.uci === best.uci || loss <= 10) cat = list.length > 1 && cpOf(list[1].score) < cpOf(best.score) - 150 && played.score >= best.score ? 'best' : loss <= 10 ? 'best' : 'good';
  else if (loss <= 40) cat = 'good';
  else if (loss <= 80) cat = 'ok';
  else if (loss <= 160) cat = 'inaccuracy';
  else if (loss <= 350) cat = 'mistake';
  else cat = 'blunder';
  const bestMate = mateOf(best.score), playedMate = mateOf(played.score);
  if (bestMate > 0 && playedMate > 0 && playedMate <= bestMate + 1) cat = 'best';

  const lines = [];
  const proText = desc ? joinIdeas(desc.pros) : '';
  const conText = desc ? joinIdeas(desc.cons, 1) : '';

  if (cat === 'best' || cat === 'good' || cat === 'ok') {
    if (desc && desc.pros.some((p) => p.k === 'mate')) lines.push('Échec et mat, bravo !');
    else if (proText) lines.push(`${desc.san} ${proText}.`);
    else if (cat === 'ok') lines.push(`${desc ? desc.san : 'Ce coup'} est jouable, mais ce n’est pas le plus précis.`);
    else lines.push(`${desc ? desc.san : 'Ce coup'} est un coup solide${cat === 'best' ? ' : c’est ce que le moteur aurait joué' : ''}.`);
    if (playedMate > 0 && !desc.pros.some((p) => p.k === 'mate')) lines.push(`Tu as maintenant un mat forcé en ${playedMate} !`);
    if (cat === 'ok' && bestDesc) lines.push(`Encore mieux : ${bestDesc.san}${bestDesc.pros.length ? ', qui ' + joinIdeas(bestDesc.pros) : ''}.`);
    if (conText && cat !== 'best') lines.push(`Attention toutefois : ${conText}.`);
  } else {
    // pourquoi c'est mauvais
    if (bestMate > 0 && playedMate <= 0) lines.push(`Tu avais un échec et mat en ${bestMate} !`);
    if (reply) {
      const fenAfter = afterFen(fenBefore, uci);
      const rd = describeMove(fenAfter, reply.uci);
      const replyMate = mateOf(reply.score);
      if (replyMate > 0) lines.push(`L'adversaire peut maintenant te mater en ${replyMate} coup${replyMate > 1 ? 's' : ''}, en commençant par ${rd ? rd.san : reply.uci}.`);
      else if (rd && rd.pros.some((p) => p.k === 'win' || p.k === 'fork' || p.k === 'capture')) {
        const ideas = rd.pros.filter((p) => ['win', 'fork', 'capture', 'check', 'threat'].includes(p.k));
        lines.push(`L'adversaire peut répondre ${rd.san}, qui ${joinIdeas(ideas)}.`);
      } else if (conText) lines.push(`Problème : ce coup ${conText}.`);
      else if (rd) lines.push(`L'adversaire répond alors ${rd.san} et prend l'avantage.`);
    } else if (conText) lines.push(`Problème : ce coup ${conText}.`);
    if (bestDesc) {
      const why = bestDesc.pros.length ? `, qui ${joinIdeas(bestDesc.pros)}` : '';
      lines.push(`Le meilleur coup était ${bestDesc.san}${why}.`);
    }
  }
  return { cat, ...CATEGORIES[cat], lines, loss, bestUci: best.uci, bestSan: bestDesc ? bestDesc.san : desc && desc.san };
}

export function afterFen(fen, uci) {
  const c = chessFrom(fen);
  c.move(parseUci(uci));
  return c.fen();
}

export function sanOf(fen, uci) {
  try {
    const c = chessFrom(fen);
    return frSan(c.move(parseUci(uci)).san);
  } catch {
    return uci;
  }
}

/** Si c'était à l'adversaire de jouer, aurait-il un mat en 1 ? */
export function mateThreat(fen) {
  const parts = fen.split(' ');
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-';
  let ch;
  try { ch = chessFrom(parts.join(' ')); } catch { return null; }
  if (ch.inCheck()) return null;
  for (const m of ch.moves({ verbose: true })) {
    ch.move(m);
    const mate = ch.isCheckmate();
    ch.undo();
    if (mate) return frSan(m.san);
  }
  return null;
}

/** Conseil avant de jouer, à partir de l'analyse de la position */
export function adviseBefore(fen, analysis) {
  const ch = chessFrom(fen);
  const me = ch.turn();
  const tips = [];
  const best = analysis.moves[0];
  if (!best) return tips;
  const bestMate = mateOf(best.score);
  const fullmove = +fen.split(' ')[5] || 1;

  if (ch.inCheck()) tips.push({ k: 'check', t: 'Tu es en échec ! Il faut protéger ton roi : le déplacer, bloquer l’échec ou capturer la pièce qui attaque.' });
  if (bestMate > 0) tips.push({ k: 'mate', t: `Il y a un échec et mat en ${bestMate} à trouver ! Regarde d’abord les échecs, puis les captures.` });
  else if (!ch.inCheck()) {
    const threat = mateThreat(fen);
    if (threat) tips.push({ k: 'threat', t: `Danger ! L’adversaire menace de te mater avec ${threat}. Trouve un coup qui l’en empêche.` });
  }

  const mine = hangingOf(ch, me);
  if (mine.length) {
    const h = mine[0];
    const by = ch.get(h.attackers.sort((a, b) => VALUE[ch.get(a).type] - VALUE[ch.get(b).type])[0]);
    tips.push({ k: 'danger', t: `Attention : ${TON[h.piece.type]} en ${h.sq} est attaqué${h.piece.type === 'r' || h.piece.type === 'q' ? 'e' : ''} par ${UN[by.type]}${h.defended ? ' de moindre valeur' : ' et n’est pas défendu'}.` });
  }
  const theirs = hangingOf(ch, opp(me));
  if (theirs.length && bestMate <= 0) {
    const h = theirs[0];
    tips.push({ k: 'target', t: `${cap(LE[h.piece.type])} adverse en ${h.sq} est mal protégé${h.piece.type === 'r' || h.piece.type === 'q' ? 'e' : ''} : peux-tu en profiter ?` });
  }
  if (!tips.length || (tips.length === 1 && tips[0].k === 'check')) {
    const bd = describeMove(fen, best.uci);
    const kinds = bd ? bd.pros.map((p) => p.k) : [];
    if (kinds.includes('fork')) tips.push({ k: 'idea', t: 'Une fourchette est possible : cherche une pièce qui peut attaquer deux cibles à la fois.' });
    else if (kinds.includes('win')) tips.push({ k: 'idea', t: 'Il y a du matériel à gagner : vérifie quelles pièces adverses sont mal défendues.' });
    else if (fullmove <= 10) {
      const rights = ch.getCastlingRights(me);
      const undeveloped = allPieces(ch).filter((p) => p.color === me && (p.type === 'n' || p.type === 'b') && p.square[1] === (me === 'w' ? '1' : '8')).length;
      if (undeveloped >= 2) tips.push({ k: 'open', t: 'Principes d’ouverture : contrôle le centre (e4, d4, e5, d5) et développe tes cavaliers et tes fous.' });
      else if (rights.k || rights.q) tips.push({ k: 'open', t: 'Tes pièces sortent bien. Pense à roquer pour mettre ton roi en sécurité.' });
      else tips.push({ k: 'open', t: 'Connecte tes tours et cherche à placer tes pièces sur des cases actives.' });
    } else if (kinds.includes('check')) tips.push({ k: 'idea', t: 'Un échec pourrait mettre l’adversaire en difficulté.' });
    else if (kinds.includes('threat')) tips.push({ k: 'idea', t: 'Cherche un coup qui crée une menace sur une pièce adverse.' });
    else tips.push({ k: 'idea', t: 'Pas de danger immédiat : améliore ta pièce la moins active, et vérifie toujours ce que menace l’adversaire.' });
  }
  return tips;
}

/** Commentaire neutre du coup de l'ordinateur */
export function describeOpponent(fen, uci) {
  const d = describeMove(fen, uci);
  if (!d) return '';
  const ideas = d.pros.filter((p) => ['mate', 'win', 'fork', 'check', 'threat', 'capture', 'trade', 'castle', 'promo', 'develop', 'center'].includes(p.k));
  if (!ideas.length) return `L'ordinateur a joué ${d.san}.`;
  return `L'ordinateur a joué ${d.san} : il ${joinIdeas(ideas).replace(/^met le roi adverse/, 'met ton roi').replace(/adverse/g, '')}.`;
}

/** évaluation lisible (point de vue des blancs) */
export function evalText(scoreWhite) {
  const m = mateOf(scoreWhite);
  if (m) return (m > 0 ? '#' : '#-') + Math.abs(m);
  const v = scoreWhite / 100;
  return (v > 0 ? '+' : '') + v.toFixed(1);
}
