// R6, R7 y R9 como funciones puras (sin base de datos ni reloj). Todo en centavos enteros.
// Los cobros llegan en orden cronológico: el último de un comensal es el más reciente.
import type { Cobro } from "../tipos.ts";
import type { Cuenta } from "./cuenta.ts";

export type CobroRegla = Pick<Cobro, "id" | "comensalId" | "montoCentavos" | "estado" | "cubreCobroId" | "requiereReembolso">;

/** Quién cubrió un faltante (R7). `activa: false` = anulada porque el cobro de cobertura falló. */
export type CoberturaRegla = {
  cobroOrigenId: string;
  tipo: "comensal" | "tradicional";
  /** Cobro de cobertura (tipo "comensal"). */
  cobroId: string | null;
  comensalId: string | null;
  metodo: "efectivo" | "tarjeta" | null;
  activa: boolean;
};

export class ErrorRegla extends Error {
  codigo: string;
  constructor(codigo: string, mensaje: string) {
    super(mensaje);
    this.codigo = codigo;
  }
}

const cobertura = (coberturas: CoberturaRegla[], cobroOrigenId: string) =>
  coberturas.find((c) => c.cobroOrigenId === cobroOrigenId && c.activa) ?? null;

/** El cobro propio más reciente que no fue cancelado. Los cobros de cobertura no cuentan. */
export function cobroVigente(cobros: CobroRegla[], comensalId: string): CobroRegla | null {
  const propios = cobros.filter((c) => c.comensalId === comensalId && c.cubreCobroId === null && c.estado !== "cancelado");
  return propios.at(-1) ?? null;
}

/** ¿La cobertura activa de este faltante ya está pagada (cobro de cobertura pagado) o es tradicional? */
function coberturaSatisfecha(origenId: string, cobros: CobroRegla[], coberturas: CoberturaRegla[]): boolean {
  const cob = cobertura(coberturas, origenId);
  if (!cob) return false;
  if (cob.tipo === "tradicional") return true;
  const pago = cobros.find((c) => c.id === cob.cobroId);
  return pago?.estado === "pagado" && !pago.requiereReembolso;
}

/**
 * ¿Es un cobro propio cuyo dinero no sirve (vencido, con error, o pagado tarde sin hacer falta) y que tiene
 * una cobertura activa? Un pago tardío (`requiereReembolso`) no borra la cobertura: el faltante sigue siendo
 * el mismo y lo que cuenta es su cobertura (R6), no el pago tardío.
 */
export function esFaltanteConCobertura(v: CobroRegla | null, coberturas: CoberturaRegla[]): boolean {
  if (!v) return false;
  const sinDinero = v.estado === "expirado" || v.estado === "error" || (v.estado === "pagado" && v.requiereReembolso);
  return sinDinero && cobertura(coberturas, v.id) !== null;
}

export type EstadoParte = "sin_cobro" | "pendiente" | "pagado" | "faltante" | "cubierto";

/** Estado de la parte de un comensal frente a la cuenta actual. */
export function estadoParte(
  comensalId: string,
  totalCentavos: number,
  listo: boolean,
  cobros: CobroRegla[],
  coberturas: CoberturaRegla[],
): EstadoParte {
  if (!listo) return "sin_cobro";
  if (totalCentavos === 0) return "pagado";
  const v = cobroVigente(cobros, comensalId);
  // Un cobro con otro monto no cubre la cuenta actual (R9: debe regenerarse).
  if (!v || v.montoCentavos !== totalCentavos) return "sin_cobro";
  if (v.estado === "pagado" && !v.requiereReembolso) return "pagado";
  if (v.estado === "pendiente") return "pendiente";
  if (v.estado === "expirado" || v.estado === "error" || (v.estado === "pagado" && v.requiereReembolso && cobertura(coberturas, v.id))) {
    return coberturaSatisfecha(v.id, cobros, coberturas) ? "cubierto" : "faltante";
  }
  return "sin_cobro";
}

export type Cierre = {
  cerrada: boolean;
  /** Suma de los totales ya satisfechos (pagados o cubiertos). */
  cubiertoCentavos: number;
  faltaCentavos: number;
  partes: Record<string, EstadoParte>;
};

