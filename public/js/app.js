// Échecs Académie — application principale
import { Chess } from '../lib/chess.js';
import { Board } from './board.js';
import { EngineClient } from './engine-client.js';
import * as coach from './coach.js';
import { pieceUrl } from './pieces.js';
import { PUZZLES, LEVELS } from './puzzles.js';
import { P2PClient } from './p2p.js';
import qrcode from '../lib/qrcode.mjs';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const opp = (c) => (c === 'w' ? 'b' : 'w');
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
// la session en ligne est propre à chaque onglet (deux onglets = deux joueurs)
const tabStore = {
  get(k) { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { sessionStorage.removeItem(k); } catch {} },
};

// ---------------- utilitaires ----------------
const Sound = {
  on: store.get('sound', true),
  ctx: null,
  play(kind) {
    if (!this.on) return;
    try {
      this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)();
      const t = this.ctx.currentTime;
      const tones = { move: [330, 0.09], capture: [200, 0.14], check: [560, 0.16], good: [660, 0.2], bad: [180, 0.25], end: [440, 0.35] }[kind] || [330, 0.1];
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(tones[0], t);
      if (kind === 'good') o.frequency.linearRampToValueAtTime(880, t + 0.15);
      g.gain.setValueAtTime(0.2, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + tones[1]);
      o.connect(g).connect(this.ctx.destination);
      o.start(t);
      o.stop(t + tones[1] + 0.02);
    } catch {}
  },
  forMove(mv, g) {
    if (g.inCheck()) this.play('check');
    else if (mv && mv.captured) this.play('capture');
    else this.play('move');
  },
};
const vibrate = (ms) => { try { navigator.vibrate && navigator.vibrate(ms); } catch {} };

function toast(msg, ms = 2400) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.add('hidden'), ms);
}

function modal({ icon = '', title, text = '', actions = [{ label: 'OK', primary: true }] }) {
  $('modal-icon').textContent = icon;
  $('modal-title').textContent = title;
  $('modal-text').textContent = text;
  const box = $('modal-actions');
  box.innerHTML = '';
  for (const a of actions) {
    const b = document.createElement('button');
    b.className = 'btn ' + (a.primary ? 'primary' : a.danger ? 'danger' : '');
    b.textContent = a.label;
    b.onclick = () => { $('modal').classList.add('hidden'); a.onClick && a.onClick(); };
    box.appendChild(b);
  }
  $('modal').classList.remove('hidden');
}

function segmented(id, onChange) {
  const el = $(id);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    for (const x of el.querySelectorAll('button')) x.classList.toggle('on', x === b);
    onChange && onChange(b.dataset.v);
  });
  return () => el.querySelector('.on')?.dataset.v;
}

function show(viewIds, visible) {
  for (const id of viewIds) $(id).classList.toggle('hidden', id !== visible);
}

function gameEnd(g) {
  if (!g.isGameOver()) return null;
  if (g.isCheckmate()) return { winner: g.turn() === 'w' ? 'b' : 'w', reason: 'checkmate' };
  if (g.isStalemate()) return { winner: null, reason: 'stalemate' };
  if (g.isThreefoldRepetition()) return { winner: null, reason: 'repetition' };
  if (g.isInsufficientMaterial()) return { winner: null, reason: 'material' };
  return { winner: null, reason: 'fifty' };
}
const REASONS = {
  checkmate: 'par échec et mat', stalemate: 'par pat', repetition: 'par répétition de la position', material: 'par manque de matériel',
  fifty: 'par la règle des 50 coups', resign: 'par abandon', agreement: 'par accord mutuel', left: "car l'adversaire a quitté la partie",
};

function historyFens(g) {
  return g.history({ verbose: true }).map((m) => m.before).slice(-100);
}

function renderMoves(el, g) {
  const h = g.history();
  if (!h.length) { el.innerHTML = '<div class="empty">Aucun coup joué pour le moment.</div>'; return; }
  let html = '';
  for (let i = 0; i < h.length; i += 2) {
    html += `<div class="n">${i / 2 + 1}.</div><div class="${i === h.length - 1 ? 'cur' : ''}">${esc(coach.frSan(h[i]))}</div><div class="${i + 1 === h.length - 1 ? 'cur' : ''}">${h[i + 1] ? esc(coach.frSan(h[i + 1])) : ''}</div>`;
  }
  el.innerHTML = html;
  el.scrollTop = el.scrollHeight;
}

const START_COUNT = { p: 8, n: 2, b: 2, r: 2, q: 1 };
function material(g) {
  const count = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  for (const row of g.board()) for (const p of row) if (p && p.type !== 'k') count[p.color][p.type]++;
  const score = (c) => Object.entries(count[c]).reduce((s, [t, n]) => s + n * coach.VALUE[t], 0);
  return { count, diff: score('w') - score('b') };
}
function renderStrip(el, { name, avatar, color, g, turn, connected }) {
  const { count, diff } = material(g);
  const enemy = opp(color);
  let caps = '';
  for (const t of ['q', 'r', 'b', 'n', 'p']) {
    const lost = Math.max(0, START_COUNT[t] - count[enemy][t]);
    for (let i = 0; i < lost; i++) caps += `<img src="${pieceUrl(enemy, t)}" alt="">`;
  }
  const adv = color === 'w' ? diff : -diff;
  el.className = 'player-strip' + (turn ? ' turn' : '');
  el.innerHTML = `<div class="avatar">${avatar}</div><div class="name">${esc(name)} ${connected === undefined ? '' : `<span class="dot ${connected ? 'on' : ''}"></span>`}</div><div class="captured">${caps}${adv > 0 ? `<b>+${adv}</b>` : ''}</div>`;
}

function setStatus(el, text, thinking) {
  el.innerHTML = (thinking ? '<div class="spinner thinking"></div>' : '') + `<span>${text}</span>`;
}

function applyUci(g, uci) {
  return g.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' });
}

// ---------------- QR codes ----------------
function renderQR(el, text) {
  try {
    const q = qrcode(0, 'M');
    q.addData(text);
    q.make();
    el.innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  } catch { el.innerHTML = ''; }
}

/** extrait un code de partie d'un QR code (lien de l'appli ou code seul) */
function codeFromText(text) {
  try {
    const c = new URL(text).searchParams.get('code');
    if (c && /^[A-Za-z0-9]{5}$/.test(c)) return c.toUpperCase();
  } catch {}
  const m = String(text).trim().toUpperCase().match(/^[A-Z0-9]{5}$/);
  return m ? m[0] : null;
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  });
}

