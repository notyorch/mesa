// Gráficas y estimación de platillos (v1.20), archivo de platillos usados y migración v12 → v13.
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { abrirDb } from "../db.ts";
import { crearApp } from "../app.ts";
import { estimar, MIN_DIAS_CON_PEDIDOS, MIN_PEDIDOS } from "./estimacion.ts";

const RT = "token-restaurante";
const PT = "token-mesero";
const rest = { "x-restaurante-token": RT };
const DIA = 86_400_000;
const AHORA = Date.parse("2026-12-15T18:00:00.000Z"); // martes 15 dic, 12:00 en CDMX

const diaDe = (ms: number) => new Date(ms - 6 * 3_600_000).toISOString().slice(0, 10);
/** Los 28 días completos antes del día de AHORA, en orden. */
const ventana = Array.from({ length: 28 }, (_, i) => diaDe(AHORA - (28 - i) * DIA));
const futuros = Array.from({ length: 7 }, (_, i) => diaDe(AHORA + (i + 1) * DIA));

function montar() {
  const db = abrirDb(":memory:");
  const app = crearApp(db, { panelToken: PT, reloj: () => new Date(AHORA), restaurante: { token: RT } });
  const j = async (metodo: string, url: string, payload?: unknown, headers: Record<string, string> = rest) => {
    const r = await app.inject({ method: metodo as "GET", url, payload: payload as object | undefined, headers });
    return { status: r.statusCode, json: r.body ? r.json() : null };
  };
  return { db, j };
}

let n = 0;
/** Siembra `cuantos` artículos del platillo en una mesa creada ese día (12:00 en CDMX). */
function pedir(db: DatabaseSync, menuId: string, dia: string, cuantos: number) {
  const mesa = `m${++n}`;
  db.prepare("INSERT INTO mesas (id, nombre, estado, creada_en) VALUES (?, ?, 'abierta', ?)").run(mesa, mesa, `${dia}T18:00:00.000Z`);
  for (let i = 0; i < cuantos; i++) db.prepare("INSERT INTO articulos (id, mesa_id, nombre, monto_centavos, orden, menu_id) VALUES (?, ?, 'x', 1000, ?, ?)").run(`${mesa}-${i}`, mesa, i + 1, menuId);
}
function platillo(db: DatabaseSync, id: string, nombre = id) {
  db.prepare("INSERT INTO menu (id, nombre, precio_centavos, categoria, creado_en) VALUES (?, ?, 1000, 'Platos', '2026-11-01T00:00:00.000Z')").run(id, nombre);
}

test("estimar: serie plana de 2 pedidos al día → estimado 2 y banda sin ancho", () => {
  const e = estimar(ventana, ventana.map(() => 2), futuros);
  assert.equal(e.suficiente, true);
  assert.equal(e.proyeccion!.length, 7);
  for (const p of e.proyeccion!) assert.deepEqual([p.estimado, p.min, p.max], [2, 2, 2]);
});

test("estimar: semana con picos (más en sábado) → cada día toma el promedio de su día de la semana, con banda", () => {
  const pedidos = ventana.map((d, i) => (new Date(`${d}T00:00:00Z`).getUTCDay() === 6 ? 10 : 2) + (i % 2)); // sábados 10-11, resto 2-3
  const e = estimar(ventana, pedidos, futuros);
  const sabado = e.proyeccion!.find((p) => new Date(`${p.dia}T00:00:00Z`).getUTCDay() === 6)!;
  const martes = e.proyeccion!.find((p) => new Date(`${p.dia}T00:00:00Z`).getUTCDay() === 2)!;
  assert.ok(sabado.estimado > martes.estimado * 3, `sábado ${sabado.estimado} vs martes ${martes.estimado}`);
  assert.ok(sabado.min < sabado.estimado && sabado.estimado < sabado.max);
  assert.ok(martes.min >= 0);
});

test("estimar: serie creciente → el estimado es el promedio del mes (no sigue el crecimiento) y la banda es ancha", () => {
  const pedidos = ventana.map((_, i) => i + 1); // 1 … 28
  const e = estimar(ventana, pedidos, futuros);
  const media = pedidos.reduce((a, b) => a + b, 0) / 28; // 14.5; cada día de la semana promedia entre 11 y 18
  for (const p of e.proyeccion!) assert.ok(Math.abs(p.estimado - media) < 4, `${p.dia}: ${p.estimado}`);
  assert.ok(e.proyeccion!.every((p) => p.max - p.min > 4)); // la dispersión es grande y se ve en la banda
});

