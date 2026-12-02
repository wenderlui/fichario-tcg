// Plano B da TCGdex: guarda no aparelho as últimas respostas que deram certo. Se a internet ou a
// TCGdex cair, o app mostra a última versão salva (com aviso) em vez de "não consegui buscar".
// Lógica pura: quem guarda de verdade é o AsyncStorage (src/lib/store.tsx); nos testes, um Map.

export type KV = {
  getItem(k: string): Promise<string | null>;
  setItem(k: string, v: string): Promise<void>;
  removeItem(k: string): Promise<void>;
};

export type Saved<T = unknown> = { at: number; value: T };

const PREFIX = 'fichario:tcgdex:';
const INDEX = PREFIX + '_indice';

export class OfflineCache {
  private index: string[] | null = null;

  /**
   * @param max quantas respostas guardar (as mais antigas saem). Uma coleção inteira tem uns 50 KB,
   *   e o navegador guarda uns 5 MB, então 120 cabe com folga.
   * @param maxAgeMs até quanto tempo uma resposta salva ainda serve como plano B (padrão: 30 dias).
   */
  constructor(private kv: KV, private max = 120, private maxAgeMs = 30 * 24 * 60 * 60 * 1000, private now = () => Date.now()) {}

  private async keys(): Promise<string[]> {
    if (this.index) return this.index;
    try { this.index = JSON.parse((await this.kv.getItem(INDEX)) ?? '[]'); } catch { this.index = []; }
    if (!Array.isArray(this.index)) this.index = [];
    return this.index;
  }

  async get<T = unknown>(path: string): Promise<Saved<T> | null> {
    try {
      const raw = await this.kv.getItem(PREFIX + path);
      if (!raw) return null;
      const saved = JSON.parse(raw) as Saved<T>;
      if (typeof saved?.at !== 'number' || this.now() - saved.at > this.maxAgeMs) return null;
      return saved;
    } catch {
      return null;
    }
  }

  /** Nunca lança: se o aparelho estiver cheio, só não guarda (e solta as mais antigas). */
  async set(path: string, value: unknown): Promise<void> {
    try {
      const keys = (await this.keys()).filter((k) => k !== path);
      keys.push(path);
      const drop = keys.splice(0, Math.max(0, keys.length - this.max));
      this.index = keys;
      await Promise.all(drop.map((k) => this.kv.removeItem(PREFIX + k).catch(() => {})));
      try {
        await this.kv.setItem(PREFIX + path, JSON.stringify({ at: this.now(), value }));
      } catch {
        // Sem espaço: solta metade das mais antigas e tenta uma vez mais.
        const half = keys.splice(0, Math.floor(keys.length / 2));
        await Promise.all(half.map((k) => this.kv.removeItem(PREFIX + k).catch(() => {})));
        await this.kv.setItem(PREFIX + path, JSON.stringify({ at: this.now(), value })).catch(() => {});
      }
      await this.kv.setItem(INDEX, JSON.stringify(this.index)).catch(() => {});
    } catch { /* guardar é só um extra */ }
  }
}