const Scanner = {
  async open(onCode) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      toast("Impossible d'utiliser la caméra ici : scanne le QR code avec l'appareil photo de ton téléphone, ou entre le code.", 5000);
      return;
    }
    this.onCode = onCode;
    $('scanner-msg').textContent = 'Vise le QR code affiché sur le téléphone de ton ami';
    $('scanner').classList.remove('hidden');
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    } catch {
      this.close();
      toast("Accès à la caméra refusé. Autorise la caméra ou entre le code à la main.", 5000);
      return;
    }
    const video = $('scanner-video');
    video.srcObject = this.stream;
    try { await video.play(); } catch {}
    this.detector = null;
    try {
      if ('BarcodeDetector' in window && (await window.BarcodeDetector.getSupportedFormats()).includes('qr_code')) {
        this.detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      }
    } catch {}
    if (!this.detector && !window.jsQR) {
      try { await loadScript('lib/jsQR.js'); } catch { this.close(); toast('Lecteur de QR code indisponible hors ligne.'); return; }
    }
    this.canvas = this.canvas || document.createElement('canvas');
    this.running = true;
    this.tick();
  },
  async tick() {
    if (!this.running) return;
    const video = $('scanner-video');
    let text = null;
    if (video.readyState >= 2 && video.videoWidth) {
      try {
        if (this.detector) {
          const codes = await this.detector.detect(video);
          if (codes.length) text = codes[0].rawValue;
        } else if (window.jsQR) {
          const scale = Math.min(1, 640 / video.videoWidth);
          const w = (this.canvas.width = Math.round(video.videoWidth * scale));
          const h = (this.canvas.height = Math.round(video.videoHeight * scale));
          const ctx = this.canvas.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(video, 0, 0, w, h);
          const r = window.jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
          if (r) text = r.data;
        }
      } catch {}
    }
    if (text) {
      const code = codeFromText(text);
      if (code) {
        vibrate(40);
        Sound.play('good');
        this.close();
        this.onCode(code);
        return;
      }
      $('scanner-msg').textContent = "Ce QR code n'est pas une partie d'Échecs Académie.";
    }
    setTimeout(() => this.tick(), 180);
  },
  close() {
    this.running = false;
    if (this.stream) for (const t of this.stream.getTracks()) t.stop();
    this.stream = null;
    $('scanner-video').srcObject = null;
    $('scanner').classList.add('hidden');
  },
};
$('scanner-close').onclick = () => Scanner.close();

// ---------------- navigation ----------------
const TABS = ['online', 'computer', 'lesson', 'puzzles'];
function openTab(name) {
  if (!TABS.includes(name)) name = 'computer';
  for (const t of TABS) $('tab-' + t).classList.toggle('active', t === name);
  for (const b of $('tabbar').querySelectorAll('button')) b.classList.toggle('on', b.dataset.tab === name);
  $('title').textContent = $('tab-' + name).dataset.title;
  store.set('tab', name);
  const mod = { online: Online, computer: Cpu, lesson: Lesson, puzzles: Puzzles }[name];
  mod.onShow && mod.onShow();
}
$('tabbar').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) openTab(b.dataset.tab);
});
$('sound-btn').onclick = () => {
  Sound.on = !Sound.on;
  store.set('sound', Sound.on);
  $('sound-btn').textContent = Sound.on ? '🔊' : '🔇';
  if (Sound.on) Sound.play('move');
};
$('sound-btn').textContent = Sound.on ? '🔊' : '🔇';

