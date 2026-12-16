import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { copyFileSync, mkdtempSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { abrirDb } from "../db.ts";
import { crearApp, type OpcionesApp } from "../pruebas-comensal.ts";
import { firmar } from "./webhook.ts";

const RT = "token-restaurante";
const PT = "token-mesero";
const rest = { "x-restaurante-token": RT };
const mesero = { "x-panel-token": PT };
const AHORA = Date.parse("2026-12-15T18:00:00.000Z");

function montar(extra: OpcionesApp = {}) {
  const db = abrirDb(":memory:");
  const app = crearApp(db, { panelToken: PT, reloj: () => new Date(AHORA), restaurante: { token: RT }, seguridad: { maxFallosAuth: 1000 }, ...extra });
  const j = async (metodo: string, url: string, payload?: unknown, headers: Record<string, string> = rest) => {
    const r = await app.inject({ method: metodo as "GET", url, payload: payload as object | undefined, headers });
    return { status: r.statusCode, json: r.body ? r.json() : null, texto: r.body };
  };
  return { db, app, j };
}

type Cobro = { id: string; comensal: string; monto: number; consumo: number; propina: number; estado?: string; medio?: string | null; enlace?: string | null; cubre?: string; reembolso?: number };

/** Siembra una mesa con comensales y cobros directamente en la base. */
function sembrar(db: DatabaseSync, m: { id: string; creada: string; cerrada?: string; comensales: string[]; cobros: Cobro[]; tradicional?: { origen: string; metodo: "efectivo" | "tarjeta" }[]; articulos?: [string, number, string][] }) {
  db.prepare("INSERT INTO mesas (id, nombre, estado, creada_en, cerrada_en) VALUES (?, ?, ?, ?, ?)").run(m.id, `Mesa ${m.id}`, m.cerrada ? "cerrada" : "pagando", m.creada, m.cerrada ?? null);
  m.comensales.forEach((c, i) => db.prepare("INSERT INTO comensales (id, mesa_id, nombre, orden, creado_en) VALUES (?, ?, ?, ?, ?)").run(c, m.id, c, i + 1, m.creada));
  for (const c of m.cobros) {
    db.prepare(
      `INSERT INTO cobros (id, mesa_id, comensal_id, monto_centavos, consumo_centavos, propina_centavos, partes_json, estado, cubre_cobro_id, requiere_reembolso, medio, enlace, creado_en, pagado_en)
       VALUES (?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, ?, ?, ?)`,
    ).run(c.id, m.id, c.comensal, c.monto, c.consumo, c.propina, c.estado ?? "pagado", c.cubre ?? null, c.reembolso ?? 0, c.medio ?? null, c.enlace ?? null, m.creada, m.creada);
  }
  for (const t of m.tradicional ?? []) db.prepare("INSERT INTO coberturas (mesa_id, cobro_origen_id, tipo, metodo, activa, creada_en) VALUES (?, ?, 'tradicional', ?, 1, ?)").run(m.id, t.origen, t.metodo, m.creada);
  (m.articulos ?? []).forEach(([id, monto, menuId], i) =>
    db.prepare("INSERT INTO articulos (id, mesa_id, nombre, monto_centavos, orden, menu_id) VALUES (?, ?, ?, ?, ?, ?)").run(id, m.id, `art ${id}`, monto, i + 1, menuId));
}

function sembrarCaso(db: DatabaseSync) {
  for (const [id, n, p] of [["taco", "Tacos", 8000], ["pizza", "Pizza", 9000], ["sopa", "Sopa", 5000]] as const) {
    db.prepare("INSERT INTO menu (id, nombre, precio_centavos, categoria, activo, creado_en) VALUES (?, ?, ?, 'Platos', 1, '2026-12-01T00:00:00.000Z')").run(id, n, p);
  }
  // Periodo anterior (13 dic): 2 tacos y 1 sopa.
  sembrar(db, { id: "M0", creada: "2026-12-13T15:00:00.000Z", cerrada: "2026-12-13T15:30:00.000Z", comensales: ["z"], cobros: [], articulos: [["a0", 8000, "taco"], ["a1", 8000, "taco"], ["a2", 5000, "sopa"]] });
  // 14 dic. M1: todo por CoDi (push y enlace).
  sembrar(db, {
    id: "M1", creada: "2026-12-14T12:00:00.000Z", cerrada: "2026-12-14T12:30:00.000Z", comensales: ["ana", "beto"],
    cobros: [
      { id: "c-ana", comensal: "ana", monto: 10000, consumo: 9000, propina: 1000, medio: "push_notification" },
      { id: "c-beto", comensal: "beto", monto: 5500, consumo: 5000, propina: 500, medio: "link", enlace: "https://x" },
    ],
    articulos: [["b1", 8000, "taco"], ["b2", 8000, "taco"], ["b3", 9000, "pizza"]],
  });
  // M2: push + tradicional (efectivo) + cubierto por otro comensal.
  sembrar(db, {
    id: "M2", creada: "2026-12-14T13:00:00.000Z", cerrada: "2026-12-14T14:00:00.000Z", comensales: ["carla", "dani", "fer", "gus"],
    cobros: [
      { id: "c-carla", comensal: "carla", monto: 4400, consumo: 4000, propina: 400, medio: "push_notification" },
      { id: "c-dani", comensal: "dani", monto: 2200, consumo: 2000, propina: 200, estado: "expirado", medio: "push_notification" },
      { id: "c-fer", comensal: "fer", monto: 1100, consumo: 1000, propina: 100, estado: "expirado", medio: "push_notification" },
      { id: "c-gus", comensal: "gus", monto: 1100, consumo: 1000, propina: 100, medio: "push_notification", cubre: "c-fer" },
    ],
    tradicional: [{ origen: "c-dani", metodo: "efectivo" }],
    articulos: [["c1", 8000, "taco"]],
  });
  // M3 abierta: un pago por QR (medio null y sin enlace) y un pago tardío por devolver.
  sembrar(db, {
    id: "M3", creada: "2026-12-14T15:00:00.000Z", comensales: ["hugo", "iris"],
    cobros: [
      { id: "c-hugo", comensal: "hugo", monto: 3000, consumo: 2700, propina: 300, medio: null },
      { id: "c-iris", comensal: "iris", monto: 700, consumo: 600, propina: 100, medio: "push_notification", reembolso: 1 },
    ],
  });
}

// ---------- acceso ----------

test("sin RESTAURANTE_TOKEN configurado: 503; token incorrecto o ausente: 401; con el del mesero no entra", async () => {
  const sin = montar({ restaurante: {} });
  for (const ruta of ["/api/restaurante/resumen", "/api/restaurante/menu", "/api/pos/v1/mesas", "/api/restaurante/pey"]) {
    const r = await sin.j("GET", ruta, undefined, rest);
    assert.equal(r.status, 503, ruta);
    assert.equal(r.json.codigo, "restaurante_sin_configurar");
  }
  const { j } = montar();
  for (const ruta of ["/api/restaurante/resumen", "/api/restaurante/menu", "/api/pos/v1/mesas", "/api/pos/v1/mesas/x", "/api/restaurante/platillos"]) {
    assert.equal((await j("GET", ruta, undefined, {})).status, 401, ruta);
    assert.equal((await j("GET", ruta, undefined, { "x-restaurante-token": "otro" })).status, 401, ruta);
    assert.equal((await j("GET", ruta, undefined, mesero)).status, 401, `${ruta} con el token del mesero`);
  }
  assert.equal((await j("POST", "/api/pos/v1/menu", { platillos: [] }, {})).status, 401);
  assert.equal((await j("GET", "/api/restaurante/sesion", undefined, { authorization: `Bearer ${RT}` })).status, 200);
  assert.equal((await j("GET", "/api/restaurante/sesion")).status, 200);
});

test("el token del restaurante no abre las rutas del mesero", async () => {
  const { j } = montar();
  assert.equal((await j("GET", "/api/mesas", undefined, rest)).status, 401);
  assert.equal((await j("GET", "/api/menu", undefined, rest)).status, 401);
});

test("GET /restaurante sirve la vista", async () => {
  const { app } = montar();
  const r = await app.inject({ method: "GET", url: "/restaurante" });
  assert.equal(r.statusCode, 200);
  assert.match(r.body, /Panel del restaurante/);
});

// ---------- adopción ----------

test("resumen: cifras exactas con push, enlace, QR, cubierto y tradicional", async () => {
  const { db, j } = montar();
  sembrarCaso(db);
  const r = await j("GET", "/api/restaurante/resumen?desde=2026-12-14&hasta=2026-12-14");
  assert.equal(r.status, 200);
  const x = r.json;
  assert.equal(x.sinDatos, false);
  assert.deepEqual(x.mesas, { total: 3, abiertas: 1, cerradas: 2 });
  assert.equal(x.comensales, 8);
  assert.equal(x.cobradoCentavos, 26200);
  assert.equal(x.codiCentavos, 24000);
  assert.equal(x.tradicionalCentavos, 2200);
  assert.equal(x.adopcionCodiBps, 9160);
  const d = Object.fromEntries(x.desglose.map((f: { medio: string; cobros: number; montoCentavos: number }) => [f.medio, [f.cobros, f.montoCentavos]]));
  assert.deepEqual(d, { codi_push: [2, 14400], codi_enlace: [1, 5500], codi_qr: [1, 3000], cubierto_por_comensal: [1, 1100], efectivo: [1, 2200], tarjeta: [0, 0] });
  assert.equal(x.ticketPromedioCentavos, 11600);
  assert.equal(x.propinaPromedioCentavos, 1100);
  assert.equal(x.propinaPromedioBps, 1048);
  assert.equal(x.tiempoPromedioCierreSeg, 2700);
  assert.equal(x.cobrosVencidos, 2);
  assert.deepEqual(x.reembolsosPendientes, { cobros: 1, montoCentavos: 700 });
  assert.deepEqual(x.porDia, [{ dia: "2026-12-14", mesas: 3, codiCentavos: 24000, tradicionalCentavos: 2200 }]);
  // Un rango de varios días trae cada día y deja fuera lo que no cae en él.
  const sem = await j("GET", "/api/restaurante/resumen?desde=2026-12-13&hasta=2026-12-15");
  assert.equal(sem.json.mesas.total, 4);
  assert.deepEqual(sem.json.porDia.map((p: { dia: string }) => p.dia), ["2026-12-13", "2026-12-14", "2026-12-15"]);
});

test("resumen sin mesas: sinDatos y cifras null, no cero", async () => {
  const { j } = montar();
  const r = await j("GET", "/api/restaurante/resumen");
  assert.equal(r.json.sinDatos, true);
  assert.equal(r.json.mesas, null);
  assert.equal(r.json.cobradoCentavos, null);
  assert.equal(r.json.adopcionCodiBps, null);
  assert.deepEqual(r.json.porDia, []);
  assert.equal(r.json.rango.desde, "2026-12-15T06:00:00.000Z"); // hoy en CDMX por omisión
});

test("resumen: mesas sin cobros no inventan promedios; rangos inválidos dan 400", async () => {
  const { db, j } = montar();
  sembrar(db, { id: "V", creada: "2026-12-15T10:00:00.000Z", comensales: ["a"], cobros: [] });
  const r = await j("GET", "/api/restaurante/resumen");
  assert.equal(r.json.sinDatos, false);
  assert.equal(r.json.cobradoCentavos, 0);
  assert.equal(r.json.adopcionCodiBps, null);
  assert.equal(r.json.ticketPromedioCentavos, null);
  for (const mala of ["desde=hola", "desde=2026-02-31", "desde=2026-12-15&hasta=2026-12-01", "desde=2020-01-01&hasta=2026-12-01", "desde=2026-12-14T10:00:00"]) {
    assert.equal((await j("GET", `/api/restaurante/resumen?${mala}`)).status, 400, mala);
  }
});

// ---------- menú ----------

test("menú: crear, listar, editar, desactivar y borrar", async () => {
  const { j, db } = montar();
  const c = await j("POST", "/api/restaurante/menu", { nombre: "Tacos", precioCentavos: 8500, categoria: "Platos" });
  assert.equal(c.status, 201);
  assert.deepEqual({ ...c.json.platillo, id: "x", creadoEn: "x" }, { id: "x", nombre: "Tacos", precioCentavos: 8500, moneda: "MXN", categoria: "Platos", activo: true, idExterno: null, creadoEn: "x", archivadoEn: null, usos: 0 });
  const id = c.json.platillo.id;
  assert.equal((await j("POST", "/api/restaurante/menu", { nombre: "", precioCentavos: 1 })).status, 400);
  assert.equal((await j("POST", "/api/restaurante/menu", { nombre: "X", precioCentavos: 1.5 })).status, 400);
  assert.equal((await j("POST", "/api/restaurante/menu", { nombre: "X", precioCentavos: -1 })).status, 400);
  const p = await j("PATCH", `/api/restaurante/menu/${id}`, { precioCentavos: 9000, activo: false });
  assert.equal(p.json.platillo.precioCentavos, 9000);
  assert.equal(p.json.platillo.activo, false);
  assert.equal((await j("PATCH", `/api/restaurante/menu/${id}`, {})).status, 400);
  assert.equal((await j("PATCH", "/api/restaurante/menu/nada", { activo: true })).status, 404);
  assert.equal((await j("GET", "/api/restaurante/menu")).json.platillos.length, 1);
  assert.equal((await j("GET", "/api/menu", undefined, mesero)).json.platillos.length, 0); // el mesero solo ve activos
  await j("PATCH", `/api/restaurante/menu/${id}`, { activo: true });
  assert.deepEqual((await j("GET", "/api/menu", undefined, mesero)).json.platillos, [{ id, nombre: "Tacos", precioCentavos: 9000, categoria: "Platos" }]);
  // Con artículos que lo usan, borrar solo archiva.
  db.prepare("INSERT INTO mesas (id, nombre, estado, creada_en) VALUES ('m', 'm', 'abierta', '2026-12-15T00:00:00.000Z')").run();
  db.prepare("INSERT INTO articulos (id, mesa_id, nombre, monto_centavos, orden, menu_id) VALUES ('a', 'm', 'Tacos', 9000, 1, ?)").run(id);
  assert.deepEqual((await j("DELETE", `/api/restaurante/menu/${id}`)).json, { ok: true, archivado: true });
  const tras = (await j("GET", "/api/restaurante/menu")).json; // ya no está en la hoja: pasó a Archivados
  assert.equal(tras.platillos.length, 0);
  assert.equal(tras.archivados[0].activo, false);
  const n = await j("POST", "/api/restaurante/menu", { nombre: "Sopa", precioCentavos: 5000 });
  assert.deepEqual((await j("DELETE", `/api/restaurante/menu/${n.json.platillo.id}`)).json, { ok: true, archivado: false });
});

test("selector del menú: el mesero agrega un artículo con el precio del platillo", async () => {
  const { j } = montar();
  const id = (await j("POST", "/api/restaurante/menu", { nombre: "Tacos al pastor", precioCentavos: 8500, categoria: "Platos" })).json.platillo.id;
  const m = await j("POST", "/api/mesas", { nombre: "Mesa 1", articulos: [{ menuId: id }, { nombre: "Libre", montoCentavos: 1000 }] }, mesero);
  assert.equal(m.status, 201);
  assert.deepEqual(m.json.articulos.map((a: { nombre: string; montoCentavos: number }) => [a.nombre, a.montoCentavos]), [["Tacos al pastor", 8500], ["Libre", 1000]]);
  const a = await j("POST", `/api/mesas/${m.json.mesa.id}/articulos`, { menuId: id }, mesero);
  assert.equal(a.status, 201);
  assert.equal(a.json.articulo.nombre, "Tacos al pastor");
  assert.equal(a.json.articulo.montoCentavos, 8500);
  // Con menuId, el precio es el del menú aunque el cliente mande otro.
  const b = await j("POST", `/api/mesas/${m.json.mesa.id}/articulos`, { menuId: id, nombre: "otro", montoCentavos: 1 }, mesero);
  assert.equal(b.json.articulo.montoCentavos, 8500);
  // La captura libre sigue igual y los platillos inexistentes o inactivos se rechazan.
  assert.equal((await j("POST", `/api/mesas/${m.json.mesa.id}/articulos`, { nombre: "Agua", montoCentavos: 3000 }, mesero)).status, 201);
  assert.equal((await j("POST", `/api/mesas/${m.json.mesa.id}/articulos`, { menuId: "nada" }, mesero)).status, 404);
  await j("PATCH", `/api/restaurante/menu/${id}`, { activo: false });
  assert.equal((await j("POST", `/api/mesas/${m.json.mesa.id}/articulos`, { menuId: id }, mesero)).status, 404);
  // La referencia queda guardada para las analíticas.
  const pos = await j("GET", `/api/pos/v1/mesas/${m.json.mesa.id}`);
  assert.equal(pos.json.mesa.articulos[0].menuId, id);
  assert.equal(pos.json.mesa.articulos[1].menuId, null);
});

test("importar CSV: vista previa, errores por fila, actualiza duplicados por nombre y guarda", async () => {
  const { j } = montar();
  await j("POST", "/api/restaurante/menu", { nombre: "Tacos", precioCentavos: 8000, categoria: "Platos" });
  const csv = ["nombre,precio,categoria,activo", "tacos,85.50,Platos,sí", '"Ensalada, de la casa",110,Entradas,', "Flan,abc,Postres,1", ",10,,", 'Agua "fresca",25,Bebidas,no', "Pan,10.123,,"].join("\r\n");
  const prev = await j("POST", "/api/restaurante/menu/importar", { csv });
  assert.equal(prev.status, 200);
  assert.equal(prev.json.guardado, false);
  assert.deepEqual(prev.json.filas.map((f: { fila: number; accion: string | null }) => [f.fila, f.accion]), [[2, "actualizar"], [3, "crear"], [4, null], [5, null], [6, "crear"], [7, null]]);
  assert.match(prev.json.filas[2].error, /precio/);
  assert.match(prev.json.filas[3].error, /nombre/);
  assert.equal(prev.json.filas[1].platillo.nombre, "Ensalada, de la casa");
  assert.equal(prev.json.validas, 3);
  assert.equal(prev.json.errores, 3);
  assert.equal((await j("GET", "/api/restaurante/menu")).json.platillos.length, 1, "la vista previa no guarda");
  const malo = await j("POST", "/api/restaurante/menu/importar", { csv, confirmar: true });
  assert.equal(malo.status, 422);
  assert.equal(malo.json.codigo, "csv_con_errores");
  assert.equal((await j("GET", "/api/restaurante/menu")).json.platillos.length, 1, "con errores no se guarda nada");
  // Sin encabezado y con el fichero corregido.
  const bueno = "tacos,85.50,Platos,sí\n\"Ensalada, de la casa\",110,Entradas,\nAgua \"fresca\",25,Bebidas,no\n";
  const ok = await j("POST", "/api/restaurante/menu/importar", { csv: bueno, confirmar: true });
  assert.equal(ok.status, 200);
  assert.deepEqual([ok.json.guardado, ok.json.creados, ok.json.actualizados], [true, 2, 1]);
  const menu = (await j("GET", "/api/restaurante/menu")).json.platillos;
  assert.equal(menu.length, 3);
  assert.equal(menu.find((p: { nombre: string }) => p.nombre === "tacos").precioCentavos, 8550);
  assert.equal(menu.find((p: { nombre: string }) => p.nombre === 'Agua "fresca"').activo, false);
  // Repetir no duplica.
  assert.equal((await j("POST", "/api/restaurante/menu/importar", { csv: bueno, confirmar: true })).json.creados, 0);
  assert.equal((await j("GET", "/api/restaurante/menu")).json.platillos.length, 3);
});

test("importar CSV: límites y archivos raros", async () => {
  const { j } = montar();
  const imp = (csv: unknown) => j("POST", "/api/restaurante/menu/importar", { csv });
  assert.equal((await imp(5)).status, 400);
  assert.equal((await imp("")).status, 400);
  assert.equal((await imp('a,"sin cerrar')).status, 400);
  assert.equal((await imp("x".repeat(300 * 1024))).status, 400);
  assert.equal((await imp(Array.from({ length: 1001 }, (_, i) => `P${i},1`).join("\n"))).status, 400);
  assert.equal((await imp("\ufeffnombre,precio\nSopa,50")).json.filas[0].accion, "crear"); // BOM y encabezado
  assert.match((await imp("a,1,b,1,sobra")).json.filas[0].error, /columnas/);
  // Encabezado reordenado con idExterno.
  const r = await imp("precio,nombre,idExterno\n12.5,Café,7");
  assert.equal(r.json.filas[0].platillo.precioCentavos, 1250);
  assert.equal(r.json.filas[0].platillo.idExterno, "7");
});

test("POST /api/pos/v1/menu sincroniza por idExterno sin duplicar", async () => {
  const { j } = montar();
  const envio = (platillos: unknown[]) => j("POST", "/api/pos/v1/menu", { platillos });
  const a = await envio([{ idExterno: "p1", nombre: "Hamburguesa", precio: 150, categoria: "Platos" }, { idExterno: "p2", nombre: "Refresco", precio: "30.00", activo: false }]);
  assert.equal(a.status, 200);
  assert.deepEqual([a.json.creados, a.json.actualizados, a.json.version], [2, 0, "v1"]);
  // El POS cambia el nombre y el precio: se actualiza el mismo platillo.
  const b = await envio([{ idExterno: "p1", nombre: "Hamburguesa doble", precio: 175.5 }]);
  assert.deepEqual([b.json.creados, b.json.actualizados], [0, 1]);
  const menu = (await j("GET", "/api/restaurante/menu")).json.platillos;
  assert.equal(menu.length, 2);
  const h = menu.find((p: { idExterno: string }) => p.idExterno === "p1");
  assert.deepEqual([h.nombre, h.precioCentavos], ["Hamburguesa doble", 17550]);
  // Un error en una fila no guarda nada.
  const c = await envio([{ idExterno: "p3", nombre: "Bueno", precio: 10 }, { idExterno: "p4", nombre: "Malo", precio: -5 }]);
  assert.equal(c.status, 422);
  assert.equal(c.json.codigo, "menu_con_errores");
  assert.equal((await j("GET", "/api/restaurante/menu")).json.platillos.length, 2);
  assert.equal((await j("POST", "/api/pos/v1/menu", { platillos: "x" })).status, 400);
  assert.equal((await envio([5])).status, 422);
});

// ---------- ranking ----------

test("platillos más pedidos: veces, ingreso y tendencia contra el periodo anterior", async () => {
  const { db, j } = montar();
  sembrarCaso(db);
  const r = await j("GET", "/api/restaurante/platillos?desde=2026-12-14&hasta=2026-12-14");
  assert.equal(r.status, 200);
  assert.equal(r.json.sinDatos, false);
  assert.deepEqual(r.json.anterior, { desde: "2026-12-13T06:00:00.000Z", hasta: "2026-12-14T06:00:00.000Z" });
  assert.deepEqual(
    r.json.platillos.map((p: Record<string, unknown>) => [p.nombre, p.veces, p.ingresoCentavos, p.vecesAnterior, p.variacionBps, p.tendencia]),
    [["Tacos", 3, 24000, 2, 5000, "sube"], ["Pizza", 1, 9000, 0, null, "nuevo"]],
  );
  const vacio = await j("GET", "/api/restaurante/platillos?desde=2025-01-01&hasta=2025-01-02");
  assert.equal(vacio.json.sinDatos, true);
});

// ---------- API para POS ----------

test("export POS: forma estable, medios, totales y paginación", async () => {
  const { db, j } = montar();
  sembrarCaso(db);
  const l = await j("GET", "/api/pos/v1/mesas?desde=2026-12-14&hasta=2026-12-14&limite=2&pagina=1");
  assert.equal(l.status, 200);
  assert.deepEqual([l.json.version, l.json.pagina, l.json.limite, l.json.total, l.json.hayMas], ["v1", 1, 2, 3, true]);
  assert.deepEqual(l.json.mesas.map((m: { id: string }) => m.id), ["M1", "M2"]);
  const p2 = await j("GET", "/api/pos/v1/mesas?desde=2026-12-14&hasta=2026-12-14&limite=2&pagina=2");
  assert.deepEqual([p2.json.mesas.map((m: { id: string }) => m.id), p2.json.hayMas], [["M3"], false]);
  assert.deepEqual((await j("GET", "/api/pos/v1/mesas?estado=abierta")).json.mesas, []); // M3 está en `pagando`
  assert.equal((await j("GET", "/api/pos/v1/mesas?estado=cerrada")).json.total, 3);
  assert.equal((await j("GET", "/api/pos/v1/mesas?estado=rara")).status, 400);
  assert.equal((await j("GET", "/api/pos/v1/mesas?limite=101")).status, 400);
  assert.equal((await j("GET", "/api/pos/v1/mesas?pagina=0")).status, 400);

  const d = await j("GET", "/api/pos/v1/mesas/M2");
  assert.equal(d.status, 200);
  const m = d.json.mesa;
  assert.deepEqual(Object.keys(m), ["folio", "id", "nombre", "estado", "creadaEn", "cerradaEn", "articulos", "comensales", "totales"]);
  assert.equal(m.folio, "M2");
  assert.deepEqual(Object.keys(m.articulos[0]), ["id", "nombre", "montoCentavos", "paraTodaLaMesa", "menuId", "reclamadoPor"]);
  assert.deepEqual(Object.keys(m.comensales[0]), ["id", "nombre", "consumoCentavos", "propinaCentavos", "totalCentavos", "pagos"]);
  const pagos = m.comensales.flatMap((c: { id: string; pagos: { medio: string; montoCentavos: number; pagadoPorComensalId: string }[] }) => c.pagos.map((p) => [c.id, p.medio, p.montoCentavos, p.pagadoPorComensalId]));
  assert.deepEqual(pagos, [["carla", "codi_push", 4400, "carla"], ["dani", "efectivo", 2200, "dani"], ["fer", "cubierto_por_comensal", 1100, "gus"]]);
  assert.deepEqual(m.comensales[0].pagos[0], { cobroId: "c-carla", medio: "codi_push", montoCentavos: 4400, pagadoPorComensalId: "carla", pagadoEn: "2026-12-14T13:00:00.000Z" });
  assert.equal(m.totales.cobradoCentavos, 7700);
  assert.equal(m.totales.codiCentavos, 5500);
  assert.equal(m.totales.tradicionalCentavos, 2200);
  assert.deepEqual(Object.keys(m.totales), ["consumoCentavos", "propinaCentavos", "totalCentavos", "cobradoCentavos", "codiCentavos", "tradicionalCentavos", "pendienteCentavos"]);
  assert.equal((await j("GET", "/api/pos/v1/mesas/nada")).status, 404);
});

// ---------- estado de Pey ----------

test("estado de Pey: solo sí/no y la URL del webhook, nunca los secretos", async () => {
  const { j } = montar({ restaurante: { token: RT, pey: { modo: "real", medio: "push_notification", apiKey: true, secretoWebhook: false, urlPublica: "https://mesa.test/" } } });
  const r = await j("GET", "/api/restaurante/pey");
  assert.deepEqual(r.json, {
    configurado: false, modo: "real", medio: "push_notification", apiKey: true, secretoWebhook: false, urlWebhook: "https://mesa.test/webhooks/pey",
    webhookPos: { configurado: false, host: null }, comoConfigurar: "npm run configurar",
  });
  const sin = await montar().j("GET", "/api/restaurante/pey");
  assert.equal(sin.json.configurado, false);
  assert.equal(sin.json.urlWebhook, null);
});

// ---------- webhook saliente ----------

type Recibido = { cabeceras: IncomingMessage["headers"]; cuerpo: string };
async function servidorFalso(responder: () => number) {
  const recibidos: Recibido[] = [];
  const srv = createServer((req, res) => {
    let cuerpo = "";
    req.on("data", (c) => (cuerpo += c));
    req.on("end", () => { recibidos.push({ cabeceras: req.headers, cuerpo }); res.writeHead(responder()).end(); });
  });
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  const { port } = srv.address() as { port: number };
  return { recibidos, url: `http://127.0.0.1:${port}/pos`, cerrar: () => new Promise<void>((ok) => srv.close(() => ok())) };
}
const esperar = async (cond: () => boolean) => { for (let i = 0; i < 200 && !cond(); i++) await new Promise((r) => setTimeout(r, 10)); };

async function cerrarUnaMesa(c: ReturnType<typeof montar>) {
  const m = await c.j("POST", "/api/mesas", { nombre: "Mesa 9", articulos: [{ nombre: "Tacos", montoCentavos: 10000 }] }, mesero);
  const id = m.json.mesa.id;
  await c.j("POST", `/api/mesas/${id}/comensales`, { nombre: "Ana" }, {});
  return { id, cierre: await c.j("POST", `/api/mesas/${id}/pagada-tradicional`, { metodo: "efectivo" }, mesero) };
}

test("webhook saliente (respaldo por entorno): evento mesa.cerrada del contrato y firma HMAC-SHA256 de compatibilidad", async () => {
  const srv = await servidorFalso(() => 200);
  try {
    const c = montar({ restaurante: { token: RT, webhookPos: { url: srv.url, secreto: "secreto-falso", esperasMs: [5], permitirHttpLocal: true } } });
    const { id, cierre } = await cerrarUnaMesa(c);
    assert.equal(cierre.status, 200);
    await esperar(() => srv.recibidos.length >= 1);
    assert.equal(srv.recibidos.length, 1);
    const r = srv.recibidos[0]!;
    const marca = String(r.cabeceras["mesa-timestamp"]);
    assert.equal(marca, String(AHORA / 1000));
    const esperada = `sha256=${createHmac("sha256", "secreto-falso").update(`${marca}.${r.cuerpo}`).digest("hex")}`;
    assert.equal(r.cabeceras["x-mesa-firma"], esperada);
    assert.equal(firmar("secreto-falso", marca, r.cuerpo), esperada);
    assert.notEqual(firmar("otro", marca, r.cuerpo), esperada);
    const cuerpo = JSON.parse(r.cuerpo);
    assert.equal(cuerpo.evento, "mesa.cerrada");
    assert.equal(cuerpo.version, "mesa.pos.v1");
    assert.equal(r.cabeceras["mesa-evento-id"], cuerpo.id);
    assert.equal(cuerpo.folio, id);
    assert.equal(cuerpo.totalCentavos, 11000);
    assert.equal(cuerpo.pagos[0].medio, "efectivo");
    // No se manda otra vez si la mesa ya estaba cerrada.
    await c.j("POST", `/api/mesas/${id}/cerrar`, {}, mesero);
    await new Promise((ok) => setTimeout(ok, 50));
    assert.equal(srv.recibidos.length, 1);
    assert.equal((await c.j("GET", "/api/restaurante/pey")).json.webhookPos.host.startsWith("127.0.0.1"), true);
  } finally {
    await srv.cerrar();
  }
});

test("webhook saliente: reintenta ante un 500 y un fallo no impide cerrar la mesa", async () => {
  let intentos = 0;
  const srv = await servidorFalso(() => (++intentos < 3 ? 500 : 200));
  try {
    const c = montar({ restaurante: { token: RT, webhookPos: { url: srv.url, secreto: "s", esperasMs: [5, 5, 5], permitirHttpLocal: true } } });
    const { id, cierre } = await cerrarUnaMesa(c);
    assert.equal(cierre.status, 200);
    assert.equal(cierre.json.mesaCerrada, true);
    await esperar(() => srv.recibidos.length >= 3);
    assert.equal(srv.recibidos.length, 3); // dos 500 y un 200; se detiene al primer 2xx
    assert.equal((await c.j("GET", `/api/mesas/${id}`, undefined, {})).json.mesa.estado, "cerrada");
  } finally {
    await srv.cerrar();
  }
});

test("webhook saliente: con el POS caído la mesa cierra igual", async () => {
  const srv = await servidorFalso(() => 200);
  const url = srv.url;
  await srv.cerrar(); // nadie escucha en ese puerto
  const c = montar({ restaurante: { token: RT, webhookPos: { url, secreto: "s", esperasMs: [5], permitirHttpLocal: true } } });
  const { cierre } = await cerrarUnaMesa(c);
  assert.equal(cierre.status, 200);
  assert.equal(cierre.json.mesaCerrada, true);
});

test("webhook saliente: solo https (http únicamente a localhost en pruebas)", () => {
  assert.throws(() => montar({ restaurante: { token: RT, webhookPos: { url: "http://pos.example.com/x", secreto: "s" } } }), /https/);
  assert.throws(() => montar({ restaurante: { token: RT, webhookPos: { url: "http://127.0.0.1/x", secreto: "s" } } }), /https/);
  assert.doesNotThrow(() => montar({ restaurante: { token: RT, webhookPos: { url: "https://pos.example.com/x", secreto: "s" } } }));
});

// ---------- migración ----------

test("migración v5 → v6 sobre una copia de base con datos: conserva todo y agrega menú", () => {
  const dir = mkdtempSync(join(tmpdir(), "mesa-mig-"));
  const origen = join(dir, "v4.db");
  // Base v5: el esquema de antes de #36 (sin menu ni articulos.menu_id), con datos.
  const v4 = new DatabaseSync(origen);
  v4.exec("PRAGMA foreign_keys = ON;");
  const nueva = abrirDb(":memory:");
  const ddl = (nueva.prepare("SELECT sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'menu%' AND name NOT LIKE 'pos_config%' AND name NOT LIKE 'llaves_mesa%' AND name NOT LIKE 'marca_guardada%'").all() as { sql: string }[])
    .map((x) => x.sql.replace(/,\s*menu_id TEXT REFERENCES menu\(id\)[^\n]*/, "")).join(";\n");
  v4.exec(ddl);
  v4.exec(`INSERT INTO mesas (id, nombre, estado, creada_en) VALUES ('m1', 'Vieja', 'abierta', '2026-12-01T00:00:00.000Z');
           INSERT INTO articulos (id, mesa_id, nombre, monto_centavos, orden) VALUES ('a1', 'm1', 'Tacos', 8000, 1);
           PRAGMA user_version = 5;`);
  v4.close();
  const copia = join(dir, "copia.db");
  copyFileSync(origen, copia);
  const db = abrirDb(copia);
  assert.equal((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 13);
  assert.deepEqual(db.prepare("SELECT id, nombre, monto_centavos AS m, menu_id FROM articulos").all().map((x) => ({ ...x })), [{ id: "a1", nombre: "Tacos", m: 8000, menu_id: null }]);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM mesas").get() as { n: number }).n, 1);
  db.prepare("INSERT INTO menu (id, nombre, precio_centavos, creado_en) VALUES ('p', 'Sopa', 5000, 'x')").run();
  db.prepare("UPDATE articulos SET menu_id = 'p' WHERE id = 'a1'").run();
  db.close();
  assert.equal((abrirDb(copia).prepare("SELECT menu_id FROM articulos").get() as { menu_id: string }).menu_id, "p"); // reabrir no rompe nada
});
