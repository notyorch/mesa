// Token por comensal (#55, hallazgo 13): un comensal no lee ni actúa por otro de su misma mesa. Usa `crearApp` de ../app.ts, sin el envoltorio de pruebas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { crearApp } from "../app.ts";
import { abrirDb } from "../db.ts";

const PT = "k3J9xQ2mZp7LwV4tR8nB5cYd";
const RT = "Hs6Fa1Ge0Uo8Ni3Xj9Tr2Wb7";
const AHORA = Date.parse("2026-12-15T18:00:00.000Z");

function montar() {
  const db = abrirDb(":memory:");
  const app = crearApp(db, { panelToken: PT, restaurante: { token: RT }, reloj: () => new Date(AHORA) });
  const j = async (metodo: string, url: string, headers: Record<string, string> = {}, payload?: object) => {
    const r = await app.inject({ method: metodo as "GET", url, headers, payload });
    return { status: r.statusCode, body: r.body, json: r.body ? (r.json() as Record<string, any>) : {} };
  };
  return { db, app, j };
}

/** Dos mesas abiertas no pueden llamarse igual (409 mesa_duplicada): quien necesite más de una pasa otro nombre. */
async function mesaConDos(c: ReturnType<typeof montar>, nombreMesa = "Mesa 1") {
  const m = (await c.j("POST", "/api/mesas", { "x-panel-token": PT }, { nombre: nombreMesa, articulos: [{ nombre: "Tacos", montoCentavos: 12000 }, { nombre: "Nachos", montoCentavos: 9000 }] })).json;
  const mesa = m.mesa.id as string, taco = m.articulos[0].id as string, nachos = m.articulos[1].id as string;
  const unir = async (nombre: string) => {
    const r = (await c.j("POST", `/api/mesas/${mesa}/comensales`, {}, { nombre })).json;
    return { id: r.comensal.id as string, token: r.token as string, h: { "x-comensal-token": r.token as string } };
  };
  return { mesa, taco, nachos, a: await unir("Ana"), b: await unir("Beto") };
}

