// Jeu en ligne sans serveur : connexion directe entre les deux téléphones (WebRTC via PeerJS).
// Le joueur qui crée la partie est l'« hôte » : il garde l'état officiel de la partie
// (mêmes règles que l'ancien serveur), l'invité lui envoie ses coups.
import { Chess } from '../lib/chess.js';

const PREFIX = 'echecs-academie-v1-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const HEARTBEAT = 4000;
const TIMEOUT = 13000;

const newCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
const newToken = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now());

export class P2PClient {
  /**
   * @param onMessage(msg) messages au format du serveur : joined / state / error / expired
   * @param onStatus(text, ok) état de la connexion
   * @param save(session|null) mémorise la session pour reprendre après un rechargement
   */
  constructor({ onMessage, onStatus, save }) {
    this.onMessage = onMessage;
    this.onStatus = onStatus || (() => {});
    this.save = save || (() => {});
    this.peer = null;
    this.timer = null;
  }

  get available() {
    return typeof window.Peer === 'function';
  }

  // ------------------------------------------------------------ commun
  close() {
    clearInterval(this.timer);
    this.timer = null;
    this.closed = true;
    try { this.conn && this.conn.close(); } catch {}
    try { this.peer && this.peer.destroy(); } catch {}
    this.peer = null;
    this.conn = null;
  }

  makePeer(id) {
    this.closed = false;
    const peer = id ? new window.Peer(id, { debug: 0 }) : new window.Peer({ debug: 0 });
    peer.on('disconnected', () => { if (!this.closed && this.peer === peer) setTimeout(() => { try { peer.reconnect(); } catch {} }, 1500); });
    this.peer = peer;
    return peer;
  }

  /** point d'entrée pour toutes les actions du joueur local */
  send(msg) {
    if (this.isHost) this.hostHandle('host', msg);
    else if (this.conn && this.conn.open) this.conn.send(msg);
    else if (msg.type !== 'ping') this.onMessage({ type: 'error', message: 'Connexion à ton adversaire en cours…' });
  }

  // ------------------------------------------------------------ hôte
  create(color, attempt = 0) {
    this.close();
    const code = newCode();
    const c = color === 'w' || color === 'b' ? color : Math.random() < 0.5 ? 'w' : 'b';
    const room = { code, hostColor: c, hostToken: newToken(), guestToken: null, moves: [], result: null, drawOfferBy: null, rematchBy: null };
    this.startHost(room, attempt);
  }