// =====================================================================
//  ORDINATEUR
// =====================================================================
const LEVEL_NAMES = { facile: 'Facile', moyen: 'Moyen', difficile: 'Difficile', expert: 'Expert' };
const Cpu = {
  init() {
    this.engine = null;
    this.game = new Chess();
    this.getLevel = segmented('cpu-level');
    this.getColor = segmented('cpu-color');
    this.board = new Board($('cpu-board'), {
      getGame: () => this.game,
      canMove: (c) => c === this.color && !this.thinking && !this.over,
      onMove: (f, t, p, dragged) => this.userMove(f, t, p, dragged),
    });
    $('cpu-start').onclick = () => {
      let c = this.getColor();
      if (c === 'random') c = Math.random() < 0.5 ? 'w' : 'b';
      this.start(this.getLevel(), c);
    };
    $('cpu-resume').onclick = () => {
      const s = store.get('cpuGame');
      if (s) this.start(s.level, s.color, s.pgn);
    };
    $('cpu-new').onclick = () => {
      if (!this.over && this.game.history().length) {
        modal({ icon: '♟', title: 'Nouvelle partie ?', text: 'La partie en cours sera perdue.', actions: [
          { label: 'Oui, nouvelle partie', primary: true, onClick: () => this.toSetup() }, { label: 'Annuler' }] });
      } else this.toSetup();
    };
    $('cpu-undo').onclick = () => this.undo();
    $('cpu-flip').onclick = () => { this.board.setOrientation(opp(this.board.orientation)); this.strips(); };
    $('cpu-resign').onclick = () => {
      if (this.over) return;
      modal({ icon: '🏳', title: 'Abandonner ?', actions: [
        { label: 'Abandonner', danger: true, onClick: () => this.finish({ winner: opp(this.color), reason: 'resign' }) }, { label: 'Continuer' }] });
    };
    this.toSetup();
  },
  toSetup() {
    if (this.engine) this.engine.cancel();
    this.thinking = false;
    $('cpu-resume').classList.toggle('hidden', !store.get('cpuGame'));
    show(['cpu-setup', 'cpu-game'], 'cpu-setup');
  },
  start(level, color, pgn) {
    this.engine = this.engine || new EngineClient();
    this.engine.cancel();
    this.level = level;
    this.color = color;
    this.game = new Chess();
    if (pgn) try { this.game.loadPgn(pgn); } catch { this.game = new Chess(); }
    this.over = false;
    this.thinking = false;
    const last = this.game.history({ verbose: true }).pop();
    this.board.setLastMove(last ? { from: last.from, to: last.to } : null);
    this.board.clearSelection();
    this.board.orientation = null;
    this.board.setOrientation(color);
    show(['cpu-setup', 'cpu-game'], 'cpu-game');
    this.update();
    if (this.game.turn() !== color) this.cpuMove();
  },
  save() {
    if (this.over) store.del('cpuGame');
    else store.set('cpuGame', { level: this.level, color: this.color, pgn: this.game.pgn() });
  },
  strips() {
    const flipped = this.board.orientation !== this.color;
    const me = { name: 'Toi', avatar: '🙂', color: this.color, g: this.game, turn: this.game.turn() === this.color && !this.over };
    const ai = { name: `Ordinateur · ${LEVEL_NAMES[this.level]}`, avatar: '🤖', color: opp(this.color), g: this.game, turn: this.game.turn() !== this.color && !this.over };
    renderStrip($('cpu-top'), flipped ? me : ai);
    renderStrip($('cpu-bottom'), flipped ? ai : me);
  },
  update(anim) {
    this.board.render(anim);
    renderMoves($('cpu-moves'), this.game);
    this.strips();
    if (this.over) return;
    if (this.thinking) setStatus($('cpu-status'), "L'ordinateur réfléchit…", true);
    else setStatus($('cpu-status'), this.game.inCheck() ? 'Échec ! À toi de jouer.' : 'À toi de jouer.');
  },
  userMove(from, to, promotion, dragged) {
    let mv;
    try { mv = this.game.move({ from, to, promotion }); } catch { return; }
    this.board.setLastMove({ from, to });
    Sound.forMove(mv, this.game);
    this.update(dragged ? null : { from, to });
    this.save();
    if (!this.checkEnd()) this.cpuMove();
  },
  async cpuMove() {
    this.thinking = true;
    this.update();
    const started = Date.now();
    const fen = this.game.fen();
    let res;
    try {
      res = await this.engine.play(fen, this.level, this.game.history().length, historyFens(this.game));
    } catch { return; }
    if (fen !== this.game.fen() || this.over) return;
    const wait = 450 - (Date.now() - started);
    if (wait > 0) await sleep(wait);
    if (fen !== this.game.fen() || this.over) return;
    this.thinking = false;
    if (!res) return;
    const mv = applyUci(this.game, res.uci);
    this.board.setLastMove({ from: mv.from, to: mv.to });
    Sound.forMove(mv, this.game);
    this.update({ from: mv.from, to: mv.to });
    this.save();
    this.checkEnd();
  },
  undo() {
    if (!this.game.history().length) return;
    this.engine.cancel();
    this.thinking = false;
    this.over = false;
    this.game.undo();
    if (this.game.turn() !== this.color) this.game.undo();
    const last = this.game.history({ verbose: true }).pop();
    this.board.setLastMove(last ? { from: last.from, to: last.to } : null);
    this.board.clearSelection();
    this.update();
    this.save();
    if (this.game.turn() !== this.color) this.cpuMove();
  },
  checkEnd() {
    const r = gameEnd(this.game);
    if (r) this.finish(r);
    return !!r;
  },
  finish(r) {
    this.over = true;
    this.thinking = false;
    if (this.engine) this.engine.cancel();
    this.save();
    this.update();
    const win = r.winner === this.color, draw = !r.winner;
    const title = draw ? 'Partie nulle' : win ? 'Victoire !' : 'Défaite';
    setStatus($('cpu-status'), `${title.replace(/ !$/, "")} ${REASONS[r.reason]}.`);
    Sound.play(win ? 'good' : 'end');
    modal({ icon: draw ? '🤝' : win ? '🏆' : '😔', title, text: `Partie terminée ${REASONS[r.reason]}.`, actions: [
      { label: 'Rejouer', primary: true, onClick: () => this.start(this.level, this.color) },
      { label: 'Progresser avec le coach', onClick: () => openTab('lesson') },
      { label: 'Fermer' }] });
  },
};

