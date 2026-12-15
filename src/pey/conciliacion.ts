// Conciliación por consulta (#9): respaldo del webhook. Cada `cadaSeg` segundos pregunta a Pey por los pagos de los cobros
// pendientes (y de los vencidos hace menos de 1 hora, por si el pago llega tarde) con `GET /transaction/{id}` (push), `GET /transaction/codi/qr/{id}` (QR)
// o `GET /payment-link/{id}` (link) (docs/pey.md §4) y, si hay una transacción PAID, llama a `servicio.registrarPago` con la MISMA llave que el webhook
// (`tx:<transactionId>`, docs/pey.md §8c): el pago se aplica una sola vez venga por el webhook o por la consulta.
// Solo se usa en modo real. Nunca se registra el cuerpo de una respuesta ni la API key.

import type { Servicio } from "../api/servicio.ts";
import { ErrorPey, type ClientePey } from "./cliente.ts";
import { claveDePago } from "./webhook.ts";

export const CONSULTA_CADA_SEG_POR_OMISION = 15;
export const MAX_CONSULTAS_POR_CICLO = 10; // Pey no documenta su límite (docs/pey.md §7): se reparte la carga.
export const VENCIDOS_MAX_MS = 3_600_000;
const RETROCESO_MAX_MS = 5 * 60_000;

/** `PEY_CONSULTA_CADA_SEG`: vacío = 15; 0 = apagada; otra cosa que no sea un entero >= 0 es un error de arranque. */
export function leerConsultaCadaSeg(valor: string | undefined): number {
  if (valor === undefined || valor.trim() === "") return CONSULTA_CADA_SEG_POR_OMISION;
  const n = Number(valor);
  if (!Number.isInteger(n) || n < 0) throw new Error(`PEY_CONSULTA_CADA_SEG inválido: "${valor.slice(0, 20)}". Usa un entero de segundos; 0 la apaga.`);
  return n;
}

export type ResumenConciliacion = { consultados: number; pagos: number; limitado: boolean; errores: number };

export type OpcionesConciliacion = {
  servicio: Pick<Servicio, "cobrosAConciliar" | "registrarPago">;
  cliente: Pick<ClientePey, "consultarQr" | "consultarEnlace" | "consultarTransaccion">;
  cadaMs: number;
  reloj?: () => Date;
  log?: (m: string) => void;
};

export function crearConciliador(op: OpcionesConciliacion) {
  const reloj = op.reloj ?? (() => new Date());
  const log = op.log ?? ((m: string) => console.log(m));
  const ultima = new Map<string, number>(); // peyId -> última consulta: se consulta primero al más atrasado
  let pausadoHasta = 0;
  let fallos429 = 0;
  let ocupado = false;

  async function tick(): Promise<ResumenConciliacion> {
    const r: ResumenConciliacion = { consultados: 0, pagos: 0, limitado: false, errores: 0 };
    if (ocupado || reloj().getTime() < pausadoHasta) return r;
    ocupado = true;
    try {
      const todos = op.servicio.cobrosAConciliar(VENCIDOS_MAX_MS);
      const vivos = new Set(todos.map((c) => c.peyId));
      for (const k of ultima.keys()) if (!vivos.has(k)) ultima.delete(k);
      const turno = [...todos].sort((a, b) => (ultima.get(a.peyId) ?? 0) - (ultima.get(b.peyId) ?? 0)).slice(0, MAX_CONSULTAS_POR_CICLO);
      for (const c of turno) {
        ultima.set(c.peyId, reloj().getTime());
        r.consultados++;
        let txs: { id: string; estado: string; montoCentavos: number | null; comisionCentavos?: number | null; pagadoEn?: number | null; rastreo?: string | null; banco?: string | null; metodo?: string | null }[];
        try {
          // Un cobro usa un solo medio: el push se consulta con `GET /transaction/{id}`; el link con `GET /payment-link/{id}` (solo trae transacciones pagadas).
          txs = c.medio === "push_notification"
            ? [await op.cliente.consultarTransaccion(c.peyId)]
            : c.medio === "link"
              ? (await op.cliente.consultarEnlace(c.peyId)).transacciones.map((t) => ({ id: t.id, estado: "PAID", montoCentavos: t.montoCentavos, comisionCentavos: t.comisionCentavos, pagadoEn: t.pagadoEn, rastreo: t.rastreo, banco: t.banco, metodo: t.metodo }))
              : await op.cliente.consultarQr(c.peyId);
        } catch (e) {
          if (e instanceof ErrorPey && e.status === 429) {
            // Retroceso exponencial: cadaMs * 2^n, con tope de 5 minutos. El resto del ciclo se salta.
            fallos429++;
            pausadoHasta = reloj().getTime() + Math.min(RETROCESO_MAX_MS, op.cadaMs * 2 ** fallos429);
            r.limitado = true;
            log(`Conciliación: Pey respondió 429; pausa hasta ${new Date(pausadoHasta).toISOString()}.`);
            return r;
          }
          r.errores++;
          log(`Conciliación: falló la consulta del cobro ${c.cobroId}: ${e instanceof Error ? e.message.slice(0, 200) : "error"}`);
          continue;
        }
        fallos429 = 0;
        // Pey los da del más reciente al más antiguo: se aplican del más antiguo; el primero cuenta y los demás son duplicados.
        for (const t of [...txs].reverse()) {
          if (t.estado !== "PAID" || t.montoCentavos === null || t.montoCentavos <= 0) continue;
          const res = op.servicio.registrarPago(c.cobroId, claveDePago(t.id, `consulta:${c.cobroId}`), { montoCentavos: t.montoCentavos, comisionCentavos: t.comisionCentavos, pago: { transaccionId: t.id, rastreo: t.rastreo, banco: t.banco, pagadoEnSeg: t.pagadoEn, metodo: t.metodo } });
          if (res.resultado === "repetido" || res.resultado === "no_encontrado") continue;
          r.pagos++;
          log(`Conciliación: pago ${t.id.slice(0, 40)} del cobro ${c.cobroId} → ${res.resultado}${res.mesaCerrada ? " (mesa cerrada)" : ""}.`);
        }
      }
      return r;
    } finally {
      ocupado = false;
    }
  }

  return { tick };
}

/** Arranca el reloj. `cadaSeg` = 0 no arranca nada. Un ciclo que falla se registra y el siguiente sigue. */
export function iniciarConciliacion(op: OpcionesConciliacion & { cadaSeg: number }): { detener: () => void; tick: () => Promise<ResumenConciliacion> } {
  const c = crearConciliador(op);
  if (op.cadaSeg <= 0) return { detener() {}, tick: c.tick };
  const log = op.log ?? ((m: string) => console.log(m));
  const t = setInterval(() => void c.tick().catch((e) => log(`Conciliación falló: ${e instanceof Error ? e.message.slice(0, 200) : "error"}`)), op.cadaSeg * 1000);
  t.unref();
  return { detener: () => clearInterval(t), tick: c.tick };
}
