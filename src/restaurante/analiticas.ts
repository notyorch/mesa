// Analíticas de adopción del restaurante (#36). Solo cifras que salen de las tablas de Mesa; nada se estima ni se predice.
// shortcut: lee cada mesa del rango con leerMesa (7 consultas por mesa); basta para cientos de mesas por rango, con miles hay que agregar en SQL.
import type { DatabaseSync } from "node:sqlite";
import { leerMesa } from "../db.ts";
import { diaDe, diasDe, iso, type Rango } from "./rango.ts";
import { esCodi, MEDIOS, pagosDe, type Medio } from "./pagos.ts";

const ids = (db: DatabaseSync, r: Rango) =>
  (db.prepare("SELECT id FROM mesas WHERE creada_en >= ? AND creada_en < ? ORDER BY creada_en, id").all(iso(r.desdeMs), iso(r.hastaMs)) as { id: string }[]).map((x) => x.id);

const promedio = (suma: number, n: number) => (n === 0 ? null : Math.round(suma / n));

/** Resumen de las mesas ABIERTAS en el rango (por `creada_en`). Sin mesas: `sinDatos: true` y cada cifra en null, nunca ceros inventados. */
export function resumen(db: DatabaseSync, r: Rango) {
  const rango = { desde: iso(r.desdeMs), hasta: iso(r.hastaMs) };
  const mesas = ids(db, r).map((id) => leerMesa(db, id)!);
  if (mesas.length === 0) {
    return {
      rango, sinDatos: true, mesas: null, comensales: null, cobradoCentavos: null, codiCentavos: null, tradicionalCentavos: null, adopcionCodiBps: null,
      desglose: [], ticketPromedioCentavos: null, propinaPromedioCentavos: null, propinaPromedioBps: null, tiempoPromedioCierreSeg: null,
      cobrosVencidos: null, reembolsosPendientes: null, porDia: [],
    };
  }
  const desglose = new Map<Medio, { cobros: number; montoCentavos: number }>(MEDIOS.map((m) => [m, { cobros: 0, montoCentavos: 0 }]));
  const porDia = new Map(diasDe(r).map((dia) => [dia, { dia, mesas: 0, codiCentavos: 0, tradicionalCentavos: 0 }]));
  let comensales = 0, abiertas = 0, cerradas = 0, cobrado = 0, codi = 0, vencidos = 0, reembolsos = 0, reembolsosCentavos = 0;
  let cerradasCobrado = 0, cerradasPropina = 0, cerradasConsumo = 0, duracionMs = 0;
  for (const d of mesas) {
    comensales += d.comensales.length;
    const cerrada = d.mesa.estado === "cerrada";
    if (cerrada) cerradas++; else abiertas++;
    const dia = porDia.get(diaDe(Date.parse(d.mesa.creadaEn)));
    if (dia) dia.mesas++;
    for (const p of pagosDe(d)) {
      const f = desglose.get(p.medio)!;
      f.cobros++;
      f.montoCentavos += p.montoCentavos;
      cobrado += p.montoCentavos;
      if (esCodi(p.medio)) codi += p.montoCentavos;
      if (dia) dia[esCodi(p.medio) ? "codiCentavos" : "tradicionalCentavos"] += p.montoCentavos;
      if (cerrada) { cerradasCobrado += p.montoCentavos; cerradasPropina += p.propinaCentavos; cerradasConsumo += p.consumoCentavos; }
    }
    if (cerrada && d.mesa.cerradaEn) duracionMs += Date.parse(d.mesa.cerradaEn) - Date.parse(d.mesa.creadaEn);
    for (const c of d.cobros) {
      if (c.estado === "expirado") vencidos++;
      if (c.estado === "pagado" && c.requiereReembolso && !c.reembolsadoEn) { reembolsos++; reembolsosCentavos += c.montoCentavos; }
    }
  }
  return {
    rango, sinDatos: false,
    mesas: { total: mesas.length, abiertas, cerradas },
    comensales,
    cobradoCentavos: cobrado,
    codiCentavos: codi,
    tradicionalCentavos: cobrado - codi,
    /** Puntos base (10000 = 100 %) de lo cobrado que pasó por CoDi. null si todavía no se cobró nada. */
    adopcionCodiBps: cobrado === 0 ? null : Math.round((codi * 10000) / cobrado),
    desglose: MEDIOS.map((medio) => ({ medio, ...desglose.get(medio)! })),
    ticketPromedioCentavos: promedio(cerradasCobrado, cerradas),
    propinaPromedioCentavos: promedio(cerradasPropina, cerradas),
    propinaPromedioBps: cerradasConsumo === 0 ? null : Math.round((cerradasPropina * 10000) / cerradasConsumo),
    tiempoPromedioCierreSeg: promedio(duracionMs / 1000, cerradas),
    cobrosVencidos: vencidos,
    reembolsosPendientes: { cobros: reembolsos, montoCentavos: reembolsosCentavos },
    porDia: [...porDia.values()],
  };
}

