// Moneda por platillo (v1.11): CRUD de la hoja del menú, JPY sin decimales, migración v6 → v7, y que el mesero solo pueda cobrar platillos en MXN.
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { abrirDb } from "../db.ts";
import { crearApp } from "../app.ts";
import { MONEDAS } from "./monedas.ts";

const RT = "token-restaurante";
const PT = "token-mesero";
const rest = { "x-restaurante-token": RT };
const mesero = { "x-panel-token": PT };

function montar() {
  const db = abrirDb(":memory:");
  const app = crearApp(db, { panelToken: PT, restaurante: { token: RT } });
  const j = async (metodo: string, url: string, payload?: unknown, headers: Record<string, string> = rest) => {
    const r = await app.inject({ method: metodo as "GET", url, payload: payload as object | undefined, headers });
    return { status: r.statusCode, json: r.body ? r.json() : null };
  };
  return { db, j };
}

test("hoja del menú: crear con moneda, editarla, listar con conteo por moneda, y errores", async () => {
  const { j } = montar();
  const a = await j("POST", "/api/restaurante/menu", { nombre: "Tacos", precioCentavos: 8550 });
  assert.equal(a.status, 201);
  assert.equal(a.json.platillo.moneda, "MXN"); // por omisión
  const b = await j("POST", "/api/restaurante/menu", { nombre: "Hot dog", precioCentavos: 1000, moneda: "USD", categoria: "Antojos" });
  assert.equal(b.json.platillo.moneda, "USD");
  const id = b.json.platillo.id;
  assert.equal((await j("PATCH", `/api/restaurante/menu/${id}`, { moneda: "EUR" })).json.platillo.moneda, "EUR");
  const lista = (await j("GET", "/api/restaurante/menu")).json;
  assert.deepEqual(lista.monedas, [...MONEDAS]);
  assert.deepEqual(lista.porMoneda, { MXN: 1, EUR: 1 }); // se cuenta por moneda; no se suman precios de monedas distintas
  // errores
  const mala = await j("POST", "/api/restaurante/menu", { nombre: "X", precioCentavos: 1000, moneda: "BTC" });
  assert.equal(mala.status, 400);
  assert.match(mala.json.error, /MXN/);
  assert.equal((await j("PATCH", `/api/restaurante/menu/${id}`, { moneda: "usd" })).status, 400); // el código va en mayúsculas
  assert.equal((await j("POST", "/api/restaurante/menu", { nombre: "Gratis", precioCentavos: 0 })).status, 400); // precio > 0
  const dup = await j("POST", "/api/restaurante/menu", { nombre: "TACOS", precioCentavos: 100 });
  assert.equal(dup.status, 409);
  assert.equal(dup.json.codigo, "platillo_duplicado");
  assert.equal((await j("PATCH", `/api/restaurante/menu/${id}`, { nombre: "tacos" })).status, 409);
  assert.equal((await j("PATCH", `/api/restaurante/menu/${id}`, { nombre: "Hot dog" })).status, 200); // su propio nombre no es duplicado
});

test("JPY no usa decimales: solo se guardan unidades enteras", async () => {
  const { j } = montar();
  const mal = await j("POST", "/api/restaurante/menu", { nombre: "Ramen", precioCentavos: 85050, moneda: "JPY" });
  assert.equal(mal.status, 400);
  assert.match(mal.json.error, /JPY/);
  const ok = await j("POST", "/api/restaurante/menu", { nombre: "Ramen", precioCentavos: 120000, moneda: "JPY" });
  assert.equal(ok.status, 201);
  // Pasar un platillo con centavos a JPY también se rechaza.
  const t = await j("POST", "/api/restaurante/menu", { nombre: "Tacos", precioCentavos: 8550 });
  assert.equal((await j("PATCH", `/api/restaurante/menu/${t.json.platillo.id}`, { moneda: "JPY" })).status, 400);
});

