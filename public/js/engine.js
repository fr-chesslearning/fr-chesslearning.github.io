// Moteur d'échecs autonome (plateau 10x12, alpha-bêta, quiescence, table de transposition).
// Utilisé dans un Web Worker pour l'ordinateur, le coach et les problèmes.

export const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
export const WHITE = 0, BLACK = 8;
const OFF = 7;
export const MATE = 100000;
const INF = 1000000;

const F_EP = 1, F_CASTLE = 2, F_DOUBLE = 4;

const N_OFF = [-21, -19, -12, -8, 8, 12, 19, 21];
const B_OFF = [-11, -9, 9, 11];
const R_OFF = [-10, -1, 1, 10];
const Q_OFF = [-11, -10, -9, -1, 1, 9, 10, 11];

const VAL = [0, 100, 320, 330, 500, 900, 0];

// tables de position (vue des blancs, rangée 8 en premier)
const PST = {
  1: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  2: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  3: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  4: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  5: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  6: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
};
const KING_EG = [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50];
const PASSED = [0, 120, 80, 50, 30, 15, 10, 0]; // par rangée (0 = 8e rangée vue des blancs)

// conversion case 10x12 <-> index 0..63
const SQ64 = new Int8Array(120).fill(-1);
const SQ120 = new Int8Array(64);
for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
  const s = 21 + f + 10 * r;
  SQ64[s] = r * 8 + f;
  SQ120[r * 8 + f] = s;
}

export function sqName(s) {
  const i = SQ64[s];
  return 'abcdefgh'[i & 7] + (8 - (i >> 3));
}
export function sqFromName(n) {
  const f = n.charCodeAt(0) - 97, r = 8 - (n.charCodeAt(1) - 48);
  return 21 + f + 10 * r;
}

// Zobrist (deux clés 32 bits)
let seed = 0x9e3779b9;
function rnd() {
  seed ^= seed << 13; seed >>>= 0;
  seed ^= seed >>> 17;
  seed ^= seed << 5; seed >>>= 0;
  return seed | 0;
}
const ZP_LO = new Int32Array(16 * 120), ZP_HI = new Int32Array(16 * 120);
for (let i = 0; i < 16 * 120; i++) { ZP_LO[i] = rnd(); ZP_HI[i] = rnd(); }
const ZC_LO = new Int32Array(16), ZC_HI = new Int32Array(16);
for (let i = 0; i < 16; i++) { ZC_LO[i] = rnd(); ZC_HI[i] = rnd(); }
const ZE_LO = new Int32Array(120), ZE_HI = new Int32Array(120);
for (let i = 0; i < 120; i++) { ZE_LO[i] = rnd(); ZE_HI[i] = rnd(); }
const ZS_LO = rnd(), ZS_HI = rnd();

const CASTLE_MASK = new Uint8Array(120).fill(15);
CASTLE_MASK[95] = 15 & ~3; // e1
CASTLE_MASK[98] = 15 & ~1; // h1
CASTLE_MASK[91] = 15 & ~2; // a1
CASTLE_MASK[25] = 15 & ~12; // e8
CASTLE_MASK[28] = 15 & ~4; // h8
CASTLE_MASK[21] = 15 & ~8; // a8

const MAX_PLY = 128;
const TT_SIZE = 1 << 18;
const TT_MASK = TT_SIZE - 1;