test("estimar: pocos datos → sin proyección y con lo que lleva", () => {
  const pocos = ventana.map((_, i) => (i < 5 ? 3 : 0)); // 15 pedidos pero solo 5 días con pedidos
  const a = estimar(ventana, pocos, futuros);
  assert.equal(a.suficiente, false);
  assert.equal(a.proyeccion, null);
  assert.deepEqual(a.llevas, { diasConPedidos: 5, pedidos: 15 });
  const pocosPedidos = ventana.map((_, i) => (i < 8 ? 1 : 0)); // 8 días pero 8 pedidos
  assert.equal(estimar(ventana, pocosPedidos, futuros).suficiente, false);
  const justo = ventana.map((_, i) => (i < MIN_DIAS_CON_PEDIDOS ? 2 : 0)); // 7 días, 14 pedidos
  assert.equal(estimar(ventana, justo, futuros).suficiente, true);
  assert.ok(MIN_PEDIDOS === 10);
});

test("GET /platillos trae porDia alineado con dias y la estimación se recalcula con cada pedido", async () => {
  const { db, j } = montar();
  platillo(db, "taco", "Tacos");
  platillo(db, "sopa", "Sopa");
  pedir(db, "taco", "2026-12-13", 2);
  pedir(db, "taco", "2026-12-15", 1);
  pedir(db, "sopa", "2026-12-14", 1);
  const r = (await j("GET", "/api/restaurante/platillos?desde=2026-12-13&hasta=2026-12-15")).json;
  assert.deepEqual(r.dias, ["2026-12-13", "2026-12-14", "2026-12-15"]);
  const taco = r.platillos.find((p: { menuId: string }) => p.menuId === "taco");
  assert.deepEqual(taco.porDia, [2, 0, 1]);
  assert.equal(taco.veces, 3);

  // 6 días con pedidos: aún no alcanza.
  for (let i = 1; i <= 6; i++) pedir(db, "taco", ventana[ventana.length - i]!, 2);
  const antes = (await j("GET", "/api/restaurante/platillos/taco/estimacion")).json;
  assert.equal(antes.suficiente, false);
  assert.equal(antes.proyeccion, null);
  assert.deepEqual(antes.llevas, { diasConPedidos: 6, pedidos: 14 }); // el pedido de hoy no cuenta: el día sigue en curso
  assert.equal(antes.historial.length, 29);
  assert.equal(antes.historial.at(-1).parcial, true);
  assert.equal(antes.historial.at(-1).pedidos, 1); // el pedido de hoy se ve, pero no entra al cálculo
  // Un día más con pedidos → ya hay estimación.
  pedir(db, "taco", ventana[ventana.length - 8]!, 2);
  const despues = (await j("GET", "/api/restaurante/platillos/taco/estimacion")).json;
  assert.equal(despues.suficiente, true);
  assert.equal(despues.proyeccion.length, 7);
  assert.equal(despues.proyeccion[0].dia, "2026-12-16");
  assert.match(despues.metodo, /desviación estándar/);
  assert.equal((await j("GET", "/api/restaurante/platillos/nada/estimacion")).status, 404);
  assert.equal((await j("GET", "/api/restaurante/platillos/taco/estimacion", undefined, {})).status, 401);
});