test("el mesero no puede agregar un platillo en USD a una mesa y el selector solo ofrece MXN", async () => {
  const { j } = montar();
  const mx = (await j("POST", "/api/restaurante/menu", { nombre: "Tacos", precioCentavos: 8550 })).json.platillo.id;
  const us = (await j("POST", "/api/restaurante/menu", { nombre: "Hot dog", precioCentavos: 1000, moneda: "USD" })).json.platillo.id;
  const sel = (await j("GET", "/api/menu", undefined, mesero)).json;
  assert.deepEqual(sel.platillos.map((p: { id: string }) => p.id), [mx]);
  assert.equal(sel.omitidos, 1);
  const mesa = (await j("POST", "/api/mesas", { nombre: "Mesa 1" }, mesero)).json.mesa.id;
  const r = await j("POST", `/api/mesas/${mesa}/articulos`, { menuId: us }, mesero);
  assert.equal(r.status, 400);
  assert.equal(r.json.codigo, "moneda_no_cobrable");
  assert.match(r.json.error, /Solo se pueden cobrar platillos en pesos \(CoDi cobra en MXN\)/);
  assert.equal((await j("POST", "/api/mesas", { nombre: "Mesa 2", articulos: [{ menuId: us }] }, mesero)).status, 400);
  assert.equal((await j("POST", `/api/mesas/${mesa}/articulos`, { menuId: mx }, mesero)).status, 201);
  assert.equal((await j("GET", `/api/mesas/${mesa}`)).json.articulos.length, 1); // nada del platillo en USD quedó en la mesa
});

test("CSV y POS aceptan la columna moneda (MXN por omisión) y rechazan códigos desconocidos", async () => {
  const { j } = montar();
  const csv = "nombre,precio,moneda,categoria\nTacos,85.50,,Platos\nHot dog,10.00,usd,Antojos\nRamen,1200,JPY,Asia";
  const prev = (await j("POST", "/api/restaurante/menu/importar", { csv })).json;
  assert.equal(prev.errores, 0);
  assert.deepEqual(prev.filas.map((f: { platillo: { moneda: string } }) => f.platillo.moneda), ["MXN", "USD", "JPY"]);
  assert.equal((await j("POST", "/api/restaurante/menu/importar", { csv, confirmar: true })).json.creados, 3);
  const guardado = (await j("GET", "/api/restaurante/menu")).json.platillos as { nombre: string; moneda: string; precioCentavos: number }[];
  assert.deepEqual(guardado.map((p) => [p.nombre, p.moneda, p.precioCentavos]).sort(), [["Hot dog", "USD", 1000], ["Ramen", "JPY", 120000], ["Tacos", "MXN", 8550]]);
  // Sin la columna, el CSV sin encabezado sigue siendo MXN
  assert.equal((await j("POST", "/api/restaurante/menu/importar", { csv: "Sopa,50,Platos,sí", confirmar: true })).json.creados, 1);
  // Errores por fila
  const feo = (await j("POST", "/api/restaurante/menu/importar", { csv: "nombre,precio,moneda\nA,1,BTC\nB,1.5,JPY" })).json;
  assert.equal(feo.errores, 2);
  assert.match(feo.filas[0].error, /moneda/);
  assert.match(feo.filas[1].error, /JPY/);
  // POS
  const pos = await j("POST", "/api/pos/v1/menu", { platillos: [{ idExterno: "e1", nombre: "Pizza", precio: 5, moneda: "EUR" }, { idExterno: "e2", nombre: "Pasta", precio: 6 }] });
  assert.equal(pos.status, 200);
  const monedas = Object.fromEntries(((await j("GET", "/api/restaurante/menu")).json.platillos as { nombre: string; moneda: string }[]).map((p) => [p.nombre, p.moneda]));
  assert.equal(monedas.Pizza, "EUR");
  assert.equal(monedas.Pasta, "MXN");
  assert.equal((await j("POST", "/api/pos/v1/menu", { platillos: [{ nombre: "Mala", precio: 5, moneda: "XXX" }] })).status, 422);
});

test("migración v6 → v7 con datos: los platillos existentes quedan en MXN", () => {
  const dir = mkdtempSync(join(tmpdir(), "mesa-mig7-"));
  const origen = join(dir, "v6.db");
  const nueva = abrirDb(origen);
  nueva.exec("INSERT INTO menu (id, nombre, precio_centavos, creado_en) VALUES ('p1', 'Sopa', 5000, 'x'), ('p2', 'Flan', 6000, 'x');");
  nueva.exec("ALTER TABLE menu DROP COLUMN moneda; DROP TABLE pos_config; DROP TABLE llaves_mesa; DROP TABLE marca_guardada; PRAGMA user_version = 6;"); // así era la base antes de v7
  nueva.close();
  const v6 = new DatabaseSync(origen);
  assert.equal((v6.prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 6);
  v6.close();
  const copia = join(dir, "copia.db");
  copyFileSync(origen, copia);
  const db = abrirDb(copia);
  assert.equal((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 11);
  assert.deepEqual(db.prepare("SELECT id, precio_centavos AS p, moneda FROM menu ORDER BY id").all().map((x) => ({ ...x })), [{ id: "p1", p: 5000, moneda: "MXN" }, { id: "p2", p: 6000, moneda: "MXN" }]);
  db.close();
  assert.equal((abrirDb(copia).prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 11); // reabrir no migra de nuevo
});
