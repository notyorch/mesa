import { test } from "node:test";
import assert from "node:assert/strict";
import { abrirDb, sembrarPrueba } from "./db.ts";
import { crearApp } from "./app.ts";

const db = abrirDb(":memory:");
sembrarPrueba(db);
const app = crearApp(db);

test("/m/demo y /panel responden HTML con el diseño cargado desde /diseno", async () => {
  for (const url of ["/m/demo", "/panel"]) {
    const r = await app.inject({ url });
    assert.equal(r.statusCode, 200);
    assert.match(r.body, /\/diseno\/tokens\.css/);
    assert.match(r.body, /\/diseno\/bundle\.js/);
  }
});

test("/diseno se sirve desde la carpeta compartida", async () => {
  for (const f of ["tokens.css", "bundle.css", "bundle.js"]) {
    assert.equal((await app.inject({ url: `/diseno/${f}` })).statusCode, 200);
  }
});

test("/api/mesas/demo devuelve la cuenta del caso §3.4", async () => {
  const r = await app.inject({ url: "/api/mesas/demo" });
  const d = r.json();
  assert.equal(d.cuenta.totalCentavos, 58300);
  assert.equal(d.pagadoCentavos, 20350);
  assert.equal(d.faltaCentavos, 37950);
  assert.equal((await app.inject({ url: "/api/mesas/nada" })).statusCode, 404);
});
