// Échiquier interactif tactile : toucher-toucher ou glisser-déposer
import { pieceUrl } from './pieces.js';

const FILES = 'abcdefgh';

export class Board {
  /**
   * @param {HTMLElement} el conteneur
   * @param {object} o options : getGame() -> instance chess.js, canMove(color) -> bool, onMove(from,to,promo)
   */
  constructor(el, o) {
    this.el = el;
    this.o = o;
    this.orientation = 'w';
    this.selected = null;
    this.lastMove = null;
    this.marks = {};
    this.arrows = [];
    el.classList.add('board');
    el.innerHTML = '';
    this.grid = document.createElement('div');
    this.grid.className = 'grid';
    el.appendChild(this.grid);
    this.squares = {};
    for (let i = 0; i < 64; i++) {
      const sq = document.createElement('div');
      sq.className = 'sq';
      this.grid.appendChild(sq);
    }
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('viewBox', '0 0 800 800');
    this.svg.classList.add('arrows');
    el.appendChild(this.svg);
    this.promo = document.createElement('div');
    this.promo.className = 'promo hidden';
    el.appendChild(this.promo);
    this.layout();
    el.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('pointermove', (e) => this.onMoveEvt(e), { passive: false });
    window.addEventListener('pointerup', (e) => this.onUp(e));
    window.addEventListener('pointercancel', () => this.cancelDrag());
  }

  layout() {
    const cells = this.grid.children;
    this.squares = {};
    for (let i = 0; i < 64; i++) {
      const row = i >> 3, col = i & 7;
      const file = this.orientation === 'w' ? col : 7 - col;
      const rank = this.orientation === 'w' ? 8 - row : row + 1;
      const name = FILES[file] + rank;
      const cell = cells[i];
      cell.dataset.sq = name;
      cell.className = 'sq ' + ((file + rank) % 2 === 0 ? 'dark' : 'light');
      cell.innerHTML = '';
      if (col === 0) cell.insertAdjacentHTML('beforeend', `<span class="coord rank">${rank}</span>`);
      if (row === 7) cell.insertAdjacentHTML('beforeend', `<span class="coord file">${FILES[file]}</span>`);
      this.squares[name] = cell;
    }
  }

  setOrientation(c) {
    if (c === this.orientation) return;
    this.orientation = c;
    this.layout();
    this.render();
  }

  get game() {
    return this.o.getGame();
  }

  /** met à jour l'affichage (animate = {from,to} pour animer un coup) */
  render(animate) {
    const g = this.game;
    const board = g.board();
    for (const name in this.squares) {
      const cell = this.squares[name];
      let p = cell.querySelector('.piece');
      const f = FILES.indexOf(name[0]), r = +name[1];
      const data = board[8 - r][f];
      if (data) {
        if (!p) {
          p = document.createElement('div');
          p.className = 'piece';
          cell.appendChild(p);
        }
        const url = pieceUrl(data.color, data.type);
        if (p.dataset.url !== url) {
          p.style.backgroundImage = `url("${url}")`;
          p.dataset.url = url;
        }
        p.style.transform = '';
        p.style.transition = '';
      } else if (p) p.remove();
      cell.classList.remove('last', 'check', 'sel', 'dest', 'capt', 'mark-good', 'mark-bad', 'mark-hint', 'mark-info');
    }
    if (this.lastMove) {
      this.squares[this.lastMove.from]?.classList.add('last');
      this.squares[this.lastMove.to]?.classList.add('last');
    }
    if (g.inCheck()) {
      const king = this.findKing(g.turn());
      if (king) this.squares[king].classList.add('check');
    }
    for (const [sq, cls] of Object.entries(this.marks)) this.squares[sq]?.classList.add('mark-' + cls);
    if (this.selected) this.showSelection();
    this.drawArrows();
    if (animate) this.animate(animate.from, animate.to);
  }

