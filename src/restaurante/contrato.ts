// Contrato normalizado `mesa.pos.v1` (#44): el evento `mesa.cerrada` que Mesa manda al POS. Especificación en docs/contrato-pos.md y docs/contrato-pos.schema.json.
// Montos en centavos enteros, moneda ISO 4217. Sin datos personales: ni celular ni nombres de comensales (los nombres solo si el restaurante lo pide).
import type { DatabaseSync } from "node:sqlite";
import { leerMesa, type MesaCompleta } from "../db.ts";
import { calcularCuenta } from "../reglas/cuenta.ts";
import { esCodi, pagosDe } from "./pagos.ts";
import type { ConfigPos, IdentificadorMesa } from "./posConfig.ts";

export const VERSION_CONTRATO = "mesa.pos.v1";
/** Mesa solo cobra en pesos (CoDi cobra en MXN). */
export const MONEDA_EVENTO = "MXN";

export type OpcionesContrato = { identificadorMesa: IdentificadorMesa; incluirPropinas: boolean; incluirNombres: boolean; restauranteNombre: string };

export type EventoMesaCerrada = {
  version: typeof VERSION_CONTRATO;
  evento: "mesa.cerrada";
  id: string;
  fecha: string;
  prueba?: true;
  restaurante: { nombre: string };
  mesa: { numero: number | null; nombre: string; identificador: string };
  personas: number;
  comensales?: { nombre: string }[];
  lineas: { platillo: string; idExterno: string | null; cantidad: number; precioUnitarioCentavos: number; moneda: string; importeCentavos: number }[];
  subtotalCentavos: number;
  propinas: { incluidas: boolean; montoCentavos: number };
  totalCentavos: number;
  moneda: string;
  pagos: { medio: "codi" | "efectivo" | "tarjeta"; montoCentavos: number; referenciaPey: string | null; claveRastreo: string | null }[];
  folio: string;
};

export const opcionesDe = (c: ConfigPos | null, nombrePorOmision = ""): OpcionesContrato => ({
  identificadorMesa: c?.identificadorMesa ?? "numero", incluirPropinas: c?.incluirPropinas ?? true, incluirNombres: c?.incluirNombres ?? false,
  restauranteNombre: c?.restauranteNombre || nombrePorOmision,
});

/** Primer número que aparece en el nombre de la mesa ("Mesa 12" → 12). null si no hay. */
export function numeroDeMesa(nombre: string): number | null {
  const m = /\d{1,9}/.exec(nombre);
  return m ? Number(m[0]) : null;
}

