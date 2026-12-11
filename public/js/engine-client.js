// Interface asynchrone vers le Web Worker du moteur
export class EngineClient {
  constructor() {
    this.seq = 0;
    this.pending = new Map();
    this.spawn();
  }
  spawn() {
    this.worker = new Worker(new URL('./engine-worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }) => {
      const p = this.pending.get(data.id);
      if (!p) return;
      this.pending.delete(data.id);
      if (data.error) p.reject(new Error(data.error));
      else p.resolve(data.res);
    };
  }
  request(cmd, fen, opts = {}, history = []) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ id, cmd, fen, opts, history });
    });
  }
  /** interrompt tout calcul en cours (les promesses en attente sont rejetées) */
  cancel() {
    if (!this.pending.size) return;
    this.worker.terminate();
    for (const p of this.pending.values()) p.reject(new Error('cancelled'));
    this.pending.clear();
    this.spawn();
  }
  play(fen, level, ply, history) { return this.request('play', fen, { level, ply }, history); }
  best(fen, opts, history) { return this.request('best', fen, opts, history); }
  analyse(fen, opts, history) { return this.request('analyse', fen, opts, history); }
}