  findKing(color) {
    const b = this.game.board();
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const d = b[r][f];
      if (d && d.type === 'k' && d.color === color) return FILES[f] + (8 - r);
    }
    return null;
  }

  animate(from, to) {
    const p = this.squares[to]?.querySelector('.piece');
    const a = this.squares[from], b = this.squares[to];
    if (!p || !a || !b) return;
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    p.style.transition = 'none';
    p.style.transform = `translate(${ra.left - rb.left}px, ${ra.top - rb.top}px)`;
    p.getBoundingClientRect();
    p.style.transition = 'transform .18s ease-out';
    p.style.transform = '';
  }

  setLastMove(m) { this.lastMove = m; }
  setMarks(m) { this.marks = m || {}; this.render(); }
  setArrows(a) { this.arrows = a || []; this.drawArrows(); }

  drawArrows() {
    const pos = (sq) => {
      const f = FILES.indexOf(sq[0]), r = +sq[1] - 1;
      const x = this.orientation === 'w' ? f : 7 - f;
      const y = this.orientation === 'w' ? 7 - r : r;
      return [x * 100 + 50, y * 100 + 50];
    };
    let html = '<defs>';
    const colors = { good: '#2f9e44', bad: '#e03131', hint: '#1c7ed6', info: '#f08c00' };
    for (const [k, c] of Object.entries(colors)) {
      html += `<marker id="ah-${k}" markerWidth="4" markerHeight="4" refX="2.2" refY="2" orient="auto"><path d="M0,0 L4,2 L0,4 z" fill="${c}"/></marker>`;
    }
    html += '</defs>';
    for (const a of this.arrows) {
      const [x1, y1] = pos(a.from), [x2, y2] = pos(a.to);
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
      const ex = x2 - (dx / len) * 30, ey = y2 - (dy / len) * 30;
      const c = colors[a.color || 'hint'];
      html += `<line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke="${c}" stroke-width="16" stroke-linecap="round" opacity=".8" marker-end="url(#ah-${a.color || 'hint'})"/>`;
    }
    this.svg.innerHTML = html;
  }

  // ---------- interactions ----------
  squareAt(x, y) {
    const r = this.grid.getBoundingClientRect();
    if (x < r.left || y < r.top || x >= r.right || y >= r.bottom) return null;
    const col = Math.floor(((x - r.left) / r.width) * 8), row = Math.floor(((y - r.top) / r.height) * 8);
    return this.grid.children[row * 8 + col]?.dataset.sq || null;
  }

  canPick(sq) {
    const g = this.game;
    const p = g.get(sq);
    if (!p || p.color !== g.turn()) return false;
    return this.o.canMove ? this.o.canMove(p.color) : true;
  }

  destsFrom(sq) {
    return this.game.moves({ square: sq, verbose: true });
  }

  select(sq) {
    this.selected = sq;
    this.render();
  }

  showSelection() {
    const sq = this.selected;
    this.squares[sq]?.classList.add('sel');
    for (const m of this.destsFrom(sq)) this.squares[m.to]?.classList.add(m.captured ? 'capt' : 'dest');
  }

  onDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    if (!this.promo.classList.contains('hidden')) return;
    const sq = this.squareAt(e.clientX, e.clientY);
    if (!sq) return;
    if (this.selected && sq !== this.selected && this.destsFrom(this.selected).some((m) => m.to === sq)) {
      e.preventDefault();
      this.tryMove(this.selected, sq);
      return;
    }
    if (this.canPick(sq)) {
      e.preventDefault();
      const already = this.selected === sq;
      this.select(sq);
      const piece = this.squares[sq].querySelector('.piece');
      this.drag = { sq, x: e.clientX, y: e.clientY, piece, moving: false, already };
    } else if (this.selected) {
      this.selected = null;
      this.render();
    }
  }

  onMoveEvt(e) {
    const d = this.drag;
    if (!d) return;
    if (!d.moving && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
    e.preventDefault();
    if (!d.moving) {
      d.moving = true;
      const size = this.squares[d.sq].getBoundingClientRect().width;
      d.ghost = d.piece.cloneNode();
      d.ghost.className = 'piece ghost';
      d.ghost.style.width = d.ghost.style.height = size * 1.15 + 'px';
      document.body.appendChild(d.ghost);
      d.piece.style.opacity = '0.3';
      d.size = size * 1.15;
    }
    d.ghost.style.transform = `translate(${e.clientX - d.size / 2}px, ${e.clientY - d.size * 0.75}px)`;
    const over = this.squareAt(e.clientX, e.clientY);
    for (const c of this.grid.querySelectorAll('.hover')) c.classList.remove('hover');
    if (over) this.squares[over].classList.add('hover');
  }

  onUp(e) {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    for (const c of this.grid.querySelectorAll('.hover')) c.classList.remove('hover');
    if (d.ghost) d.ghost.remove();
    if (d.piece) d.piece.style.opacity = '';
    if (d.moving) {
      const to = this.squareAt(e.clientX, e.clientY);
      if (to && to !== d.sq && this.destsFrom(d.sq).some((m) => m.to === to)) this.tryMove(d.sq, to, true);
      else this.render();
    } else if (d.already) {
      // second toucher sur la même pièce : désélection
      this.selected = null;
      this.render();
    }
  }

  cancelDrag() {
    const d = this.drag;
    if (!d) return;
    if (d.ghost) d.ghost.remove();
    if (d.piece) d.piece.style.opacity = '';
    this.drag = null;
  }

  async tryMove(from, to, dragged) {
    const moves = this.destsFrom(from).filter((m) => m.to === to);
    if (!moves.length) return;
    let promo;
    if (moves[0].promotion) {
      promo = await this.askPromotion(this.game.turn(), to);
      if (!promo) { this.selected = null; this.render(); return; }
    }
    this.selected = null;
    this.o.onMove(from, to, promo, dragged);
  }

  askPromotion(color, to) {
    return new Promise((resolve) => {
      this.promo.innerHTML = '';
      for (const t of ['q', 'r', 'b', 'n']) {
        const b = document.createElement('button');
        b.style.backgroundImage = `url("${pieceUrl(color, t)}")`;
        b.setAttribute('aria-label', { q: 'Dame', r: 'Tour', b: 'Fou', n: 'Cavalier' }[t]);
        b.onclick = (ev) => { ev.stopPropagation(); this.promo.classList.add('hidden'); resolve(t); };
        this.promo.appendChild(b);
      }
      const cancel = document.createElement('button');
      cancel.className = 'cancel';
      cancel.textContent = '✕';
      cancel.onclick = (ev) => { ev.stopPropagation(); this.promo.classList.add('hidden'); resolve(null); };
      this.promo.appendChild(cancel);
      this.promo.classList.remove('hidden');
    });
  }

  clearSelection() {
    this.selected = null;
  }
}