  startHost(room, attempt = 0, resuming = false) {
    this.isHost = true;
    this.room = room;
    this.game = new Chess();
    for (const m of room.moves) this.game.move(m);
    this.guestSeen = 0;
    this.onStatus('Connexion au service de mise en relation…', false);
    const peer = this.makePeer(PREFIX + room.code);
    peer.on('open', () => {
      this.onStatus('🟢 Prêt : en attente de ton adversaire', true);
      this.persist();
      this.deliver('host', { type: 'joined', code: room.code, color: room.hostColor, token: room.hostToken });
      this.broadcast();
    });
    peer.on('connection', (conn) => this.acceptGuest(conn));
    peer.on('error', (err) => {
      if (this.peer !== peer) return;
      if (err.type === 'unavailable-id') {
        // code déjà utilisé (ou ancienne connexion pas encore libérée après un rechargement)
        if (resuming && attempt < 8) setTimeout(() => this.peer === peer && this.startHost(room, attempt + 1, true), 2500);
        else if (!resuming && attempt < 5) this.create(room.hostColor, attempt + 1);
        else this.onMessage({ type: 'error', message: 'Impossible de créer la partie, réessaie.' });
      } else if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error' || err.type === 'socket-closed') {
        this.onStatus('🔴 Pas de connexion Internet', false);
      } else if (err.type === 'browser-incompatible') {
        this.onMessage({ type: 'error', message: 'Ton navigateur ne permet pas le jeu en ligne.' });
      }
    });
    clearInterval(this.timer);
    this.timer = setInterval(() => this.hostTick(), HEARTBEAT);
  }

  acceptGuest(conn) {
    conn.on('data', (msg) => {
      if (!msg || typeof msg.type !== 'string') return;
      if (msg.type === 'join' || msg.type === 'rejoin') {
        const r = this.room;
        const ok = msg.type === 'join' ? !r.guestToken : msg.token && msg.token === r.guestToken;
        if (!ok) {
          conn.send(msg.type === 'join' ? { type: 'error', message: 'Cette partie est déjà complète.' } : { type: 'expired' });
          setTimeout(() => conn.close(), 500);
          return;
        }
        if (this.conn && this.conn !== conn) try { this.conn.close(); } catch {}
        this.conn = conn;
        if (!r.guestToken) r.guestToken = newToken();
        this.guestSeen = Date.now();
        this.persist();
        conn.send({ type: 'joined', code: r.code, color: this.guestColor(), token: r.guestToken });
        this.broadcast();
        return;
      }
      if (conn !== this.conn) return;
      this.guestSeen = Date.now();
      this.hostHandle('guest', msg);
    });
    conn.on('close', () => {
      if (conn === this.conn) { this.guestSeen = 0; this.broadcast(); }
    });
  }

  guestColor() { return this.room.hostColor === 'w' ? 'b' : 'w'; }
  colorOf(who) { return who === 'host' ? this.room.hostColor : this.guestColor(); }
  whoIs(color) { return color === this.room.hostColor ? 'host' : 'guest'; }
  guestConnected() { return !!(this.conn && this.conn.open && Date.now() - this.guestSeen < TIMEOUT); }

  hostTick() {
    if (this.conn && this.conn.open) this.conn.send({ type: 'ping' });
    const now = this.guestConnected();
    if (now !== this.lastGuestState) { this.lastGuestState = now; this.broadcast(); }
  }

  deliver(who, msg) {
    if (who === 'host') setTimeout(() => this.onMessage(msg), 0);
    else if (this.conn && this.conn.open) this.conn.send(msg);
  }

  persist() {
    this.save({ host: true, room: this.room });
  }

  broadcast() {
    const r = this.room;
    const started = !!r.guestToken;
    const moves = this.game.history({ verbose: true }).map((m) => ({ from: m.from, to: m.to, promotion: m.promotion, san: m.san }));
    const base = { type: 'state', code: r.code, moves, fen: this.game.fen(), result: r.result, started, drawOfferBy: r.drawOfferBy, rematchBy: r.rematchBy };
    this.deliver('host', { ...base, color: r.hostColor, opponentConnected: this.guestConnected() });
    this.deliver('guest', { ...base, color: this.guestColor(), opponentConnected: true });
  }

  checkGameOver() {
    const g = this.game;
    if (!g.isGameOver()) return;
    if (g.isCheckmate()) this.room.result = { winner: g.turn() === 'w' ? 'b' : 'w', reason: 'checkmate' };
    else if (g.isStalemate()) this.room.result = { winner: null, reason: 'stalemate' };
    else if (g.isThreefoldRepetition()) this.room.result = { winner: null, reason: 'repetition' };
    else if (g.isInsufficientMaterial()) this.room.result = { winner: null, reason: 'material' };
    else this.room.result = { winner: null, reason: 'fifty' };
  }

  hostHandle(who, msg) {
    const r = this.room;
    if (!r) return;
    const color = this.colorOf(who);
    const err = (message) => this.deliver(who, { type: 'error', message });
    switch (msg.type) {
      case 'move': {
        if (r.result) return;
        if (!r.guestToken) return err("En attente de l'adversaire.");
        if (this.game.turn() !== color) { this.broadcast(); return err("Ce n'est pas ton tour."); }
        try {
          const m = this.game.move({ from: msg.from, to: msg.to, promotion: msg.promotion || 'q' });
          r.moves.push({ from: m.from, to: m.to, promotion: m.promotion });
        } catch {
          this.broadcast();
          return err('Coup illégal.');
        }
        r.drawOfferBy = null;
        this.checkGameOver();
        break;
      }
      case 'resign':
        if (r.result || !r.guestToken) return;
        r.result = { winner: color === 'w' ? 'b' : 'w', reason: 'resign' };
        break;
      case 'offerDraw':
        if (r.result) return;
        r.drawOfferBy = color;
        break;
      case 'answerDraw':
        if (r.result || !r.drawOfferBy || r.drawOfferBy === color) return;
        if (msg.accept) r.result = { winner: null, reason: 'agreement' };
        r.drawOfferBy = null;
        break;
      case 'rematch':
        if (!r.result) return;
        if (r.rematchBy && r.rematchBy !== color) {
          r.hostColor = r.hostColor === 'w' ? 'b' : 'w';
          r.moves = [];
          r.result = null;
          r.rematchBy = null;
          r.drawOfferBy = null;
          this.game = new Chess();
          this.deliver('host', { type: 'joined', code: r.code, color: r.hostColor, token: r.hostToken });
          this.deliver('guest', { type: 'joined', code: r.code, color: this.guestColor(), token: r.guestToken });
        } else r.rematchBy = color;
        break;
      case 'leave':
        if (who === 'guest') {
          if (!r.result && r.moves.length) r.result = { winner: r.hostColor, reason: 'left' };
          this.guestSeen = 0;
        } else {
          if (this.conn && this.conn.open) {
            if (!r.result && r.moves.length) r.result = { winner: this.guestColor(), reason: 'left' };
            this.broadcast();
            this.conn.send({ type: 'hostLeft' });
          }
          this.save(null);
          setTimeout(() => this.close(), 300);
          return;
        }
        break;
      default:
        return;
    }
    this.persist();
    this.broadcast();
  }

  // ------------------------------------------------------------ invité
  join(code, token = null) {
    this.close();
    this.isHost = false;
    this.code = code;
    this.token = token;
    this.hostSeen = 0;
    this.onStatus('Recherche de la partie…', false);
    const peer = this.makePeer(null);
    peer.on('open', () => this.connectToHost());
    peer.on('error', (err) => {
      if (this.peer !== peer) return;
      if (err.type === 'peer-unavailable') {
        if (this.token) {
          // l'hôte a peut-être juste rechargé sa page : on réessaie
          this.onStatus("L'hôte est injoignable, nouvelle tentative…", false);
          this.retryLater();
        } else {
          this.onMessage({ type: 'error', message: 'Aucune partie avec ce code (vérifie le code, ou demande à ton ami de garder l’appli ouverte).' });
          this.onMessage({ type: 'notFound' });
          this.close();
        }
      } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(err.type)) {
        this.onStatus('🔴 Pas de connexion Internet', false);
        this.retryLater();
      }
    });
    clearInterval(this.timer);
    this.timer = setInterval(() => this.guestTick(), HEARTBEAT);
  }

  retryLater() {
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => { if (!this.closed && !this.isHost) this.connectToHost(); }, 3000);
  }

  connectToHost() {
    if (!this.peer || this.peer.destroyed) return;
    if (this.peer.disconnected) { try { this.peer.reconnect(); } catch {} this.retryLater(); return; }
    const conn = this.peer.connect(PREFIX + this.code, { reliable: true });
    conn.on('open', () => {
      if (this.conn && this.conn !== conn) try { this.conn.close(); } catch {}
      this.conn = conn;
      this.hostSeen = Date.now();
      this.onStatus('🟢 Connecté à ton adversaire', true);
      conn.send(this.token ? { type: 'rejoin', token: this.token } : { type: 'join' });
    });
    conn.on('data', (msg) => {
      if (conn !== this.conn) return;
      this.hostSeen = Date.now();
      if (!msg || msg.type === 'ping') return;
      if (msg.type === 'joined') { this.token = msg.token; this.save({ host: false, code: this.code, token: msg.token }); }
      if (msg.type === 'expired') { this.save(null); this.close(); }
      if (msg.type === 'hostLeft') { this.save(null); setTimeout(() => this.close(), 200); }
      this.onMessage(msg);
    });
    conn.on('close', () => {
      if (conn !== this.conn || this.closed) return;
      this.hostSeen = 0;
      this.onMessage({ type: 'hostStatus', connected: false });
      this.retryLater();
    });
  }

  guestTick() {
    if (this.closed) return;
    if (this.conn && this.conn.open) this.conn.send({ type: 'ping' });
    const connected = this.conn && this.conn.open && Date.now() - this.hostSeen < TIMEOUT;
    if (!connected && this.wasConnected) this.onMessage({ type: 'hostStatus', connected: false });
    if (!connected && this.token) { this.onStatus('Reconnexion à ton adversaire…', false); this.connectToHost(); }
    if (connected && !this.wasConnected) this.onMessage({ type: 'hostStatus', connected: true });
    this.wasConnected = connected;
  }

  /** reprend une session après un rechargement de la page */
  resume(session) {
    if (session.host) this.startHost(session.room, 0, true);
    else this.join(session.code, session.token);
  }
}