test("al unirse se entrega un token de 256 bits una sola vez; en la base solo queda su hash", async () => {
  const c = montar();
  const { mesa, a, b } = await mesaConDos(c);
  assert.match(a.token, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(a.token, b.token);
  const fila = c.db.prepare("SELECT token_hash AS h FROM comensales WHERE id = ?").get(a.id) as { h: string };
  assert.equal(fila.h, createHash("sha256").update(a.token).digest("hex"));
  assert.ok(!JSON.stringify(c.db.prepare("SELECT * FROM comensales").all()).includes(a.token));
  const vista = (await c.j("GET", `/api/mesas/${mesa}`)).body;
  assert.ok(!vista.includes(a.token) && !vista.includes("token_hash") && !vista.includes("tokenHash"), "la vista pública no trae tokens");
});

test("el comensal A no puede leer ni actuar por B (403); sin token tampoco; B sí puede con el suyo", async () => {
  const c = montar();
  const { mesa, taco, a, b } = await mesaConDos(c);
  const base = `/api/mesas/${mesa}/comensales/${b.id}`;
  const intentos: [string, string, object?][] = [
    ["GET", base], ["GET", `${base}/recibo`], ["PUT", `${base}/reclamos/${taco}`], ["DELETE", `${base}/reclamos/${taco}`],
    ["PUT", `${base}/propina`, { propinaBps: 0 }], ["POST", `${base}/listo`, {}], ["POST", `${base}/reenviar`, {}], ["POST", `${base}/desbloquear`, {}],
    ["PUT", `/api/mesas/${mesa}/articulos/${taco}/para-toda-la-mesa`, { comensalId: b.id, valor: true }],
    ["POST", `/api/mesas/${mesa}/cobros/cualquiera/cubrir`, { comensalId: b.id }],
  ];
  for (const [metodo, url, cuerpo] of intentos) {
    const conA = await c.j(metodo, url, a.h, cuerpo);
    assert.equal(conA.status, 403, `${metodo} ${url} con el token de A`);
    assert.equal(conA.json.codigo, "token_comensal_invalido");
    assert.equal((await c.j(metodo, url, {}, cuerpo)).status, 403, `${metodo} ${url} sin token`);
    assert.equal((await c.j(metodo, url, { "x-comensal-token": "x".repeat(43) }, cuerpo)).status, 403, `${metodo} ${url} con un token inventado`);
  }
  // Nada cambió por los intentos de A.
  const vb = await c.j("GET", base, b.h);
  assert.equal(vb.status, 200);
  assert.equal(vb.json.comensal.id, b.id);
  assert.equal((await c.j("PUT", `${base}/reclamos/${taco}`, b.h)).status, 200);
  assert.equal((await c.j("PUT", `${base}/propina`, b.h, { propinaBps: 500 })).status, 200);
  // El mismo token sigue valiendo en cada petición (recargar la página no cambia la identidad).
  assert.equal((await c.j("GET", base, b.h)).status, 200);
});

test("la vista pública de la mesa sigue abierta pero sin enlaces de pago ni datos de otros", async () => {
  const c = montar();
  const { mesa, taco, a } = await mesaConDos(c);
  await c.j("PUT", `/api/mesas/${mesa}/comensales/${a.id}/reclamos/${taco}`, a.h);
  const listo = await c.j("POST", `/api/mesas/${mesa}/comensales/${a.id}/listo`, a.h, {});
  assert.equal(listo.status, 201);
  const publica = (await c.j("GET", `/api/mesas/${mesa}`)).json;
  assert.equal(publica.comensales.length, 2);
  for (const cobro of publica.cobros) for (const k of ["enlace", "qr", "celularFinal", "peyId"]) assert.ok(!(k in cobro), k);
});

test("el panel (PANEL_TOKEN) y el mesero de su turno ven todo; un mesero fuera de turno o de otra mesa, no", async () => {
  const c = montar();
  const { mesa, a } = await mesaConDos(c);
  const url = `/api/mesas/${mesa}/comensales/${a.id}`;
  assert.equal((await c.j("GET", url, { "x-panel-token": PT })).status, 200);
  assert.equal((await c.j("GET", `${url}/recibo`, { "x-panel-token": PT })).status, 409, "el recibo existe solo con la parte pagada; lo que importa es que no es 403");
  assert.equal((await c.j("GET", url, { "x-panel-token": "mal-mal-mal-mal-mal-mal" })).status, 401);

  const rest = { "x-restaurante-token": RT };
  const mesero = (await c.j("POST", "/api/restaurante/meseros", rest, { nombre: "Luz", mesas: ["Mesa 1"] })).json;
  const h = { "x-panel-token": mesero.token as string };
  assert.equal((await c.j("GET", url, h)).status, 403, "sin turno activo");
  await c.j("POST", `/api/restaurante/meseros/${mesero.mesero.id}/turno`, rest, { minutos: 60 });
  assert.equal((await c.j("GET", url, h)).status, 200, "con turno y mesa suya");
  const otra = (await c.j("POST", "/api/mesas", { "x-panel-token": PT }, { nombre: "Mesa 9", articulos: [{ nombre: "Taco", montoCentavos: 100 }] })).json.mesa.id;
  const ajeno = (await c.j("POST", `/api/mesas/${otra}/comensales`, {}, { nombre: "Zoe" })).json.comensal.id;
  assert.equal((await c.j("GET", `/api/mesas/${otra}/comensales/${ajeno}`, h)).status, 403, "mesa que no es de su turno");
});

test("un token de otra mesa no sirve aunque sea válido: va ligado a su comensal", async () => {
  const c = montar();
  const uno = await mesaConDos(c);
  const dos = await mesaConDos(c, "Mesa 2");
  assert.equal((await c.j("GET", `/api/mesas/${uno.mesa}/comensales/${uno.a.id}`, dos.a.h)).status, 403);
  assert.equal((await c.j("GET", `/api/mesas/${dos.mesa}/comensales/${uno.a.id}`, uno.a.h)).status, 403);
});

test("transición: un comensal anterior a la v12 (sin token) no entra con ningún token, el panel sí, y puede volver a unirse", async () => {
  const c = montar();
  const { mesa, a } = await mesaConDos(c);
  c.db.prepare("UPDATE comensales SET token_hash = NULL WHERE id = ?").run(a.id); // así quedan los comensales creados antes de la migración
  const url = `/api/mesas/${mesa}/comensales/${a.id}`;
  const r = await c.j("GET", url, a.h);
  assert.equal(r.status, 403);
  assert.equal(r.json.codigo, "comensal_sin_token");
  assert.equal((await c.j("GET", url, {})).json.codigo, "comensal_sin_token");
  assert.equal((await c.j("GET", url, { "x-panel-token": PT })).status, 200);
  const nuevo = (await c.j("POST", `/api/mesas/${mesa}/comensales`, {}, { nombre: "Ana" })).json;
  assert.equal((await c.j("GET", `/api/mesas/${mesa}/comensales/${nuevo.comensal.id}`, { "x-comensal-token": nuevo.token })).status, 200);
});

test("migración v11 → v12 sobre una copia con datos: agrega token_hash, conserva todo y deja a los comensales viejos sin token", () => {
  const dir = mkdtempSync(join(tmpdir(), "mesa-v12-"));
  try {
    const ruta = join(dir, "v11.db");
    const nueva = abrirDb(ruta);
    nueva.exec("INSERT INTO mesas (id, nombre, estado, creada_en) VALUES ('m1', 'Mesa 1', 'abierta', '2026-12-15T00:00:00Z')");
    nueva.exec("INSERT INTO comensales (id, mesa_id, nombre, orden, creado_en, token_hash) VALUES ('c1', 'm1', 'Ana', 1, '2026-12-15T00:00:00Z', 'abc'), ('c2', 'm1', 'Beto', 2, '2026-12-15T00:00:00Z', NULL)");
    nueva.exec("ALTER TABLE comensales DROP COLUMN token_hash; PRAGMA user_version = 11;"); // así era la base antes de v12
    nueva.close();
    const v11 = new DatabaseSync(ruta);
    assert.equal((v11.prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 11);
    assert.ok(!(v11.prepare("PRAGMA table_info(comensales)").all() as { name: string }[]).some((x) => x.name === "token_hash"));
    v11.close();
    const db = abrirDb(ruta);
    assert.equal((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 12);
    assert.deepEqual(db.prepare("SELECT id, nombre, token_hash FROM comensales ORDER BY orden").all().map((f) => ({ ...f })), [{ id: "c1", nombre: "Ana", token_hash: null }, { id: "c2", nombre: "Beto", token_hash: null }]);
    db.close();
    assert.equal((abrirDb(ruta).prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 12, "reabrir no migra otra vez");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("la app del comensal guarda el token por mesa y lo manda en X-Comensal-Token (nunca en la URL)", async () => {
  const { readFileSync } = await import("node:fs");
  const js = readFileSync(new URL("../../app/comensal/comensal.js", import.meta.url), "utf8");
  assert.match(js, /x-comensal-token/);
  assert.match(js, /mesa:comensal-secreto:\$\{mesaId\}/);
  assert.match(js, /comensal_sin_token/);
  assert.doesNotMatch(js, /\?(token|secreto)=|#t=/);
});