test("borrar: un platillo nunca usado se borra; uno usado se archiva, conserva historial y se restaura", async () => {
  const { db, j } = montar();
  platillo(db, "libre", "Libre");
  platillo(db, "usado", "Usado");
  for (let i = 1; i <= 8; i++) pedir(db, "usado", ventana[ventana.length - i]!, 2);

  assert.deepEqual((await j("DELETE", "/api/restaurante/menu/libre")).json, { ok: true, archivado: false });
  const lista = (await j("GET", "/api/restaurante/menu")).json;
  assert.deepEqual(lista.platillos.map((p: { id: string }) => p.id), ["usado"]);
  assert.equal(lista.platillos[0].usos, 16);

  assert.deepEqual((await j("DELETE", "/api/restaurante/menu/usado")).json, { ok: true, archivado: true });
  const tras = (await j("GET", "/api/restaurante/menu")).json;
  assert.deepEqual(tras.platillos, []);
  assert.equal(tras.archivados.length, 1);
  assert.ok(tras.archivados[0].archivadoEn);
  assert.equal(tras.archivados[0].activo, false);
  // No se ofrece al mesero, ni se puede agregar a una mesa, ni editar.
  assert.deepEqual((await j("GET", "/api/menu", undefined, { "x-panel-token": PT })).json.platillos, []);
  const mesa = await j("POST", "/api/mesas", { nombre: "Mesa 9", articulos: [{ menuId: "usado" }] }, { "x-panel-token": PT });
  assert.equal(mesa.status, 404);
  assert.equal((await j("PATCH", "/api/restaurante/menu/usado", { precioCentavos: 500 })).json.codigo, "platillo_archivado");
  // Ranking y estimación lo conservan.
  const rango = `desde=${ventana[0]}&hasta=${ventana.at(-1)}`;
  const rank = (await j("GET", `/api/restaurante/platillos?${rango}`)).json;
  assert.equal(rank.platillos[0].veces, 16);
  assert.equal(rank.platillos[0].archivado, true);
  const est = (await j("GET", "/api/restaurante/platillos/usado/estimacion")).json;
  assert.equal(est.suficiente, true);
  assert.equal(est.platillo.archivado, true);
  // Un nombre archivado no se duplica a mano.
  const dup = await j("POST", "/api/restaurante/menu", { nombre: "usado", precioCentavos: 1000 });
  assert.equal(dup.status, 409);
  assert.equal(dup.json.codigo, "platillo_archivado");

  const r = await j("POST", "/api/restaurante/menu/usado/restaurar");
  assert.equal(r.json.platillo.archivadoEn, null);
  assert.equal(r.json.platillo.activo, true);
  assert.equal((await j("GET", "/api/menu", undefined, { "x-panel-token": PT })).json.platillos.length, 1);
  assert.equal((await j("POST", "/api/restaurante/menu/usado/restaurar")).json.codigo, "platillo_no_archivado");
});

test("CSV y POS: un platillo archivado con el mismo nombre se restaura en vez de duplicarse", async () => {
  const { db, j } = montar();
  platillo(db, "usado", "Usado");
  pedir(db, "usado", "2026-12-14", 1);
  await j("DELETE", "/api/restaurante/menu/usado");
  const csv = "nombre,precio,categoria,activo\nUSADO,45,Platos,sí\nNuevo,20,Platos,sí";
  const vista = (await j("POST", "/api/restaurante/menu/importar", { csv })).json;
  assert.deepEqual(vista.filas.map((f: { accion: string }) => f.accion), ["restaurar", "crear"]);
  const g = (await j("POST", "/api/restaurante/menu/importar", { csv, confirmar: true })).json;
  assert.deepEqual([g.creados, g.actualizados, g.restaurados], [1, 0, 1]);
  const lista = (await j("GET", "/api/restaurante/menu")).json;
  assert.equal(lista.platillos.length, 2);
  assert.equal(lista.archivados.length, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM menu").get()!.n, 2);
});

test("migración v12 → v13 con datos: añade archivado_en vacío y conserva todo", () => {
  const dir = mkdtempSync(join(tmpdir(), "mesa-mig13-"));
  const origen = join(dir, "v12.db");
  const nueva = abrirDb(origen);
  platillo(nueva, "p1", "Sopa");
  platillo(nueva, "p2", "Flan");
  pedir(nueva, "p1", "2026-12-14", 2);
  nueva.exec("ALTER TABLE menu DROP COLUMN archivado_en; PRAGMA user_version = 12;"); // así era la base antes de v13
  nueva.close();
  const v12 = new DatabaseSync(origen);
  assert.ok(!(v12.prepare("PRAGMA table_info(menu)").all() as { name: string }[]).some((c) => c.name === "archivado_en"));
  v12.close();
  const copia = join(dir, "copia.db");
  copyFileSync(origen, copia);
  const db = abrirDb(copia);
  assert.equal((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 13);
  assert.deepEqual(db.prepare("SELECT id, nombre, archivado_en FROM menu ORDER BY id").all().map((x) => ({ ...x })), [{ id: "p1", nombre: "Sopa", archivado_en: null }, { id: "p2", nombre: "Flan", archivado_en: null }]);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM articulos WHERE menu_id = 'p1'").get() as { n: number }).n, 2);
  db.close();
  const otra = abrirDb(copia); // reabrir no migra de nuevo
  assert.equal((otra.prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 13);
  otra.close();
});
