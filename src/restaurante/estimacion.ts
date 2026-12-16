// Estimación de pedidos por platillo (#36). Es una cuenta, no un modelo: promedio por día de la semana de los últimos 28 días completos,
// con una banda de ± una desviación estándar. Sin aprendizaje automático ni "IA"; la interfaz dice "Estimación" y muestra este método.
// shortcut: no sigue un crecimiento sostenido (promedia el mes); si hace falta, ajustar con una regresión lineal cuando haya meses de historial.
import type { DatabaseSync } from "node:sqlite";
import { noEncontrado } from "../api/errores.ts";
import { diaDe, iso, parsearInstante } from "./rango.ts";

export const VENTANA_DIAS = 28;
export const HORIZONTE_DIAS = 7;
export const MIN_DIAS_CON_PEDIDOS = 7;
export const MIN_PEDIDOS = 10;
export const METODO = `Promedio de pedidos por día de la semana en los últimos ${VENTANA_DIAS} días completos, con una banda de ± una desviación estándar. El día en curso no entra al cálculo hasta que termina.`;
const DIA_MS = 86_400_000;

export type PuntoEstimado = { dia: string; estimado: number; min: number; max: number };
export type Estimacion = { suficiente: boolean; llevas: { diasConPedidos: number; pedidos: number }; proyeccion: PuntoEstimado[] | null };

const diaSemana = (dia: string) => new Date(`${dia}T00:00:00Z`).getUTCDay();
const redondear = (x: number) => Math.round(x * 100) / 100;

/**
 * `dias` y `pedidos` son los días COMPLETOS de la serie, en orden y uno por día (con ceros). `futuros` son los días a estimar.
 * Sin al menos MIN_DIAS_CON_PEDIDOS días con pedidos y MIN_PEDIDOS pedidos no hay proyección (`proyeccion: null`).
 */
export function estimar(dias: string[], pedidos: number[], futuros: string[]): Estimacion {
  const total = pedidos.reduce((a, b) => a + b, 0);
  const llevas = { diasConPedidos: pedidos.filter((n) => n > 0).length, pedidos: total };
  if (llevas.diasConPedidos < MIN_DIAS_CON_PEDIDOS || total < MIN_PEDIDOS) return { suficiente: false, llevas, proyeccion: null };
  const por = new Map<number, number[]>();
  dias.forEach((d, i) => por.set(diaSemana(d), [...(por.get(diaSemana(d)) ?? []), pedidos[i]!]));
  const media = new Map([...por].map(([k, v]) => [k, v.reduce((a, b) => a + b, 0) / v.length]));
  // Desviación de lo observado alrededor del promedio de su día de la semana. Si cada día de la semana tiene una sola muestra no hay
  // dispersión que medir ahí, y se usa la desviación de la serie completa.
  const n = pedidos.length, k = por.size;
  const global = total / n;
  const sd = n - k >= 1
    ? Math.sqrt(dias.reduce((a, d, i) => a + (pedidos[i]! - media.get(diaSemana(d))!) ** 2, 0) / (n - k))
    : Math.sqrt(pedidos.reduce((a, x) => a + (x - global) ** 2, 0) / Math.max(1, n - 1));
  return {
    suficiente: true, llevas,
    proyeccion: futuros.map((dia) => {
      const m = media.get(diaSemana(dia)) ?? global;
      return { dia, estimado: redondear(m), min: redondear(Math.max(0, m - sd)), max: redondear(m + sd) };
    }),
  };
}

/** Historial reciente del platillo y su estimación de los próximos 7 días. Se recalcula con cada petición, o sea con cada pedido nuevo. */
export function estimacionDePlatillo(db: DatabaseSync, menuId: string, ahoraMs: number) {
  const p = db.prepare("SELECT id, nombre, creado_en AS creadoEn, archivado_en AS archivadoEn FROM menu WHERE id = ?").get(menuId) as { id: string; nombre: string; creadoEn: string; archivadoEn: string | null } | undefined;
  if (!p) throw noEncontrado("este platillo");
  const hoy = diaDe(ahoraMs);
  const inicioHoy = parsearInstante(hoy, "hoy", false);
  const completos = Array.from({ length: VENTANA_DIAS }, (_, i) => diaDe(ahoraMs - (VENTANA_DIAS - i) * DIA_MS));
  const desde = parsearInstante(completos[0]!, "desde", false);
  const filas = db.prepare(
    `SELECT date(m.creada_en, '-6 hours') AS dia, COUNT(*) AS n FROM articulos a JOIN mesas m ON m.id = a.mesa_id
     WHERE a.menu_id = ? AND m.creada_en >= ? AND m.creada_en < ? GROUP BY dia`,
  ).all(menuId, iso(desde), iso(inicioHoy + DIA_MS)) as { dia: string; n: number }[];
  const cuenta = new Map(filas.map((f) => [f.dia, f.n]));
  // Antes de que existiera el platillo (o de su primer pedido) no hay "cero pedidos": son días que no cuentan.
  const primero = [...cuenta.keys()].filter((d) => d < hoy).sort()[0];
  const nace = [diaDe(Date.parse(p.creadoEn)), primero].filter((x): x is string => x !== undefined).sort()[0]!;
  const dias = completos.filter((d) => d >= nace);
  const futuros = Array.from({ length: HORIZONTE_DIAS }, (_, i) => diaDe(ahoraMs + (i + 1) * DIA_MS));
  const e = estimar(dias, dias.map((d) => cuenta.get(d) ?? 0), futuros);
  return {
    platillo: { id: p.id, nombre: p.nombre, archivado: p.archivadoEn !== null },
    metodo: METODO, ventanaDias: VENTANA_DIAS,
    minimos: { diasConPedidos: MIN_DIAS_CON_PEDIDOS, pedidos: MIN_PEDIDOS },
    llevas: e.llevas, suficiente: e.suficiente,
    /** Últimos 28 días completos más hoy (`parcial: true`: el día sigue en curso). */
    historial: [...completos.map((dia) => ({ dia, pedidos: cuenta.get(dia) ?? 0, parcial: false })), { dia: hoy, pedidos: cuenta.get(hoy) ?? 0, parcial: true }],
    proyeccion: e.proyeccion,
  };
}
