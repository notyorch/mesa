// Motor de reglas de cobro (AGENTS.md §3). Función pura, sin flotantes: todo en centavos enteros.
import type { Articulo, Comensal, Reclamo } from "../tipos.ts";

/** Propina por omisión: 10% (R4), en puntos base (1000 = 10%). */
export const PROPINA_BPS_POR_OMISION = 1000;

export type EntradaCuenta = {
  articulos: Articulo[];
  comensales: Comensal[];
  /** El orden del arreglo es el orden en que se reclamó. */
  reclamos: Reclamo[];
  /** Propina editable por comensal, en puntos base (0 = sin propina). Si falta, 10%. */
  propinasBps?: Record<string, number>;
  /** Propina en monto exacto por comensal (R4). Si un comensal está aquí, manda sobre `propinasBps` y no se redondea. */
  propinasCentavos?: Record<string, number>;
};

export type ParteArticulo = {
  articuloId: string;
  nombre: string;
  montoCentavos: number;
  /** "reclamado": lo tomó quien lo reclamó. "mesa": lo reclamó toda la mesa (R2). "sin_reclamar": se reparte entre todos (R3). */
  origen: "reclamado" | "mesa" | "sin_reclamar";
  /** Entre cuántas personas se divide. */
  entre: number;
};

export type CuentaComensal = {
  comensalId: string;
  consumoCentavos: number;
  propinaBps: number;
  propinaCentavos: number;
  totalCentavos: number;
  partes: ParteArticulo[];
};

export type Cuenta = {
  comensales: CuentaComensal[];
  consumoCentavos: number;
  propinaCentavos: number;
  totalCentavos: number;
};

function esEntero(n: number): boolean {
  return Number.isSafeInteger(n);
}

/** Propina redondeada al centavo más cercano (medios hacia arriba), con enteros. */
export function propinaDeConsumo(consumoCentavos: number, bps: number): number {
  return Math.floor((consumoCentavos * bps + 5000) / 10000);
}

/**
 * R1, R2, R3 y R8.
 * - R1: un artículo reclamado por k comensales se divide en partes iguales entre esos k.
 * - R2: si lo reclaman todos, es "para toda la mesa" (mismo reparto).
 * - R3: lo que nadie reclama se reparte en partes iguales entre todos.
 * - R8 (Propuesto): el centavo sobrante lo absorbe el primero que reclamó el artículo.
 *   Si nadie lo reclamó, lo absorbe el primer comensal por orden de llegada.
 */
export function calcularCuenta(entrada: EntradaCuenta): Cuenta {
  const { articulos, comensales, reclamos, propinasBps = {}, propinasCentavos = {} } = entrada;
  if (comensales.length === 0) throw new Error("La mesa necesita al menos un comensal.");

  const ids = new Set(comensales.map((c) => c.id));
  if (ids.size !== comensales.length) throw new Error("Hay comensales repetidos.");
  const idsArticulos = new Set(articulos.map((a) => a.id));
  for (const a of articulos) {
    if (!esEntero(a.montoCentavos) || a.montoCentavos < 0) {
      throw new Error(`Monto inválido en "${a.nombre}": debe ser un entero de centavos.`);
    }
  }
  for (const r of reclamos) {
    if (!ids.has(r.comensalId)) throw new Error(`Reclamo de un comensal que no existe: ${r.comensalId}`);
    if (!idsArticulos.has(r.articuloId)) throw new Error(`Reclamo de un artículo que no existe: ${r.articuloId}`);
  }
  for (const [id, bps] of Object.entries(propinasBps)) {
    if (!ids.has(id)) throw new Error(`Propina de un comensal que no existe: ${id}`);
    if (!esEntero(bps) || bps < 0) throw new Error("La propina debe ser un entero de puntos base, de 0 en adelante.");
  }

  for (const [id, cts] of Object.entries(propinasCentavos)) {
    if (!ids.has(id)) throw new Error(`Propina de un comensal que no existe: ${id}`);
    if (!esEntero(cts) || cts < 0) throw new Error("La propina en centavos debe ser un entero de 0 en adelante.");
  }

  const consumo = new Map<string, number>(comensales.map((c) => [c.id, 0]));
  const partes = new Map<string, ParteArticulo[]>(comensales.map((c) => [c.id, []]));
  const ordenados = [...comensales].sort((a, b) => a.orden - b.orden);

  for (const art of articulos) {
    // Quienes reclamaron, sin repetir y en orden de reclamo.
    // R2: "para toda la mesa" ignora los reclamos y entra todo el mundo.
    const duenos = art.paraTodaLaMesa ? [] : [...new Set(reclamos.filter((r) => r.articuloId === art.id).map((r) => r.comensalId))];
    const nadie = duenos.length === 0;
    const participantes = nadie ? ordenados.map((c) => c.id) : duenos;
    const k = participantes.length;
    const base = Math.floor(art.montoCentavos / k);
    const sobrante = art.montoCentavos - base * k;
    const origen = art.paraTodaLaMesa ? "mesa" : nadie ? "sin_reclamar" : k === comensales.length ? "mesa" : "reclamado";

    participantes.forEach((id, i) => {
      const parte = base + (i === 0 ? sobrante : 0);
      consumo.set(id, consumo.get(id)! + parte);
      partes.get(id)!.push({ articuloId: art.id, nombre: art.nombre, montoCentavos: parte, origen, entre: k });
    });
  }

  const filas: CuentaComensal[] = comensales.map((c) => {
    const consumoCentavos = consumo.get(c.id)!;
    const fija = propinasCentavos[c.id];
    // Con monto exacto, `propinaBps` es solo informativo (el porcentaje equivalente, redondeado).
    const propinaBps = fija !== undefined ? (consumoCentavos > 0 ? Math.round((fija * 10000) / consumoCentavos) : 0) : (propinasBps[c.id] ?? PROPINA_BPS_POR_OMISION);
    const propinaCentavos = fija !== undefined ? fija : propinaDeConsumo(consumoCentavos, propinaBps);
    return {
      comensalId: c.id,
      consumoCentavos,
      propinaBps,
      propinaCentavos,
      totalCentavos: consumoCentavos + propinaCentavos,
      partes: partes.get(c.id)!,
    };
  });

  const suma = (f: (c: CuentaComensal) => number) => filas.reduce((s, c) => s + f(c), 0);
  return {
    comensales: filas,
    consumoCentavos: suma((c) => c.consumoCentavos),
    propinaCentavos: suma((c) => c.propinaCentavos),
    totalCentavos: suma((c) => c.totalCentavos),
  };
}

/** R6: la mesa se cierra solo cuando los cobros confirmados suman el total (cuenta más propinas). */
export function mesaCerrada(cuenta: Cuenta, cobrosConfirmadosCentavos: number[]): boolean {
  const pagado = cobrosConfirmadosCentavos.reduce((s, m) => s + m, 0);
  return pagado === cuenta.totalCentavos;
}

/** Cuánto falta por cobrar (nunca negativo). */
export function faltanteCentavos(cuenta: Cuenta, cobrosConfirmadosCentavos: number[]): number {
  const pagado = cobrosConfirmadosCentavos.reduce((s, m) => s + m, 0);
  return Math.max(0, cuenta.totalCentavos - pagado);
}