export class Engine {
  constructor() {
    this.board = new Int8Array(120);
    this.kingSq = [0, 0];
    this.undo = [];
    this.ttHi = new Int32Array(TT_SIZE);
    this.ttMove = new Int32Array(TT_SIZE);
    this.ttScore = new Int32Array(TT_SIZE);
    this.ttDepth = new Int8Array(TT_SIZE);
    this.ttFlag = new Int8Array(TT_SIZE);
    this.killers = new Int32Array(MAX_PLY * 2);
    this.historyTable = new Int32Array(16 * 120);
    this.moveBuf = [];
    for (let i = 0; i < MAX_PLY + 8; i++) this.moveBuf.push({ moves: new Int32Array(256), scores: new Int32Array(256) });
    this.repLo = [];
    this.repHi = [];
    this.load('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  }

  load(fen) {
    const b = this.board;
    b.fill(OFF);
    for (let i = 0; i < 64; i++) b[SQ120[i]] = 0;
    const [pos, side, castle, ep, half] = fen.trim().split(/\s+/);
    let r = 0, f = 0;
    for (const ch of pos) {
      if (ch === '/') { r++; f = 0; continue; }
      if (ch >= '1' && ch <= '8') { f += +ch; continue; }
      const lower = ch.toLowerCase();
      const t = { p: PAWN, n: KNIGHT, b: BISHOP, r: ROOK, q: QUEEN, k: KING }[lower];
      const c = ch === lower ? BLACK : WHITE;
      const s = 21 + f + 10 * r;
      b[s] = t | c;
      if (t === KING) this.kingSq[c ? 1 : 0] = s;
      f++;
    }
    this.side = side === 'b' ? BLACK : WHITE;
    this.castling = 0;
    if (castle && castle !== '-') {
      if (castle.includes('K')) this.castling |= 1;
      if (castle.includes('Q')) this.castling |= 2;
      if (castle.includes('k')) this.castling |= 4;
      if (castle.includes('q')) this.castling |= 8;
    }
    this.ep = ep && ep !== '-' ? sqFromName(ep) : 0;
    this.half = half ? parseInt(half, 10) || 0 : 0;
    this.undo.length = 0;
    this.computeHash();
    this.repLo = [];
    this.repHi = [];
  }

  computeHash() {
    let lo = 0, hi = 0;
    for (let s = 21; s <= 98; s++) {
      const p = this.board[s];
      if (p && p !== OFF) { lo ^= ZP_LO[p * 120 + s]; hi ^= ZP_HI[p * 120 + s]; }
    }
    if (this.side) { lo ^= ZS_LO; hi ^= ZS_HI; }
    lo ^= ZC_LO[this.castling]; hi ^= ZC_HI[this.castling];
    if (this.ep) { lo ^= ZE_LO[this.ep]; hi ^= ZE_HI[this.ep]; }
    this.hashLo = lo; this.hashHi = hi;
  }

  /** positions précédentes de la partie (pour la répétition) */
  setHistory(fens) {
    const lo = [], hi = [];
    for (const f of fens || []) {
      const e = new Engine.Lite();
      e.load(f);
      lo.push(e.hashLo); hi.push(e.hashHi);
    }
    this.repLo = lo; this.repHi = hi;
  }

  attacked(s, by) {
    const b = this.board;
    // pions
    if (by === WHITE) {
      if (b[s + 9] === (PAWN | WHITE) || b[s + 11] === (PAWN | WHITE)) return true;
    } else {
      if (b[s - 9] === (PAWN | BLACK) || b[s - 11] === (PAWN | BLACK)) return true;
    }
    const kn = KNIGHT | by, kg = KING | by, bi = BISHOP | by, ro = ROOK | by, qu = QUEEN | by;
    for (let i = 0; i < 8; i++) {
      if (b[s + N_OFF[i]] === kn) return true;
      if (b[s + Q_OFF[i]] === kg) return true;
    }
    for (let i = 0; i < 4; i++) {
      let d = B_OFF[i], t = s + d;
      while (b[t] === 0) t += d;
      if (b[t] === bi || b[t] === qu) return true;
      d = R_OFF[i]; t = s + d;
      while (b[t] === 0) t += d;
      if (b[t] === ro || b[t] === qu) return true;
    }
    return false;
  }

  inCheck(side = this.side) {
    return this.attacked(this.kingSq[side ? 1 : 0], side ^ 8);
  }

  /** génère les coups pseudo-légaux dans buf, retourne le nombre */
  gen(buf, capturesOnly) {
    const b = this.board, side = this.side, enemy = side ^ 8;
    let n = 0;
    const add = (from, to, flags, promo) => { buf[n++] = from | (to << 7) | (promo << 14) | (flags << 18); };
    for (let s = 21; s <= 98; s++) {
      const p = b[s];
      if (!p || p === OFF || (p & 8) !== side) continue;
      const t = p & 7;
      if (t === PAWN) {
        const dir = side ? 10 : -10;
        const promoRow = side ? (s >= 81 && s <= 88) : (s >= 31 && s <= 38);
        const startRow = side ? (s >= 31 && s <= 38) : (s >= 81 && s <= 88);
        const one = s + dir;
        if (b[one] === 0) {
          if (promoRow) { add(s, one, 0, QUEEN); if (!capturesOnly) { add(s, one, 0, KNIGHT); add(s, one, 0, ROOK); add(s, one, 0, BISHOP); } }
          else if (!capturesOnly) {
            add(s, one, 0, 0);
            if (startRow && b[one + dir] === 0) add(s, one + dir, F_DOUBLE, 0);
          }
        }
        for (const c of [one - 1, one + 1]) {
          const q = b[c];
          if (q && q !== OFF && (q & 8) === enemy) {
            if (promoRow) { add(s, c, 0, QUEEN); add(s, c, 0, KNIGHT); add(s, c, 0, ROOK); add(s, c, 0, BISHOP); }
            else add(s, c, 0, 0);
          } else if (c === this.ep && this.ep) add(s, c, F_EP, 0);
        }
      } else if (t === KNIGHT || t === KING) {
        const offs = t === KNIGHT ? N_OFF : Q_OFF;
        for (let i = 0; i < 8; i++) {
          const to = s + offs[i], q = b[to];
          if (q === OFF) continue;
          if (q === 0) { if (!capturesOnly) add(s, to, 0, 0); }
          else if ((q & 8) === enemy) add(s, to, 0, 0);
        }
        if (t === KING && !capturesOnly) {
          if (side === WHITE && s === 95) {
            if ((this.castling & 1) && b[96] === 0 && b[97] === 0 && b[98] === (ROOK | WHITE) && !this.attacked(95, BLACK) && !this.attacked(96, BLACK)) add(95, 97, F_CASTLE, 0);
            if ((this.castling & 2) && b[94] === 0 && b[93] === 0 && b[92] === 0 && b[91] === (ROOK | WHITE) && !this.attacked(95, BLACK) && !this.attacked(94, BLACK)) add(95, 93, F_CASTLE, 0);
          } else if (side === BLACK && s === 25) {
            if ((this.castling & 4) && b[26] === 0 && b[27] === 0 && b[28] === (ROOK | BLACK) && !this.attacked(25, WHITE) && !this.attacked(26, WHITE)) add(25, 27, F_CASTLE, 0);
            if ((this.castling & 8) && b[24] === 0 && b[23] === 0 && b[22] === 0 && b[21] === (ROOK | BLACK) && !this.attacked(25, WHITE) && !this.attacked(24, WHITE)) add(25, 23, F_CASTLE, 0);
          }
        }
      } else {
        const offs = t === BISHOP ? B_OFF : t === ROOK ? R_OFF : Q_OFF;
        for (let i = 0; i < offs.length; i++) {
          const d = offs[i];
          let to = s + d;
          while (true) {
            const q = b[to];
            if (q === OFF) break;
            if (q === 0) { if (!capturesOnly) add(s, to, 0, 0); }
            else { if ((q & 8) === enemy) add(s, to, 0, 0); break; }
            to += d;
          }
        }
      }
    }
    return n;
  }

  make(m) {
    const b = this.board;
    const from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7, flags = m >> 18;
    const side = this.side;
    const piece = b[from];
    let cap = b[to], capSq = to;
    if (flags & F_EP) { capSq = side ? to - 10 : to + 10; cap = b[capSq]; }
    this.undo.push(m, cap, this.castling, this.ep, this.half, this.hashLo, this.hashHi);
    let lo = this.hashLo, hi = this.hashHi;
    lo ^= ZC_LO[this.castling]; hi ^= ZC_HI[this.castling];
    if (this.ep) { lo ^= ZE_LO[this.ep]; hi ^= ZE_HI[this.ep]; }
    if (cap) { b[capSq] = 0; lo ^= ZP_LO[cap * 120 + capSq]; hi ^= ZP_HI[cap * 120 + capSq]; }
    const np = promo ? (promo | side) : piece;
    b[from] = 0; lo ^= ZP_LO[piece * 120 + from]; hi ^= ZP_HI[piece * 120 + from];
    b[to] = np; lo ^= ZP_LO[np * 120 + to]; hi ^= ZP_HI[np * 120 + to];
    if (flags & F_CASTLE) {
      const rf = to > from ? to + 1 : to - 2, rt = to > from ? to - 1 : to + 1, r = ROOK | side;
      b[rf] = 0; b[rt] = r;
      lo ^= ZP_LO[r * 120 + rf] ^ ZP_LO[r * 120 + rt]; hi ^= ZP_HI[r * 120 + rf] ^ ZP_HI[r * 120 + rt];
    }
    if ((piece & 7) === KING) this.kingSq[side ? 1 : 0] = to;
    this.castling &= CASTLE_MASK[from] & CASTLE_MASK[to];
    lo ^= ZC_LO[this.castling]; hi ^= ZC_HI[this.castling];
    this.ep = flags & F_DOUBLE ? (from + to) >> 1 : 0;
    if (this.ep) { lo ^= ZE_LO[this.ep]; hi ^= ZE_HI[this.ep]; }
    this.half = (piece & 7) === PAWN || cap ? 0 : this.half + 1;
    this.side ^= 8; lo ^= ZS_LO; hi ^= ZS_HI;
    this.hashLo = lo; this.hashHi = hi;
    if (this.attacked(this.kingSq[side ? 1 : 0], this.side)) { this.unmake(); return false; }
    return true;
  }

  unmake() {
    const u = this.undo, b = this.board;
    const hashHi = u.pop(), hashLo = u.pop(), half = u.pop(), ep = u.pop(), castling = u.pop(), cap = u.pop(), m = u.pop();
    const from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7, flags = m >> 18;
    this.side ^= 8;
    const side = this.side;
    const piece = promo ? (PAWN | side) : b[to];
    b[from] = piece;
    b[to] = 0;
    if (flags & F_EP) b[side ? to - 10 : to + 10] = cap;
    else b[to] = cap;
    if (flags & F_CASTLE) {
      const rf = to > from ? to + 1 : to - 2, rt = to > from ? to - 1 : to + 1;
      b[rf] = ROOK | side; b[rt] = 0;
    }
    if ((piece & 7) === KING) this.kingSq[side ? 1 : 0] = from;
    this.castling = castling; this.ep = ep; this.half = half; this.hashLo = hashLo; this.hashHi = hashHi;
  }

  makeNull() {
    this.undo.push(0, 0, this.castling, this.ep, this.half, this.hashLo, this.hashHi);
    if (this.ep) { this.hashLo ^= ZE_LO[this.ep]; this.hashHi ^= ZE_HI[this.ep]; }
    this.ep = 0;
    this.side ^= 8; this.hashLo ^= ZS_LO; this.hashHi ^= ZS_HI;
  }
  unmakeNull() {
    const u = this.undo;
    this.hashHi = u.pop(); this.hashLo = u.pop(); this.half = u.pop(); this.ep = u.pop(); this.castling = u.pop(); u.pop(); u.pop();
    this.side ^= 8;
  }

  legalMoves() {
    const buf = new Int32Array(256);
    const n = this.gen(buf, false);
    const res = [];
    for (let i = 0; i < n; i++) if (this.make(buf[i])) { this.unmake(); res.push(buf[i]); }
    return res;
  }

  static uci(m) {
    const promo = (m >> 14) & 7;
    return sqName(m & 127) + sqName((m >> 7) & 127) + (promo ? ' pnbrqk'[promo] : '');
  }

  findMove(uci) {
    return this.legalMoves().find((m) => Engine.uci(m) === uci) || 0;
  }

  // ---------- évaluation ----------
  evaluate() {
    const b = this.board;
    let mg = 0, eg = 0, phase = 0;
    let wB = 0, bB = 0, wMat = 0, bMat = 0, wPieces = 0, bPieces = 0;
    const wPawnFiles = new Int8Array(10), bPawnFiles = new Int8Array(10);
    const wPawnMinRow = new Int8Array(10).fill(9), bPawnMaxRow = new Int8Array(10).fill(-1);
    // première passe : pions
    for (let i = 0; i < 64; i++) {
      const p = b[SQ120[i]];
      if ((p & 7) !== PAWN) continue;
      const f = (i & 7) + 1, r = i >> 3;
      if (p & 8) { bPawnFiles[f]++; if (r > bPawnMaxRow[f]) bPawnMaxRow[f] = r; }
      else { wPawnFiles[f]++; if (r < wPawnMinRow[f]) wPawnMinRow[f] = r; }
    }
    for (let i = 0; i < 64; i++) {
      const p = b[SQ120[i]];
      if (!p) continue;
      const t = p & 7, black = p & 8;
      const idx = black ? ((7 - (i >> 3)) * 8 + (i & 7)) : i;
      let smg = 0, seg = 0;
      if (t === KING) { smg = PST[6][idx]; seg = KING_EG[idx]; }
      else {
        smg = seg = VAL[t] + PST[t][idx];
        if (t === PAWN) {
          const f = (i & 7) + 1, r = i >> 3;
          // pion passé
          let passed = true;
          if (black) {
            for (let ff = f - 1; ff <= f + 1; ff++) if (wPawnFiles[ff] && wPawnMinRow[ff] > r) { passed = false; break; }
            // vérifier qu'aucun pion blanc ne se trouve devant (rangées plus grandes)
            if (passed) for (let ff = f - 1; ff <= f + 1; ff++) {
              for (let rr = r + 1; rr < 8; rr++) { const q = b[21 + ff - 1 + 10 * rr]; if (q === (PAWN | WHITE)) { passed = false; break; } }
            }
            if (passed) { const bonus = PASSED[7 - r]; smg += bonus >> 1; seg += bonus; }
            if (bPawnFiles[f] > 1) { smg -= 10; seg -= 15; }
            if (!bPawnFiles[f - 1] && !bPawnFiles[f + 1]) { smg -= 12; seg -= 12; }
          } else {
            for (let ff = f - 1; ff <= f + 1 && passed; ff++) {
              for (let rr = r - 1; rr >= 0; rr--) { const q = b[21 + ff - 1 + 10 * rr]; if (q === (PAWN | BLACK)) { passed = false; break; } }
            }
            if (passed) { const bonus = PASSED[r]; smg += bonus >> 1; seg += bonus; }
            if (wPawnFiles[f] > 1) { smg -= 10; seg -= 15; }
            if (!wPawnFiles[f - 1] && !wPawnFiles[f + 1]) { smg -= 12; seg -= 12; }
          }
        } else {
          phase += t === QUEEN ? 4 : t === ROOK ? 2 : 1;
          if (black) bPieces++; else wPieces++;
          if (t === BISHOP) { if (black) bB++; else wB++; }
          if (t === ROOK) {
            const f = (i & 7) + 1;
            const own = black ? bPawnFiles[f] : wPawnFiles[f], opp = black ? wPawnFiles[f] : bPawnFiles[f];
            if (!own) { smg += opp ? 10 : 20; seg += opp ? 5 : 10; }
          }
        }
        if (black) bMat += VAL[t]; else wMat += VAL[t];
      }
      if (black) { mg -= smg; eg -= seg; } else { mg += smg; eg += seg; }
    }
    if (wB >= 2) { mg += 30; eg += 40; }
    if (bB >= 2) { mg -= 30; eg -= 40; }
    if (phase > 24) phase = 24;
    let score = ((mg * phase + eg * (24 - phase)) / 24) | 0;
    // finale : pousser le roi adverse vers le bord pour mater
    const diff = wMat - bMat;
    if (Math.abs(diff) >= 400 && (diff > 0 ? bPieces === 0 : wPieces === 0)) {
      const loser = diff > 0 ? this.kingSq[1] : this.kingSq[0];
      const winner = diff > 0 ? this.kingSq[0] : this.kingSq[1];
      const li = SQ64[loser], wi = SQ64[winner];
      const lf = li & 7, lr = li >> 3, wf = wi & 7, wr = wi >> 3;
      const center = Math.max(3 - lf, lf - 4) + Math.max(3 - lr, lr - 4);
      const dist = Math.abs(lf - wf) + Math.abs(lr - wr);
      const mop = center * 10 + (14 - dist) * 4;
      score += diff > 0 ? mop : -mop;
    }
    // trait
    score += this.side ? -10 : 10;
    return this.side ? -score : score;
  }

  hasPieces(side) {
    const b = this.board;
    for (let s = 21; s <= 98; s++) {
      const p = b[s];
      if (p && p !== OFF && (p & 8) === side && (p & 7) !== PAWN && (p & 7) !== KING) return true;
    }
    return false;
  }

  isRepetition() {
    const u = this.undo;
    // positions de la recherche (une entrée = 7 valeurs)
    const lo = this.hashLo, hi = this.hashHi;
    const plies = u.length / 7;
    const limit = Math.min(this.half, plies + this.repLo.length);
    for (let k = 2; k <= limit; k += 2) {
      if (k <= plies) {
        const base = (plies - k) * 7;
        if (u[base + 5] === lo && u[base + 6] === hi) return true;
      } else {
        const j = this.repLo.length - (k - plies);
        if (j < 0) break;
        if (this.repLo[j] === lo && this.repHi[j] === hi) return true;
      }
    }
    return false;
  }

  // ---------- recherche ----------
  scoreMoves(buf, scores, n, ttMove, ply) {
    const b = this.board;
    const k1 = this.killers[ply * 2], k2 = this.killers[ply * 2 + 1];
    for (let i = 0; i < n; i++) {
      const m = buf[i];
      if (m === ttMove) { scores[i] = 10000000; continue; }
      const to = (m >> 7) & 127, from = m & 127, promo = (m >> 14) & 7;
      const cap = b[to];
      if (cap || ((m >> 18) & F_EP)) {
        scores[i] = 1000000 + VAL[cap & 7 || PAWN] * 10 - VAL[b[from] & 7] / 10;
      } else if (promo) scores[i] = 900000 + VAL[promo];
      else if (m === k1) scores[i] = 800000;
      else if (m === k2) scores[i] = 790000;
      else scores[i] = this.historyTable[(b[from] & 15) * 120 + to];
    }
  }

  static pick(buf, scores, i, n) {
    let best = i;
    for (let j = i + 1; j < n; j++) if (scores[j] > scores[best]) best = j;
    if (best !== i) {
      const tm = buf[i]; buf[i] = buf[best]; buf[best] = tm;
      const ts = scores[i]; scores[i] = scores[best]; scores[best] = ts;
    }
  }

  checkTime() {
    if ((++this.nodes & 2047) === 0 && Date.now() > this.deadline) this.stopped = true;
  }

  quiesce(alpha, beta, ply) {
    this.checkTime();
    if (this.stopped) return 0;
    const stand = this.evaluate();
    if (ply >= MAX_PLY) return stand;
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    const { moves, scores } = this.moveBuf[ply];
    const n = this.gen(moves, true);
    this.scoreMoves(moves, scores, n, 0, ply);
    for (let i = 0; i < n; i++) {
      Engine.pick(moves, scores, i, n);
      const m = moves[i];
      // élagage delta
      const cap = this.board[(m >> 7) & 127];
      if (!((m >> 14) & 7) && stand + VAL[cap & 7] + 200 < alpha) continue;
      if (!this.make(m)) continue;
      const sc = -this.quiesce(-beta, -alpha, ply + 1);
      this.unmake();
      if (this.stopped) return 0;
      if (sc >= beta) return beta;
      if (sc > alpha) alpha = sc;
    }
    return alpha;
  }

  search(depth, alpha, beta, ply, allowNull) {
    this.checkTime();
    if (this.stopped) return 0;
    if (ply > 0) {
      if (this.half >= 100 || this.isRepetition()) return 0;
      // distance au mat
      const ma = -MATE + ply, mb = MATE - ply - 1;
      if (alpha < ma) alpha = ma;
      if (beta > mb) beta = mb;
      if (alpha >= beta) return alpha;
    }
    const inCheck = this.inCheck();
    if (inCheck) depth++;
    if (depth <= 0) return this.quiesce(alpha, beta, ply);
    if (ply >= MAX_PLY) return this.evaluate();

    const ti = this.hashLo & TT_MASK;
    let ttMove = 0;
    if (this.ttHi[ti] === this.hashHi && this.ttFlag[ti]) {
      ttMove = this.ttMove[ti];
      if (ply > 0 && this.ttDepth[ti] >= depth) {
        let s = this.ttScore[ti];
        if (s > MATE - 1000) s -= ply; else if (s < -MATE + 1000) s += ply;
        const fl = this.ttFlag[ti];
        if (fl === 1) return s;
        if (fl === 2 && s >= beta) return s;
        if (fl === 3 && s <= alpha) return s;
      }
    }

    const pvNode = beta - alpha > 1;
    if (allowNull && !inCheck && !pvNode && depth >= 3 && ply > 0 && this.hasPieces(this.side) && this.evaluate() >= beta) {
      this.makeNull();
      const sc = -this.search(depth - 3, -beta, -beta + 1, ply + 1, false);
      this.unmakeNull();
      if (this.stopped) return 0;
      if (sc >= beta && sc < MATE - 1000) return beta;
    }

    const { moves, scores } = this.moveBuf[ply];
    const n = this.gen(moves, false);
    this.scoreMoves(moves, scores, n, ttMove, ply);
    let legal = 0, best = -INF, bestMove = 0;
    const origAlpha = alpha;
    for (let i = 0; i < n; i++) {
      Engine.pick(moves, scores, i, n);
      const m = moves[i];
      const isCap = this.board[(m >> 7) & 127] !== 0 || ((m >> 18) & F_EP);
      const isPromo = (m >> 14) & 7;
      if (!this.make(m)) continue;
      legal++;
      let sc;
      if (legal === 1) sc = -this.search(depth - 1, -beta, -alpha, ply + 1, true);
      else {
        let r = 0;
        if (depth >= 3 && legal > 3 && !isCap && !isPromo && !inCheck && !this.inCheck()) r = legal > 8 ? 2 : 1;
        sc = -this.search(depth - 1 - r, -alpha - 1, -alpha, ply + 1, true);
        if (!this.stopped && sc > alpha && (r || sc < beta)) sc = -this.search(depth - 1, -beta, -alpha, ply + 1, true);
      }
      this.unmake();
      if (this.stopped) return 0;
      if (sc > best) { best = sc; bestMove = m; }
      if (sc > alpha) {
        alpha = sc;
        if (sc >= beta) {
          if (!isCap) {
            if (this.killers[ply * 2] !== m) { this.killers[ply * 2 + 1] = this.killers[ply * 2]; this.killers[ply * 2] = m; }
            const hi = (this.board[m & 127] & 15) * 120 + ((m >> 7) & 127);
            this.historyTable[hi] += depth * depth;
            if (this.historyTable[hi] > 700000) this.historyTable.fill(0);
          }
          break;
        }
      }
    }
    if (!legal) return inCheck ? -MATE + ply : 0;

    let ss = best;
    if (ss > MATE - 1000) ss += ply; else if (ss < -MATE + 1000) ss -= ply;
    if (this.ttDepth[ti] <= depth || this.ttHi[ti] !== this.hashHi) {
      this.ttHi[ti] = this.hashHi;
      this.ttMove[ti] = bestMove;
      this.ttScore[ti] = ss;
      this.ttDepth[ti] = depth;
      this.ttFlag[ti] = best >= beta ? 2 : best > origAlpha ? 1 : 3;
    }
    return best;
  }

  prepare(timeMs) {
    this.nodes = 0;
    this.stopped = false;
    this.deadline = Date.now() + timeMs;
    this.killers.fill(0);
    this.historyTable.fill(0);
  }

  /** Recherche classique : meilleur coup par approfondissement itératif */
  bestMove({ maxDepth = 64, timeMs = 1000 } = {}) {
    this.prepare(timeMs);
    const root = this.legalMoves();
    if (!root.length) return null;
    let best = root[0], bestScore = 0, depthDone = 0;
    const scores = new Int32Array(root.length);
    for (let d = 1; d <= maxDepth; d++) {
      let alpha = -INF, iterBest = 0, iterScore = -INF;
      // trier : meilleur coup précédent d'abord
      const order = root.map((m, i) => i).sort((a, b) => (root[b] === best) - (root[a] === best) || scores[b] - scores[a]);
      for (const i of order) {
        const m = root[i];
        this.make(m);
        let sc;
        if (iterBest === 0) sc = -this.search(d - 1, -INF, INF, 1, true);
        else {
          sc = -this.search(d - 1, -alpha - 1, -alpha, 1, true);
          if (!this.stopped && sc > alpha) sc = -this.search(d - 1, -INF, -alpha, 1, true);
        }
        this.unmake();
        if (this.stopped) break;
        scores[i] = sc;
        if (sc > iterScore) { iterScore = sc; iterBest = m; }
        if (sc > alpha) alpha = sc;
      }
      if (this.stopped) {
        // garder un meilleur coup partiel s'il bat le précédent
        if (iterBest && iterScore > bestScore && depthDone > 0) { best = iterBest; bestScore = iterScore; }
        break;
      }
      best = iterBest; bestScore = iterScore; depthDone = d;
      if (Math.abs(bestScore) > MATE - 1000 && d >= 2) {
        // mat trouvé : inutile d'aller plus loin si la distance est sûre
        if (MATE - Math.abs(bestScore) <= d) break;
      }
      if (Date.now() > this.deadline - (timeMs * 0.45)) break; // pas le temps pour une itération de plus
    }
    return { move: best, uci: Engine.uci(best), score: bestScore, depth: depthDone, nodes: this.nodes };
  }

  /** Analyse tous les coups légaux (score exact de chacun) */
  analyseAll({ maxDepth = 4, timeMs = 1500 } = {}) {
    this.prepare(timeMs);
    const root = this.legalMoves();
    let result = root.map((m) => ({ move: m, score: 0 }));
    let depthDone = 0;
    for (let d = 1; d <= maxDepth; d++) {
      const iter = [];
      for (const { move } of result) {
        this.make(move);
        const sc = -this.search(d - 1, -INF, INF, 1, true);
        this.unmake();
        if (this.stopped) break;
        iter.push({ move, score: sc });
      }
      if (this.stopped) break;
      iter.sort((a, b) => b.score - a.score);
      result = iter;
      depthDone = d;
      if (d >= 2 && Date.now() > this.deadline - timeMs * 0.6) break;
    }
    if (!depthDone) result.sort((a, b) => b.score - a.score);
    return { depth: depthDone, moves: result.map((r) => ({ uci: Engine.uci(r.move), score: r.score })) };
  }

  perft(d) {
    if (d === 0) return 1;
    const buf = new Int32Array(256);
    const n = this.gen(buf, false);
    let c = 0;
    for (let i = 0; i < n; i++) {
      if (!this.make(buf[i])) continue;
      c += this.perft(d - 1);
      this.unmake();
    }
    return c;
  }
}

// moteur léger pour le seul calcul de clés de hachage
Engine.Lite = class {
  load(fen) {
    const b = new Int8Array(120).fill(OFF);
    for (let i = 0; i < 64; i++) b[SQ120[i]] = 0;
    const self = { board: b, side: 0, castling: 0, ep: 0 };
    const [pos, side, castle, ep] = fen.trim().split(/\s+/);
    let r = 0, f = 0;
    for (const ch of pos) {
      if (ch === '/') { r++; f = 0; continue; }
      if (ch >= '1' && ch <= '8') { f += +ch; continue; }
      const lower = ch.toLowerCase();
      const t = { p: PAWN, n: KNIGHT, b: BISHOP, r: ROOK, q: QUEEN, k: KING }[lower];
      b[21 + f + 10 * r] = t | (ch === lower ? BLACK : WHITE);
      f++;
    }
    self.side = side === 'b' ? BLACK : WHITE;
    if (castle && castle !== '-') {
      if (castle.includes('K')) self.castling |= 1;
      if (castle.includes('Q')) self.castling |= 2;
      if (castle.includes('k')) self.castling |= 4;
      if (castle.includes('q')) self.castling |= 8;
    }
    self.ep = ep && ep !== '-' ? sqFromName(ep) : 0;
    Engine.prototype.computeHash.call(self);
    this.hashLo = self.hashLo; this.hashHi = self.hashHi;
  }
};

export function mateIn(score) {
  if (score > MATE - 1000) return Math.ceil((MATE - score) / 2);
  if (score < -MATE + 1000) return -Math.ceil((MATE + score) / 2);
  return 0;
}