/** R6: cierra solo si todos están "Listo" y cada parte está pagada o cubierta (cuenta más propinas al 100 %). */
export function estadoCierre(entrada: {
  cuenta: Cuenta;
  listos: Set<string>;
  cobros: CobroRegla[];
  coberturas: CoberturaRegla[];
}): Cierre {
  const { cuenta, listos, cobros, coberturas } = entrada;
  const partes: Record<string, EstadoParte> = {};
  let cubierto = 0;
  for (const c of cuenta.comensales) {
    const e = estadoParte(c.comensalId, c.totalCentavos, listos.has(c.comensalId), cobros, coberturas);
    partes[c.comensalId] = e;
    if (e === "pagado" || e === "cubierto") cubierto += c.totalCentavos;
  }
  const todos = cuenta.comensales.length > 0 && cuenta.comensales.every((c) => partes[c.comensalId] === "pagado" || partes[c.comensalId] === "cubierto");
  return { cerrada: todos && cubierto === cuenta.totalCentavos, cubiertoCentavos: cubierto, faltaCentavos: Math.max(0, cuenta.totalCentavos - cubierto), partes };
}

export type FaltanteRegla = { cobroId: string; comensalId: string; montoCentavos: number; cobertura: CoberturaRegla | null };

/** R7: cobros vigentes vencidos o con error de comensales que siguen "Listo", con su cobertura si la hay. */
export function faltantes(comensalIds: string[], listos: Set<string>, cobros: CobroRegla[], coberturas: CoberturaRegla[]): FaltanteRegla[] {
  const res: FaltanteRegla[] = [];
  for (const id of comensalIds) {
    const v = cobroVigente(cobros, id);
    if (!v || !listos.has(id)) continue;
    const vencido = v.estado === "expirado" || v.estado === "error";
    // Un pago tardío sobre un faltante ya cubierto sigue mostrándose como faltante cubierto.
    if (!vencido && !esFaltanteConCobertura(v, coberturas)) continue;
    res.push({ cobroId: v.id, comensalId: id, montoCentavos: v.montoCentavos, cobertura: cobertura(coberturas, v.id) });
  }
  return res;
}

/**
 * R7: reasigna el faltante a quien lo cubre. Devuelve el cobro nuevo que debe crearse
 * (a nombre de quien cubre, por el mismo monto). Lanza `faltante_invalido` si no se puede.
 */
export function reasignarFaltante(
  faltantesActuales: FaltanteRegla[],
  cobroOrigenId: string,
  cubridorId: string,
): { comensalId: string; montoCentavos: number; cubreCobroId: string } {
  const f = faltantesActuales.find((x) => x.cobroId === cobroOrigenId);
  if (!f) throw new ErrorRegla("faltante_invalido", "Ese cobro no es un faltante.");
  if (f.cobertura) throw new ErrorRegla("faltante_invalido", "Ese faltante ya tiene quien lo cubra.");
  return { comensalId: cubridorId, montoCentavos: f.montoCentavos, cubreCobroId: cobroOrigenId };
}

export type PlanRegeneracion = {
  /** Cobros `pendiente` que hay que cancelar. */
  cancelar: string[];
  /** Comensales que vuelven a "no Listo" y deben tocar "Listo" otra vez. */
  desbloquear: string[];
  /** Comensales cuyo monto ya está pagado o cubierto y cambiaría: el cambio se rechaza. */
  conflictos: string[];
};

/**
 * R9: tras un cambio en la cuenta, qué cobros se cancelan y quién se desbloquea.
 * `snapshotCentavos` es el total que cada comensal "Listo" tenía al confirmar.
 */
export function planRegeneracion(entrada: {
  cuentaNueva: Cuenta;
  comensales: { id: string; listo: boolean; snapshotCentavos: number | null }[];
  cobros: CobroRegla[];
  coberturas: CoberturaRegla[];
}): PlanRegeneracion {
  const plan: PlanRegeneracion = { cancelar: [], desbloquear: [], conflictos: [] };
  for (const c of entrada.comensales) {
    if (!c.listo) continue;
    const nuevo = entrada.cuentaNueva.comensales.find((x) => x.comensalId === c.id)?.totalCentavos ?? 0;
    if (nuevo === c.snapshotCentavos) continue;
    const v = cobroVigente(entrada.cobros, c.id);
    if (v?.estado === "pagado" && !v.requiereReembolso) plan.conflictos.push(c.id);
    else if (esFaltanteConCobertura(v, entrada.coberturas)) plan.conflictos.push(c.id);
    else {
      if (v?.estado === "pendiente") plan.cancelar.push(v.id);
      plan.desbloquear.push(c.id);
    }
  }
  return plan;
}