// =====================================================================
//  COURS AVEC LE COACH
// =====================================================================
const Lesson = {
  init() {
    this.engine = null;
    this.tok = 0;
    this.game = new Chess();
    this.getLevel = segmented('lesson-level');
    this.getColor = segmented('lesson-color');
    this.cache = new Map();
    this.board = new Board($('lesson-board'), {
      getGame: () => this.game,
      canMove: (c) => c === this.color && !this.busy && !this.over,
      onMove: (f, t, p, dragged) => this.userMove(f, t, p, dragged),
    });
    $('lesson-start').onclick = () => this.start(this.getLevel(), this.getColor());
    $('lesson-new').onclick = () => { this.engine && this.engine.cancel(); show(['lesson-setup', 'lesson-game'], 'lesson-setup'); };
    $('lesson-hint').onclick = () => this.hint();
    $('lesson-best').onclick = () => this.showBest();
    $('lesson-undo').onclick = () => this.undo();
    $('lesson-retry').onclick = () => this.retry();
    $('lesson-continue').onclick = () => { $('lesson-pausebar').classList.add('hidden'); this.board.setArrows([]); this.cpuTurn(); };
  },
  start(level, color) {
    this.engine = this.engine || new EngineClient();
    this.engine.cancel();
    this.level = level;
    this.color = color;
    this.game = new Chess();
    this.over = false;
    this.busy = false;
    this.stats = { best: 0, good: 0, ok: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
    this.board.setLastMove(null);
    this.board.setArrows([]);
    this.board.marks = {};
    this.board.orientation = null;
    this.board.setOrientation(color);
    $('lesson-eval').classList.toggle('flipped', color === 'b');
    $('lesson-journal').innerHTML = '';
    $('lesson-feedback').classList.add('hidden');
    $('lesson-pausebar').classList.add('hidden');
    show(['lesson-setup', 'lesson-game'], 'lesson-game');
    this.update();
    if (color === 'w') {
      this.advice([{ t: 'Bienvenue ! Au début de la partie, occupe le centre avec un pion (e4 ou d4) et prépare la sortie de tes pièces.' }]);
      this.playerTurn();
    } else {
      this.advice([{ t: "Tu as les noirs : l'ordinateur commence. Observe bien son premier coup." }]);
      this.cpuTurn();
    }
  },
  update(anim) {
    this.board.render(anim);
    const me = { name: 'Toi', avatar: '🙂', color: this.color, g: this.game, turn: this.game.turn() === this.color && !this.over };
    const ai = { name: `Ordinateur · ${LEVEL_NAMES[this.level]}`, avatar: '🤖', color: opp(this.color), g: this.game, turn: this.game.turn() !== this.color && !this.over };
    renderStrip($('lesson-top'), ai);
    renderStrip($('lesson-bottom'), me);
    for (const id of ['lesson-hint', 'lesson-best']) $(id).disabled = this.busy || this.over || this.game.turn() !== this.color;
  },
  setEval(scoreWhite) {
    const el = $('lesson-eval');
    const cp = coach.cpOf(scoreWhite);
    const pct = 50 + 50 * (2 / (1 + Math.exp(-cp / 350)) - 1);
    el.querySelector('.fill').style.height = Math.max(3, Math.min(97, pct)) + '%';
    el.querySelector('span').textContent = coach.evalText(scoreWhite);
  },
  advice(tips, label = 'Conseil du coach') {
    $('lesson-advice').innerHTML = `<div class="label">${esc(label)}</div>` + tips.map((t) => `<p>${esc(t.t)}</p>`).join('');
  },
  journal(html) {
    $('lesson-journal').insertAdjacentHTML('afterbegin', `<div class="journal-item">${html}</div>`);
  },
  analyse(fen) {
    if (!this.cache.has(fen)) {
      const p = this.engine.analyse(fen, { maxDepth: 4, timeMs: 1300 }, historyFens(this.game));
      p.catch(() => this.cache.delete(fen));
      this.cache.set(fen, p);
    }
    return this.cache.get(fen);
  },
  async playerTurn(intro) {
    const tok = ++this.tok;
    this.busy = false;
    this.update();
    const fen = this.game.fen();
    const prefix = intro ? [{ t: intro }] : [];
    this.advice([...prefix, { t: 'Le coach observe la position…' }]);
    let a;
    try { a = await this.analyse(fen); } catch { return; }
    if (tok !== this.tok || fen !== this.game.fen()) return;
    this.analysis = a;
    this.analysisFen = fen;
    if (a.moves[0]) this.setEval(this.color === 'w' ? a.moves[0].score : -a.moves[0].score);
    this.advice([...prefix, ...coach.adviseBefore(fen, a)]);
  },
  async userMove(from, to, promotion, dragged) {
    const fenBefore = this.game.fen();
    let mv;
    try { mv = this.game.move({ from, to, promotion }); } catch { return; }
    const tok = ++this.tok;
    this.busy = true;
    this.board.setLastMove({ from, to });
    this.board.setArrows([]);
    this.board.marks = {};
    Sound.forMove(mv, this.game);
    this.update(dragged ? null : { from, to });
    this.advice([{ t: 'Le coach examine ton coup…' }], 'Analyse');
    const uci = mv.from + mv.to + (mv.promotion || '');
    let analysis, reply = null;
    try {
      analysis = await this.analyse(fenBefore);
      if (!this.game.isGameOver()) reply = await this.engine.best(this.game.fen(), { maxDepth: 5, timeMs: 700 }, historyFens(this.game));
    } catch { return; }
    if (tok !== this.tok) return;
    const j = coach.judgeMove(fenBefore, uci, analysis, reply);
    this.stats[j.cat]++;
    this.lastJudgement = j;
    const fb = $('lesson-feedback');
    fb.className = 'feedback ' + j.cls;
    fb.innerHTML = `<div class="head"><span class="badge">${esc(j.icon)}</span>${esc(mv.san ? coach.frSan(mv.san) : '')} — ${esc(j.label)}</div>` + j.lines.map((l) => `<p>${esc(l)}</p>`).join('');
    this.journal(`<b>${Math.ceil(this.game.history().length / 2)}. ${esc(coach.frSan(mv.san))}</b>${esc(j.label)} — ${esc(j.lines[0] || '')}`);
    const goodCat = ['best', 'good', 'ok'].includes(j.cat);
    this.board.marks = { [from]: goodCat ? 'good' : 'bad', [to]: goodCat ? 'good' : 'bad' };
    if (reply) this.setEval(this.game.turn() === 'w' ? reply.score : -reply.score);
    Sound.play(goodCat ? 'good' : j.cat === 'inaccuracy' ? 'move' : 'bad');
    if (!goodCat && j.bestUci && j.bestUci !== uci) this.board.arrows = [{ from: j.bestUci.slice(0, 2), to: j.bestUci.slice(2, 4), color: 'good' }];
    this.update();
    if (this.checkEnd()) return;
    if ((j.cat === 'mistake' || j.cat === 'blunder') && $('lesson-pause').checked) {
      this.advice([{ t: 'La flèche verte montre le meilleur coup. Tu peux réessayer ou continuer la partie.' }], 'À toi de choisir');
      $('lesson-pausebar').classList.remove('hidden');
      return;
    }
    await sleep(goodCat ? 500 : 900);
    if (tok !== this.tok) return;
    this.board.setArrows([]);
    this.cpuTurn();
  },
  retry() {
    $('lesson-pausebar').classList.add('hidden');
    this.game.undo();
    const last = this.game.history({ verbose: true }).pop();
    this.board.setLastMove(last ? { from: last.from, to: last.to } : null);
    this.board.setArrows([]);
    this.board.marks = {};
    $('lesson-feedback').classList.add('hidden');
    this.playerTurn('Reprenons : cherche un meilleur coup.');
  },
  async cpuTurn() {
    const tok = ++this.tok;
    this.busy = true;
    $('lesson-pausebar').classList.add('hidden');
    this.update();
    this.advice([{ t: "L'ordinateur réfléchit…" }], 'Adversaire');
    const fen = this.game.fen();
    let res;
    try {
      [res] = await Promise.all([this.engine.play(fen, this.level, this.game.history().length, historyFens(this.game)), sleep(500)]);
    } catch { return; }
    if (tok !== this.tok || !res) return;
    const comment = coach.describeOpponent(fen, res.uci);
    const mv = applyUci(this.game, res.uci);
    this.board.setLastMove({ from: mv.from, to: mv.to });
    this.board.marks = {};
    this.board.arrows = [];
    Sound.forMove(mv, this.game);
    this.update({ from: mv.from, to: mv.to });
    this.journal(`<b>${Math.ceil(this.game.history().length / 2)}… ${esc(coach.frSan(mv.san))}</b>${esc(comment)}`);
    if (this.checkEnd()) return;
    this.playerTurn(comment);
  },
  hint() {
    const a = this.analysis;
    if (!a || this.analysisFen !== this.game.fen()) return;
    const best = a.moves[0];
    const from = best.uci.slice(0, 2);
    const p = this.game.get(from);
    const d = coach.describeMove(this.game.fen(), best.uci);
    const names = { p: 'un pion', n: 'un cavalier', b: 'un fou', r: 'une tour', q: 'ta dame', k: 'ton roi' };
    const ideas = d && d.pros.length ? ` Ce coup ${d.pros[0].t}.` : '';
    this.board.setMarks({ [from]: 'hint' });
    this.advice([{ t: `Indice : joue avec ${names[p.type]} (case ${from}).${ideas}` }], 'Indice');
  },
  showBest() {
    const a = this.analysis;
    if (!a || !a.moves[0] || this.analysisFen !== this.game.fen()) return;
    const best = a.moves[0];
    const d = coach.describeMove(this.game.fen(), best.uci);
    this.board.setArrows([{ from: best.uci.slice(0, 2), to: best.uci.slice(2, 4), color: 'hint' }]);
    const why = d && d.pros.length ? ` Il ${d.pros.slice(0, 2).map((p) => p.t).join(' et ')}.` : ' Il améliore ta position sans prendre de risque.';
    this.advice([{ t: `Le meilleur coup est ${d ? d.san : best.uci}.${why}` }], 'Meilleur coup');
  },
  undo() {
    if (!this.engine) return;
    this.engine.cancel();
    this.cache.clear();
    this.over = false;
    $('lesson-pausebar').classList.add('hidden');
    $('lesson-feedback').classList.add('hidden');
    if (!this.game.history().length) return;
    this.game.undo();
    while (this.game.history().length && this.game.turn() !== this.color) this.game.undo();
    if (this.game.turn() !== this.color) { this.cpuTurn(); return; }
    const last = this.game.history({ verbose: true }).pop();
    this.board.setLastMove(last ? { from: last.from, to: last.to } : null);
    this.board.setArrows([]);
    this.board.marks = {};
    this.playerTurn('Coup annulé.');
  },
  checkEnd() {
    const r = gameEnd(this.game);
    if (!r) return false;
    this.over = true;
    this.busy = false;
    this.update();
    const win = r.winner === this.color, draw = !r.winner;
    const s = this.stats;
    const total = Object.values(s).reduce((a, b) => a + b, 0) || 1;
    const acc = Math.round(((s.best + s.good + s.ok * 0.7 + s.inaccuracy * 0.4) / total) * 100);
    const summary = `Précision : ${acc}% · ${s.best} excellent(s), ${s.good + s.ok} bon(s), ${s.inaccuracy} imprécision(s), ${s.mistake} erreur(s), ${s.blunder} gaffe(s).`;
    this.advice([{ t: `${draw ? 'Partie nulle' : win ? 'Tu as gagné' : 'Tu as perdu'} ${REASONS[r.reason]}.` }, { t: summary },
      { t: s.blunder + s.mistake > 2 ? 'Conseil pour la suite : avant chaque coup, vérifie quelles pièces sont attaquées — les tiennes et celles de l’adversaire.' : 'Très bon travail, continue comme ça !' }], 'Bilan');
    Sound.play(win ? 'good' : 'end');
    modal({ icon: draw ? '🤝' : win ? '🏆' : '📘', title: draw ? 'Partie nulle' : win ? 'Victoire !' : 'Défaite', text: summary, actions: [
      { label: 'Nouvelle partie', primary: true, onClick: () => this.start(this.level, this.color) }, { label: 'Fermer' }] });
    return true;
  },
};

// =====================================================================
//  PROBLÈMES
// =====================================================================
const Puzzles = {
  init() {
    this.engine = null;
    this.solved = store.get('puzzlesSolved', {});
    this.game = new Chess();
    this.board = new Board($('puzzle-board'), {
      getGame: () => this.game,
      canMove: (c) => !this.busy && !this.done && c === this.side,
      onMove: (f, t, p, dragged) => this.userMove(f, t, p, dragged),
    });
    $('puzzle-back').onclick = () => this.toList();
    $('puzzle-hint').onclick = () => this.hint();
    $('puzzle-solution').onclick = () => this.solution();
    $('puzzle-retry').onclick = () => this.open(this.idx);
    $('puzzle-next').onclick = () => this.open(this.idx + 1 < PUZZLES.length ? this.idx + 1 : this.idx);
    $('puzzle-list').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-i]');
      if (!b) return;
      if (b.classList.contains('locked')) { toast('Résous les problèmes précédents pour débloquer celui-ci.'); return; }
      this.open(+b.dataset.i);
    });
    this.renderList();
  },
  unlocked(i) {
    if (i === 0 || this.solved[PUZZLES[i].id]) return true;
    const prev = PUZZLES[i - 1].id;
    return !!(this.solved[prev] || store.get('puzzlesSeen', {})[prev]);
  },
  renderList() {
    const total = PUZZLES.length;
    const done = PUZZLES.filter((p) => this.solved[p.id]).length;
    const nextIdx = PUZZLES.findIndex((p) => !this.solved[p.id]);
    const C = 2 * Math.PI * 26;
    let html = `<div class="card hero progress-card">
      <svg class="ring" viewBox="0 0 64 64"><circle cx="32" cy="32" r="26" fill="none" stroke="#38443d" stroke-width="7"/>
      <circle cx="32" cy="32" r="26" fill="none" stroke="#7fc36b" stroke-width="7" stroke-linecap="round" opacity="${done ? 1 : 0}" stroke-dasharray="${(C * done) / total} ${C}" transform="rotate(-90 32 32)"/>
      <text x="32" y="37" text-anchor="middle" fill="#eef2ee" font-size="14" font-weight="700">${done}/${total}</text></svg>
      <div><h2>Entraînement tactique</h2><p class="muted">Des problèmes de plus en plus difficiles. Le coach t'aide si tu bloques.</p>
      ${nextIdx >= 0 ? `<button class="btn primary small" data-i="${nextIdx}" style="margin-top:8px">Continuer ›</button>` : ''}</div></div>`;
    for (const lv of LEVELS) {
      const items = PUZZLES.map((p, i) => ({ p, i })).filter((x) => x.p.level === lv.id);
      const n = items.filter((x) => this.solved[x.p.id]).length;
      html += `<div class="card level-card"><h2>${esc(lv.name)} <span class="tag">${n}/${items.length}</span></h2><p class="muted small">${esc(lv.desc)}</p><div class="pgrid">`;
      for (const { p, i } of items) {
        const cls = this.solved[p.id] ? 'solved' : !this.unlocked(i) ? 'locked' : i === nextIdx ? 'next' : '';
        html += `<button class="${cls}" data-i="${i}" aria-label="Problème ${i + 1}">${i + 1}</button>`;
      }
      html += '</div></div>';
    }
    $('puzzle-list').innerHTML = html;
  },
  toList() {
    if (this.engine) this.engine.cancel();
    this.renderList();
    show(['puzzle-list', 'puzzle-game'], 'puzzle-list');
  },
  goalText(p) {
    const who = this.side === 'w' ? 'Les blancs' : 'Les noirs';
    if (p.goal === 'mate') return `${who} jouent et font mat en ${p.n}`;
    return `${who} jouent et gagnent du matériel`;
  },
  coachSay(html) { $('puzzle-coach').innerHTML = html; },
  open(i) {
    this.engine = this.engine || new EngineClient();
    this.engine.cancel();
    this.idx = i;
    const p = (this.p = PUZZLES[i]);
    this.game = new Chess(p.fen);
    this.side = this.game.turn();
    this.step = 0;
    this.hintLevel = 0;
    this.failed = false;
    this.done = false;
    this.busy = false;
    this.offBook = false;
    this.board.setLastMove(null);
    this.board.marks = {};
    this.board.arrows = [];
    this.board.clearSelection();
    this.board.orientation = null;
    this.board.setOrientation(this.side);
    const lv = LEVELS.find((l) => l.id === p.level);
    $('puzzle-title').textContent = `Problème ${i + 1} · ${lv.name}`;
    $('puzzle-goal').innerHTML = `<span class="turn-chip ${this.side}"></span>${esc(this.goalText(p))}`;
    $('puzzle-next').classList.add('hidden');
    $('puzzle-hint').disabled = false;
    $('puzzle-solution').disabled = false;
    this.coachSay(`<div class="label">${esc(p.title)}</div><p>${esc(p.intro || 'Observe bien la position avant de jouer. Cherche d’abord les échecs, les captures et les menaces.')}</p>`);
    show(['puzzle-list', 'puzzle-game'], 'puzzle-game');
    this.board.render();
  },
  remainingUserMoves() {
    return Math.ceil((this.p.moves.length - this.step) / 2);
  },
  async userMove(from, to, promotion, dragged) {
    const p = this.p;
    const fenBefore = this.game.fen();
    let mv;
    try { mv = this.game.move({ from, to, promotion }); } catch { return; }
    const uci = mv.from + mv.to + (mv.promotion || '');
    this.board.setLastMove({ from, to });
    this.board.marks = {};
    this.board.arrows = [];
    Sound.forMove(mv, this.game);
    this.board.render(dragged ? null : { from, to });
    const expected = p.moves[this.step];
    let ok = !this.offBook && (uci === expected || (expected && expected.length === 4 && uci === expected + 'q'));
    this.busy = true;
    if (!ok && p.goal === 'mate') {
      if (this.game.isCheckmate()) ok = true;
      else {
        const rem = this.remainingUserMoves() - 1;
        if (rem > 0) {
          this.coachSay('<p>Le coach vérifie ton idée…</p>');
          try {
            const r = await this.engine.best(this.game.fen(), { maxDepth: rem * 2 + 1, timeMs: 2500 });
            if (r && r.mate < 0 && -r.mate <= rem) { ok = true; this.offBook = true; }
          } catch { return; }
        }
      }
    }
    if (ok) {
      this.step++;
      this.hintLevel = 0;
      const d = coach.describeMove(fenBefore, uci);
      this.board.setMarks({ [to]: 'good' });
      if (this.game.isCheckmate() || this.step >= p.moves.length) return this.success();
      Sound.play('good');
      this.coachSay(`<div class="label">Bien vu !</div><p>${esc(d ? `${d.san} ${d.pros.length ? d.pros.slice(0, 2).map((x) => x.t).join(' et ') : 'est le bon coup'}.` : 'Bon coup.')} Continue !</p>`);
      await sleep(550);
      let reply = this.offBook ? null : p.moves[this.step];
      if (!reply) {
        try { reply = (await this.engine.best(this.game.fen(), { maxDepth: 6, timeMs: 1200 })).uci; } catch { return; }
      }
      const fenR = this.game.fen();
      const rm = applyUci(this.game, reply);
      this.step++;
      this.board.setLastMove({ from: rm.from, to: rm.to });
      this.board.marks = {};
      Sound.forMove(rm, this.game);
      this.board.render({ from: rm.from, to: rm.to });
      const rd = coach.describeMove(fenR, reply);
      this.coachSay(`<div class="label">L'adversaire répond ${esc(rd ? rd.san : reply)}</div><p>${esc(p.goal === 'mate' ? `À toi : trouve la suite. Encore ${this.remainingUserMoves()} coup(s) pour mater.` : 'À toi : termine le travail !')}</p>`);
      this.busy = false;
      return;
    }
    // mauvais coup : explication du coach puis retour en arrière
    this.failed = true;
    Sound.play('bad');
    this.board.setMarks({ [from]: 'bad', [to]: 'bad' });
    let why = '';
    if (!this.game.isGameOver()) {
      try {
        const r = await this.engine.best(this.game.fen(), { maxDepth: 5, timeMs: 900 });
        if (r) {
          const rd = coach.describeMove(this.game.fen(), r.uci);
          const ideas = rd ? rd.pros.filter((x) => ['win', 'fork', 'capture', 'check', 'mate', 'escape', 'threat'].includes(x.k)) : [];
          if (r.mate > 0) why = `L'adversaire pourrait même te mater avec ${rd.san} !`;
          else if (rd) why = `L'adversaire répondrait ${rd.san}${ideas.length ? ', qui ' + ideas.slice(0, 2).map((x) => x.t).join(' et ') : ''}.`;
          this.board.setArrows([{ from: r.uci.slice(0, 2), to: r.uci.slice(2, 4), color: 'bad' }]);
        }
      } catch { return; }
    } else if (this.game.isStalemate()) why = 'Attention, c’est pat : la partie serait nulle !';
    const d = coach.describeMove(fenBefore, uci);
    const bad = d && d.cons.length ? ` Ce coup ${d.cons[0].t}.` : '';
    const goal = p.goal === 'mate' ? 'Ce coup ne mène pas au mat.' : 'Ce coup ne gagne pas de matériel.';
    this.coachSay(`<div class="label">Pas tout à fait…</div><p>${esc(goal + bad)}</p><p>${esc(why)}</p><p class="muted small">Réessaie ! Le bouton Indice peut t'aider.</p>`);
    await sleep(2000);
    if (this.p !== p) return;
    this.game.undo();
    const last = this.game.history({ verbose: true }).pop();
    this.board.setLastMove(last ? { from: last.from, to: last.to } : null);
    this.board.marks = {};
    this.board.arrows = [];
    this.board.render();
    this.busy = false;
  },
  success() {
    this.done = true;
    this.busy = false;
    const p = this.p;
    const first = !this.solved[p.id];
    this.solved[p.id] = true;
    store.set('puzzlesSolved', this.solved);
    Sound.play('good');
    vibrate(30);
    this.coachSay(`<div class="label">${this.failed ? 'Résolu !' : 'Parfait, du premier coup !'} 🎉</div><p>${esc(p.explain || '')}</p>`);
    $('puzzle-next').classList.toggle('hidden', this.idx + 1 >= PUZZLES.length);
    $('puzzle-hint').disabled = true;
    $('puzzle-solution').disabled = true;
    if (first) this.renderList();
  },
  async expectedMove() {
    if (!this.offBook) return this.p.moves[this.step];
    try { return (await this.engine.best(this.game.fen(), { maxDepth: 6, timeMs: 1500 })).uci; } catch { return null; }
  },
  async hint() {
    if (this.done || this.busy) return;
    const exp = await this.expectedMove();
    if (!exp) return;
    this.hintLevel++;
    const p = this.p;
    const from = exp.slice(0, 2);
    const d = coach.describeMove(this.game.fen(), exp);
    if (this.hintLevel === 1) {
      const kinds = d ? d.pros.map((x) => x.k) : [];
      const generic = kinds.includes('check') || kinds.includes('mate') ? 'Commence par un coup forcé : un échec !'
        : kinds.includes('fork') ? 'Une pièce peut attaquer deux cibles à la fois.'
        : kinds.includes('win') || kinds.includes('capture') ? 'Une capture est intéressante ici.'
        : 'Cherche un coup qui crée une menace impossible à parer.';
      this.coachSay(`<div class="label">Indice 1/3</div><p>${esc(this.step === 0 && p.hint ? p.hint : generic)}</p>`);
    } else if (this.hintLevel === 2) {
      const piece = this.game.get(from);
      const names = { p: 'un pion', n: 'un cavalier', b: 'un fou', r: 'une tour', q: 'la dame', k: 'le roi' };
      this.board.setMarks({ [from]: 'hint' });
      this.coachSay(`<div class="label">Indice 2/3</div><p>Joue avec ${names[piece.type]} : la case clignotante.</p>`);
    } else {
      this.board.setArrows([{ from, to: exp.slice(2, 4), color: 'hint' }]);
      this.coachSay(`<div class="label">Indice 3/3</div><p>Joue ${esc(d ? d.san : exp)}${d && d.pros.length ? ' : ce coup ' + esc(d.pros[0].t) : ''}.</p>`);
      this.failed = true;
    }
  },
  async solution() {
    if (this.done || this.busy) return;
    this.busy = true;
    this.failed = true;
    const p = this.p;
    const lines = [];
    while (!this.game.isGameOver()) {
      let u = this.offBook ? null : p.moves[this.step];
      if (!u) {
        if (!this.offBook || this.step >= p.moves.length + 2) break;
        try { u = (await this.engine.best(this.game.fen(), { maxDepth: 6, timeMs: 1200 })).uci; } catch { return; }
      }
      const fen = this.game.fen();
      const mv = applyUci(this.game, u);
      lines.push(coach.frSan(mv.san));
      this.step++;
      this.board.setLastMove({ from: mv.from, to: mv.to });
      this.board.setArrows([]);
      Sound.forMove(mv, this.game);
      this.board.render({ from: mv.from, to: mv.to });
      if (!this.offBook && this.step >= p.moves.length) break;
      await sleep(800);
      if (this.p !== p) return;
    }
    this.done = true;
    this.busy = false;
    this.coachSay(`<div class="label">Solution : ${esc(lines.join(' '))}</div><p>${esc(p.explain || '')}</p><p class="muted small">Réessaie-le plus tard pour le valider !</p>`);
    // voir la solution débloque le suivant, sans compter comme résolu
    const seen = store.get('puzzlesSeen', {});
    seen[p.id] = true;
    store.set('puzzlesSeen', seen);
    $('puzzle-next').classList.toggle('hidden', this.idx + 1 >= PUZZLES.length);
    $('puzzle-hint').disabled = true;
    $('puzzle-solution').disabled = true;
  },
};
// =====================================================================
//  EN LIGNE
// =====================================================================
const Online = {
  init() {
    this.game = new Chess();
    this.session = tabStore.get('onlineSession');
    this.getColor = segmented('online-color');
    this.board = new Board($('online-board'), {
      getGame: () => this.game,
      canMove: (c) => this.st && this.st.started && !this.st.result && c === this.color,
      onMove: (f, t, p, dragged) => this.userMove(f, t, p, dragged),
    });
    this.net = new P2PClient({
      onMessage: (m) => { try { this.handle(m); } catch (err) { console.error(err); } },
      onStatus: (t) => { $('online-conn').textContent = t; if (this.st && !this.st.result && /Reconnexion|Pas de connexion|injoignable/.test(t)) setStatus($('online-status'), t, true); },
      save: (sess) => { this.session = sess; if (sess) tabStore.set('onlineSession', sess); else tabStore.del('onlineSession'); },
    });
    $('online-create').onclick = () => {
      if (!this.net.available) return toast('Le jeu en ligne nécessite une connexion Internet.');
      this.st = null;
      this.net.create(this.getColor());
    };
    $('online-join-form').onsubmit = (e) => {
      e.preventDefault();
      const code = $('online-code').value.trim().toUpperCase();
      if (code.length < 5) return toast('Le code contient 5 caractères.');
      if (!this.net.available) return toast('Le jeu en ligne nécessite une connexion Internet.');
      this.st = null;
      this.net.join(code);
    };
    $('online-scan').onclick = () => Scanner.open((code) => {
      $('online-code').value = code;
      if (!this.net.available) return toast('Le jeu en ligne nécessite une connexion Internet.');
      this.st = null;
      toast(`Code ${code} détecté, connexion…`);
      this.net.join(code);
    });
    $('online-code').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
    $('online-copy').onclick = async () => {
      try { await navigator.clipboard.writeText(this.link()); toast('Lien copié !'); } catch { toast(this.link(), 5000); }
    };
    $('online-share').onclick = async () => {
      const data = { title: 'Échecs Académie', text: `Rejoins ma partie d'échecs avec le code ${this.code}`, url: this.link() };
      if (navigator.share) { try { await navigator.share(data); } catch {} }
      else $('online-copy').click();
    };
    $('online-cancel').onclick = () => this.leave();
    $('online-leave').onclick = () => {
      if (this.st && this.st.started && !this.st.result && this.game.history().length) {
        modal({ icon: '🚪', title: 'Quitter la partie ?', text: 'Quitter une partie en cours compte comme un abandon.', actions: [
          { label: 'Quitter', danger: true, onClick: () => this.leave() }, { label: 'Rester' }] });
      } else this.leave();
    };
    $('online-resign').onclick = () => {
      if (!this.st || this.st.result) return;
      modal({ icon: '🏳', title: 'Abandonner ?', actions: [{ label: 'Abandonner', danger: true, onClick: () => this.send({ type: 'resign' }) }, { label: 'Continuer' }] });
    };
    $('online-draw').onclick = () => { this.send({ type: 'offerDraw' }); toast('Proposition de nulle envoyée.'); };
    $('online-draw-yes').onclick = () => this.send({ type: 'answerDraw', accept: true });
    $('online-draw-no').onclick = () => this.send({ type: 'answerDraw', accept: false });
    $('online-rematch').onclick = () => { this.send({ type: 'rematch' }); toast('Demande de revanche envoyée.'); };

    const code = new URLSearchParams(location.search).get('code');
    if (code) {
      history.replaceState(null, '', location.pathname);
      this.fromLink = true;
      $('online-code').value = code.toUpperCase();
    }
    const sessCode = this.session && (this.session.host ? this.session.room.code : this.session.code);
    if (!this.net.available) $('online-conn').textContent = 'Hors ligne : le jeu avec un ami nécessite Internet.';
    else if (this.session && (!code || sessCode === code.toUpperCase())) this.net.resume(this.session);
    else if (code) this.net.join(code.toUpperCase());
  },
  link() {
    return `${location.origin}${location.pathname}?code=${this.code || ''}`;
  },
  send(msg) {
    this.net.send(msg);
  },
  handle(msg) {
    switch (msg.type) {
      case 'joined':
        this.code = msg.code;
        if (this.color !== msg.color) { this.color = msg.color; this.board.setOrientation(msg.color); }
        this.resultShown = null;
        break;
      case 'state':
        this.onState(msg);
        break;
      case 'hostStatus':
        if (this.st) this.onState({ ...this.st, opponentConnected: msg.connected });
        break;
      case 'hostLeft':
        toast('Ton adversaire a quitté la partie.', 4000);
        if (this.st) this.onState({ ...this.st, opponentConnected: false });
        break;
      case 'expired':
        this.st = null;
        show(['online-lobby', 'online-wait', 'online-game'], 'online-lobby');
        toast("Cette partie n'existe plus.");
        break;
      case 'notFound':
        this.st = null;
        show(['online-lobby', 'online-wait', 'online-game'], 'online-lobby');
        break;
      case 'error':
        toast(msg.message, 3500);
        break;
    }
  },
  onState(st) {
    const prevLen = this.game.history().length;
    this.st = st;
    this.color = st.color;
    if (this.board.orientation !== st.color) this.board.setOrientation(st.color);
    if (!st.started) {
      $('online-wait-code').textContent = st.code;
      if (this.qrFor !== st.code) { this.qrFor = st.code; renderQR($('online-qr'), this.link()); }
      show(['online-lobby', 'online-wait', 'online-game'], 'online-wait');
      return;
    }
    if ($('online-game').classList.contains('hidden')) {
      show(['online-lobby', 'online-wait', 'online-game'], 'online-game');
      if (!st.moves.length) { toast('La partie commence !'); Sound.play('good'); }
    }
    const g = new Chess();
    for (const m of st.moves) g.move({ from: m.from, to: m.to, promotion: m.promotion });
    const sameAsLocal = g.fen() === this.game.fen();
    this.game = g;
    const last = st.moves[st.moves.length - 1];
    this.board.setLastMove(last ? { from: last.from, to: last.to } : null);
    const anim = !sameAsLocal && st.moves.length === prevLen + 1 && last ? { from: last.from, to: last.to } : null;
    if (anim) Sound.forMove({ captured: g.history({ verbose: true }).pop()?.captured }, g);
    this.board.render(anim);
    renderMoves($('online-moves'), g);
    const myTurn = g.turn() === st.color && !st.result;
    renderStrip($('online-top'), { name: 'Adversaire', avatar: '👤', color: opp(st.color), g, turn: !myTurn && !st.result, connected: st.opponentConnected });
    renderStrip($('online-bottom'), { name: `Toi · code ${st.code}`, avatar: '🙂', color: st.color, g, turn: myTurn });
    $('online-draw-banner').classList.toggle('hidden', !(st.drawOfferBy && st.drawOfferBy !== st.color && !st.result));
    $('online-rematch').classList.toggle('hidden', !st.result);
    $('online-resign').classList.toggle('hidden', !!st.result);
    $('online-draw').classList.toggle('hidden', !!st.result);
    if (st.result) {
      const r = st.result;
      const title = !r.winner ? 'Partie nulle' : r.winner === st.color ? 'Victoire !' : 'Défaite';
      let text = `${title.replace(/ !$/, "")} ${REASONS[r.reason]}.`;
      if (st.rematchBy && st.rematchBy !== st.color) text += ' Ton adversaire veut une revanche !';
      else if (st.rematchBy === st.color) text += ' En attente de la réponse pour la revanche…';
      setStatus($('online-status'), text);
      const key = st.code + ':' + st.moves.length + ':' + r.reason;
      if (this.resultShown !== key) {
        this.resultShown = key;
        Sound.play(r.winner === st.color ? 'good' : 'end');
        modal({ icon: !r.winner ? '🤝' : r.winner === st.color ? '🏆' : '😔', title, text: `Partie terminée ${REASONS[r.reason]}.`, actions: [
          { label: 'Revanche', primary: true, onClick: () => this.send({ type: 'rematch' }) }, { label: 'Fermer' }] });
      }
    } else if (!st.opponentConnected) setStatus($('online-status'), 'Ton adversaire est déconnecté… il peut revenir avec le même code.', true);
    else setStatus($('online-status'), myTurn ? (g.inCheck() ? 'Échec ! À toi de jouer.' : 'À toi de jouer.') : 'Au tour de ton adversaire…', !myTurn);
  },
  userMove(from, to, promotion, dragged) {
    let mv;
    try { mv = this.game.move({ from, to, promotion }); } catch { return; }
    this.board.setLastMove({ from, to });
    Sound.forMove(mv, this.game);
    this.board.render(dragged ? null : { from, to });
    renderMoves($('online-moves'), this.game);
    setStatus($('online-status'), 'Au tour de ton adversaire…', true);
    this.send({ type: 'move', from, to, promotion: mv.promotion });
  },
  leave() {
    this.send({ type: 'leave' });
    if (!this.net.isHost) setTimeout(() => this.net.close(), 300);
    this.session = null;
    this.code = null;
    this.qrFor = null;
    setTimeout(() => { $('online-conn').textContent = ''; }, 350);
    this.st = null;
    this.game = new Chess();
    tabStore.del('onlineSession');
    show(['online-lobby', 'online-wait', 'online-game'], 'online-lobby');
  },
};

// ---------------- démarrage ----------------
Cpu.init();
Lesson.init();
Puzzles.init();
Online.init();
openTab(Online.fromLink ? 'online' : store.get('tab', 'computer'));

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
