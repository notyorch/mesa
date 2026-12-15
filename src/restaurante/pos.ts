// Salida de lectura para un POS (#36): JSON estable y versionado (/api/pos/v1). Genérica; no es una integración con ningún POS en particular.
import type { DatabaseSync } from "node:sqlite";
import { leerMesa, type MesaCompleta } from "../db.ts";
import { calcularCuenta } from "../reglas/cuenta.ts";
import { esCodi, pagosDe } from "./pagos.ts";
import { iso } from "./rango.ts";

export const VERSION_POS = "v1";

export function mesaPos(db: DatabaseSync, d: MesaCompleta) {
  const cuenta = d.comensales.length === 0 ? null : calcularCuenta({
    articulos: d.articulos, comensales: d.comensales, reclamos: d.reclamos,
    propinasBps: Object.fromEntries(d.comensales.map((c) => [c.id, c.propinaBps])),
    propinasCentavos: Object.fromEntries(d.comensales.filter((c) => c.propinaFijaCentavos !== null).map((c) => [c.id, c.propinaFijaCentavos!])),
  });
  const menuIds = new Map((db.prepare("SELECT id, menu_id AS menuId FROM articulos WHERE mesa_id = ?").all(d.mesa.id) as { id: string; menuId: string | null }[]).map((a) => [a.id, a.menuId]));
  const pagos = pagosDe(d);
  const cobrado = pagos.reduce((a, p) => a + p.montoCentavos, 0);
  const codi = pagos.filter((p) => esCodi(p.medio)).reduce((a, p) => a + p.montoCentavos, 0);
  const total = cuenta?.totalCentavos ?? 0;
  return {
    folio: d.mesa.id,
    id: d.mesa.id,
    nombre: d.mesa.nombre,
    estado: d.mesa.estado,
    creadaEn: d.mesa.creadaEn,
    cerradaEn: d.mesa.cerradaEn,
    articulos: d.articulos.map((a) => ({
      id: a.id, nombre: a.nombre, montoCentavos: a.montoCentavos, paraTodaLaMesa: a.paraTodaLaMesa === true, menuId: menuIds.get(a.id) ?? null,
      reclamadoPor: d.reclamos.filter((r) => r.articuloId === a.id).map((r) => r.comensalId),
    })),
    comensales: d.comensales.map((c) => {
      const f = cuenta?.comensales.find((x) => x.comensalId === c.id);
      return {
        id: c.id, nombre: c.nombre,
        consumoCentavos: f?.consumoCentavos ?? 0, propinaCentavos: f?.propinaCentavos ?? 0, totalCentavos: f?.totalCentavos ?? 0,
        pagos: pagos.filter((p) => p.comensalId === c.id).map((p) => ({
          cobroId: p.cobroId, medio: p.medio, montoCentavos: p.montoCentavos, pagadoPorComensalId: p.pagadoPorComensalId, pagadoEn: p.pagadoEn,
        })),
      };
    }),
    totales: {
      consumoCentavos: cuenta?.consumoCentavos ?? 0, propinaCentavos: cuenta?.propinaCentavos ?? 0, totalCentavos: total,
      cobradoCentavos: cobrado, codiCentavos: codi, tradicionalCentavos: cobrado - codi, pendienteCentavos: Math.max(0, total - cobrado),
    },
  };
}

export type FiltroPos = { desdeMs: number | null; hastaMs: number | null; estado: string | null; limite: number; pagina: number };

/** Orden estable: por creación y luego por id. `pagina` empieza en 1. */
export function listarPos(db: DatabaseSync, f: FiltroPos) {
  const donde: string[] = [];
  const args: (string | number)[] = [];
  if (f.desdeMs !== null) { donde.push("creada_en >= ?"); args.push(iso(f.desdeMs)); }
  if (f.hastaMs !== null) { donde.push("creada_en < ?"); args.push(iso(f.hastaMs)); }
  if (f.estado !== null) { donde.push("estado = ?"); args.push(f.estado); }
  const w = donde.length ? `WHERE ${donde.join(" AND ")}` : "";
  const total = (db.prepare(`SELECT COUNT(*) AS n FROM mesas ${w}`).get(...args) as { n: number }).n;
  const filas = db.prepare(`SELECT id FROM mesas ${w} ORDER BY creada_en, id LIMIT ? OFFSET ?`).all(...args, f.limite, (f.pagina - 1) * f.limite) as { id: string }[];
  return {
    version: VERSION_POS,
    pagina: f.pagina, limite: f.limite, total, hayMas: f.pagina * f.limite < total,
    mesas: filas.map((x) => mesaPos(db, leerMesa(db, x.id)!)),
  };
}