type FilaPlatillo = { menuId: string; nombre: string; archivado: number; veces: number; ingresoCentavos: number };

function platillosDe(db: DatabaseSync, r: Rango): Map<string, FilaPlatillo> {
  const filas = db.prepare(
    `SELECT a.menu_id AS menuId, mn.nombre AS nombre, mn.archivado_en IS NOT NULL AS archivado, COUNT(*) AS veces, SUM(a.monto_centavos) AS ingresoCentavos
     FROM articulos a JOIN mesas m ON m.id = a.mesa_id JOIN menu mn ON mn.id = a.menu_id
     WHERE a.menu_id IS NOT NULL AND m.creada_en >= ? AND m.creada_en < ?
     GROUP BY a.menu_id`,
  ).all(iso(r.desdeMs), iso(r.hastaMs)) as FilaPlatillo[];
  return new Map(filas.map((f) => [f.menuId, f]));
}

function pedidosPorDia(db: DatabaseSync, r: Rango): Map<string, number> {
  const filas = db.prepare(
    `SELECT a.menu_id AS menuId, date(m.creada_en, '-6 hours') AS dia, COUNT(*) AS n FROM articulos a JOIN mesas m ON m.id = a.mesa_id
     WHERE a.menu_id IS NOT NULL AND m.creada_en >= ? AND m.creada_en < ? GROUP BY a.menu_id, dia`,
  ).all(iso(r.desdeMs), iso(r.hastaMs)) as { menuId: string; dia: string; n: number }[];
  return new Map(filas.map((f) => [`${f.menuId}|${f.dia}`, f.n]));
}

/**
 * Ranking de platillos del menú: veces pedido e ingreso (suma de los precios de los artículos, sin propina) y su cambio contra el periodo
 * anterior de la misma duración. Es un conteo y una comparación, no un modelo ni una predicción.
 */
export function platillos(db: DatabaseSync, r: Rango) {
  const dias = diasDe(r);
  const largo = r.hastaMs - r.desdeMs;
  const anterior: Rango = { desdeMs: r.desdeMs - largo, hastaMs: r.desdeMs };
  const actual = platillosDe(db, r);
  const previo = platillosDe(db, anterior);
  const diarios = pedidosPorDia(db, r);
  const lista = [...actual.values()].map((f) => {
    const antes = previo.get(f.menuId);
    const vecesAnterior = antes?.veces ?? 0;
    return {
      ...f,
      archivado: f.archivado === 1,
      /** Pedidos de cada día del rango (uno por elemento de `dias`, con ceros). Suma = `veces`. */
      porDia: dias.map((d) => diarios.get(`${f.menuId}|${d}`) ?? 0),
      vecesAnterior,
      ingresoAnteriorCentavos: antes?.ingresoCentavos ?? 0,
      /** Cambio de las veces pedido contra el periodo anterior, en puntos base; null si antes no se pidió (`tendencia: "nuevo"`). */
      variacionBps: vecesAnterior === 0 ? null : Math.round(((f.veces - vecesAnterior) * 10000) / vecesAnterior),
      tendencia: vecesAnterior === 0 ? "nuevo" : f.veces > vecesAnterior ? "sube" : f.veces < vecesAnterior ? "baja" : "igual",
    };
  }).sort((a, b) => b.veces - a.veces || b.ingresoCentavos - a.ingresoCentavos || a.nombre.localeCompare(b.nombre, "es"));
  return {
    rango: { desde: iso(r.desdeMs), hasta: iso(r.hastaMs) },
    anterior: { desde: iso(anterior.desdeMs), hasta: iso(anterior.hastaMs) },
    sinDatos: lista.length === 0,
    dias,
    platillos: lista,
  };
}
