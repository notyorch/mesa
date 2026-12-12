// Bus de eventos en memoria por mesa; alimenta el SSE de GET /api/mesas/:id/eventos.
export type EventoMesa = { id: number; nombre: string; datos: Record<string, unknown> };

export class BusEventos {
  #siguiente = 1;
  #oyentes = new Map<string, Set<(e: EventoMesa) => void>>();

  suscribir(mesaId: string, oyente: (e: EventoMesa) => void): () => void {
    const set = this.#oyentes.get(mesaId) ?? new Set();
    set.add(oyente);
    this.#oyentes.set(mesaId, set);
    return () => {
      set.delete(oyente);
      if (set.size === 0) this.#oyentes.delete(mesaId);
    };
  }

  emitir(mesaId: string, nombre: string, datos: Record<string, unknown>, en: string): void {
    const e: EventoMesa = { id: this.#siguiente++, nombre, datos: { mesaId, en, ...datos } };
    for (const oyente of this.#oyentes.get(mesaId) ?? []) {
      try {
        oyente(e);
      } catch {
        // Un cliente roto no debe afectar a los demás.
      }
    }
  }
}
