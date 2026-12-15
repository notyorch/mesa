// Cómo se cobró cada parte de una mesa. Una sola fuente para las analíticas y la API de salida al POS (#36).
import type { MesaCompleta } from "../db.ts";

export const MEDIOS = ["codi_push", "codi_enlace", "codi_qr", "cubierto_por_comensal", "efectivo", "tarjeta"] as const;
export type Medio = (typeof MEDIOS)[number];

/** CoDi = todo lo que pasó por Pey, incluido lo que otro comensal cubrió. Tradicional = lo que cobró el mesero. */
export const esCodi = (m: Medio) => m !== "efectivo" && m !== "tarjeta";

export type Pago = {
  /** De quién es la parte de la cuenta que se saldó. */
  comensalId: string;
  /** Quién puso el dinero; distinto de `comensalId` solo cuando otro comensal cubrió (R7). */
  pagadoPorComensalId: string;
  /** null en un cobro tradicional: no hay cobro de Pey. */
  cobroId: string | null;
  medio: Medio;
  montoCentavos: number;
  consumoCentavos: number;
  propinaCentavos: number;
  /** null en un cobro tradicional: Mesa no guarda cuándo lo registró el mesero. */
  pagadoEn: string | null;
};

function medioDe(c: MesaCompleta["cobros"][number]): Medio {
  if (c.cubreCobroId) return "cubierto_por_comensal";
  const m = c.medio ?? (c.enlace ? "link" : "qr");
  return m === "push_notification" ? "codi_push" : m === "link" ? "codi_enlace" : "codi_qr";
}

/** Pagos que cuentan para R6: cobros `pagado` sin reembolso pendiente y coberturas tradicionales activas. */
export function pagosDe(d: MesaCompleta): Pago[] {
  const pagos: Pago[] = [];
  for (const c of d.cobros) {
    if (c.estado !== "pagado" || c.requiereReembolso) continue;
    const origen = c.cubreCobroId ? d.cobros.find((o) => o.id === c.cubreCobroId) : undefined;
    pagos.push({
      comensalId: origen?.comensalId ?? c.comensalId, pagadoPorComensalId: c.comensalId, cobroId: c.id, medio: medioDe(c),
      montoCentavos: c.montoCentavos, consumoCentavos: c.consumoCentavos, propinaCentavos: c.propinaCentavos, pagadoEn: c.pagadoEn,
    });
  }
  for (const k of d.coberturas) {
    if (k.tipo !== "tradicional" || !k.activa || !k.metodo) continue;
    const o = d.cobros.find((x) => x.id === k.cobroOrigenId);
    if (!o) continue;
    pagos.push({
      comensalId: o.comensalId, pagadoPorComensalId: o.comensalId, cobroId: null, medio: k.metodo,
      montoCentavos: o.montoCentavos, consumoCentavos: o.consumoCentavos, propinaCentavos: o.propinaCentavos, pagadoEn: null,
    });
  }
  return pagos;
}