export function eventoMesaCerrada(db: DatabaseSync, d: MesaCompleta, o: OpcionesContrato): EventoMesaCerrada {
  const cuenta = d.comensales.length === 0 ? null : calcularCuenta({
    articulos: d.articulos, comensales: d.comensales, reclamos: d.reclamos,
    propinasBps: Object.fromEntries(d.comensales.map((c) => [c.id, c.propinaBps])),
    propinasCentavos: Object.fromEntries(d.comensales.filter((c) => c.propinaFijaCentavos !== null).map((c) => [c.id, c.propinaFijaCentavos!])),
  });
  const menu = new Map((db.prepare(
    "SELECT a.id AS id, m.id_externo AS idExterno, m.moneda AS moneda FROM articulos a LEFT JOIN menu m ON m.id = a.menu_id WHERE a.mesa_id = ?",
  ).all(d.mesa.id) as { id: string; idExterno: string | null; moneda: string | null }[]).map((x) => [x.id, x]));

  // Un artículo por unidad: los iguales (mismo platillo y mismo precio) se agrupan en una línea con `cantidad`.
  const lineas = new Map<string, EventoMesaCerrada["lineas"][number]>();
  for (const a of d.articulos) {
    const m = menu.get(a.id);
    const idExterno = m?.idExterno ?? null;
    const moneda = m?.moneda ?? MONEDA_EVENTO;
    const clave = JSON.stringify([a.nombre, idExterno, a.montoCentavos, moneda]);
    const l = lineas.get(clave);
    if (l) { l.cantidad += 1; l.importeCentavos += a.montoCentavos; }
    else lineas.set(clave, { platillo: a.nombre, idExterno, cantidad: 1, precioUnitarioCentavos: a.montoCentavos, moneda, importeCentavos: a.montoCentavos });
  }
  const subtotal = [...lineas.values()].reduce((t, l) => t + l.importeCentavos, 0);
  const propina = o.incluirPropinas ? cuenta?.propinaCentavos ?? 0 : 0;

  const pagos = pagosDe(d).map((p) => {
    const cobro = p.cobroId ? d.cobros.find((c) => c.id === p.cobroId) : undefined;
    return {
      medio: esCodi(p.medio) ? ("codi" as const) : (p.medio as "efectivo" | "tarjeta"),
      // Sin propinas en el aviso, el pago tampoco las trae: los pagos suman el total.
      montoCentavos: o.incluirPropinas ? p.montoCentavos : p.consumoCentavos,
      referenciaPey: cobro?.peyId ?? null, claveRastreo: cobro?.rastreo ?? null,
    };
  });

  const numero = numeroDeMesa(d.mesa.nombre);
  const cerrada = d.mesa.cerradaEn ?? d.mesa.creadaEn;
  return {
    version: VERSION_CONTRATO, evento: "mesa.cerrada", id: `evt_${d.mesa.id}_${Date.parse(cerrada)}`, fecha: cerrada,
    restaurante: { nombre: o.restauranteNombre },
    mesa: { numero, nombre: d.mesa.nombre, identificador: o.identificadorMesa === "nombre" || numero === null ? d.mesa.nombre : String(numero) },
    personas: d.comensales.length,
    ...(o.incluirNombres && { comensales: d.comensales.map((c) => ({ nombre: c.nombre })) }),
    lineas: [...lineas.values()], subtotalCentavos: subtotal,
    propinas: { incluidas: o.incluirPropinas, montoCentavos: propina },
    totalCentavos: subtotal + propina, moneda: MONEDA_EVENTO, pagos, folio: d.mesa.id,
  };
}

/** Evento de ejemplo para "Enviar aviso de prueba": mismo contrato, marcado con `prueba: true`. */
export function eventoDePrueba(o: OpcionesContrato, ahora: Date, aleatorio: string): EventoMesaCerrada {
  const lineas = [
    { platillo: "Tacos al pastor", idExterno: "demo-1", cantidad: 2, precioUnitarioCentavos: 8500, moneda: MONEDA_EVENTO, importeCentavos: 17000 },
    { platillo: "Agua de horchata", idExterno: "demo-2", cantidad: 1, precioUnitarioCentavos: 3000, moneda: MONEDA_EVENTO, importeCentavos: 3000 },
  ];
  const subtotal = 20000;
  const propina = o.incluirPropinas ? 2000 : 0;
  return {
    version: VERSION_CONTRATO, evento: "mesa.cerrada", id: `evt_prueba_${aleatorio}`, fecha: ahora.toISOString(), prueba: true,
    restaurante: { nombre: o.restauranteNombre },
    mesa: { numero: 7, nombre: "Mesa 7", identificador: o.identificadorMesa === "nombre" ? "Mesa 7" : "7" },
    personas: 2,
    ...(o.incluirNombres && { comensales: [{ nombre: "Persona 1" }, { nombre: "Persona 2" }] }),
    lineas, subtotalCentavos: subtotal, propinas: { incluidas: o.incluirPropinas, montoCentavos: propina }, totalCentavos: subtotal + propina, moneda: MONEDA_EVENTO,
    pagos: [{ medio: "codi", montoCentavos: 11000 - (o.incluirPropinas ? 0 : 1000), referenciaPey: null, claveRastreo: null }, { medio: "efectivo", montoCentavos: 11000 - (o.incluirPropinas ? 0 : 1000), referenciaPey: null, claveRastreo: null }],
    folio: "prueba",
  };
}

export const leerEvento = (db: DatabaseSync, mesaId: string, o: OpcionesContrato) => {
  const d = leerMesa(db, mesaId);
  return d ? eventoMesaCerrada(db, d, o) : null;
};
