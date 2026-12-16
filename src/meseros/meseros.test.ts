// Meseros, acceso por clave propia y turnos (#52). Marca y nombres ficticios: Mesa, Ana y Luis.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { abrirDb } from "../db.ts";
import { crearApp } from "../pruebas-comensal.ts";
import type { PuertoCobros } from "../api/puertos.ts";

const PANEL = "panel-general-de-prueba";
const REST = "restaurante-de-prueba";
const t0 = Date.parse("2026-12-12T18:00:00.000Z");
const MIN = 60_000;

function montar() {
  const reloj = { t: t0 };
  const puerto: PuertoCobros = {
    async crearCobro(p) { return { peyId: `pey-${p.cobroId}`, enlace: `https://pago.test/${p.cobroId}`, qr: null }; },
    async cancelarCobro() {},
  };
  const db = abrirDb(":memory:");
  const app = crearApp(db, { puerto, panelToken: PANEL, restaurante: { token: REST }, reloj: () => new Date(reloj.t), seguridad: { maxFallosAuth: 1000 } });
  const llamar = async (metodo: string, url: string, cuerpo?: unknown, cabeceras: Record<string, string> = {}) => {
    const r = await app.inject({ method: metodo as "GET", url, payload: cuerpo as object | undefined, headers: cabeceras });
    return { status: r.statusCode, json: r.body && r.headers["content-type"]?.toString().includes("json") ? r.json() : null, res: r };
  };
  const rest = (m: string, u: string, c?: unknown) => llamar(m, `/api/restaurante${u}`, c, { "x-restaurante-token": REST });
  const como = (clave: string) => (m: string, u: string, c?: unknown) => llamar(m, `/api${u}`, c, { "x-panel-token": clave });
  return { app, db, reloj, llamar, rest, como };
}
type Ctx = ReturnType<typeof montar>;

async function altaAna(c: Ctx, mesas = ["1", "2", "Terraza 3"]) {
  const r = await c.rest("POST", "/meseros", { nombre: "Ana", mesas });
  assert.equal(r.status, 201);
  return { id: r.json.mesero.id as string, clave: r.json.token as string };
}

test("alta, edición y baja de meseros con validación", async () => {
  const c = montar();
  assert.equal((await c.rest("POST", "/meseros", { nombre: "", mesas: ["1"] })).status, 400);
  assert.equal((await c.rest("POST", "/meseros", { nombre: "A".repeat(41), mesas: ["1"] })).status, 400);
  assert.equal((await c.rest("POST", "/meseros", { nombre: "<b>Ana</b>", mesas: ["1"] })).status, 400);
  assert.equal((await c.rest("POST", "/meseros", { nombre: "Ana", mesas: [] })).status, 400);
  assert.equal((await c.rest("POST", "/meseros", { nombre: "Ana", mesas: ["<x>"] })).status, 400);
  assert.equal((await c.rest("POST", "/meseros", { nombre: "Ana", mesas: "1,2" })).status, 400);
  const { id } = await altaAna(c, ["1", "Mesa 1", "mesa  2", "Terraza 3"]);
  let l = (await c.rest("GET", "/meseros")).json;
  assert.deepEqual(l.meseros[0].mesas, ["1", "mesa 2", "Terraza 3"]); // "Mesa 1" repite a "1"
  assert.equal(l.meseros[0].tieneAcceso, true);
  assert.equal(JSON.stringify(l).includes("token_hash"), false);
  assert.equal((await c.rest("PATCH", `/meseros/${id}`, { nombre: "Ana M", mesas: ["5"] })).status, 200);
  assert.equal((await c.rest("PATCH", `/meseros/${id}`, {})).status, 400);
  assert.equal((await c.rest("PATCH", "/meseros/no-existe", { nombre: "X" })).status, 404);
  l = (await c.rest("GET", "/meseros")).json;
  assert.deepEqual([l.meseros[0].nombre, l.meseros[0].mesas], ["Ana M", ["5"]]);
  assert.equal((await c.rest("DELETE", `/meseros/${id}`)).status, 200);
  assert.deepEqual((await c.rest("GET", "/meseros")).json.meseros, []);
  assert.equal((await c.llamar("GET", "/api/restaurante/meseros")).status, 401); // sin token del restaurante
});

test("la clave se guarda solo como hash, se regenera, se revoca y no abre /api/restaurante", async () => {
  const c = montar();
  const { id, clave } = await altaAna(c);
  assert.match(clave, /^[A-Za-z0-9_-]{43}$/); // 32 bytes en base64url
  const fila = c.db.prepare("SELECT token_hash FROM meseros WHERE id = ?").get(id) as { token_hash: string };
  assert.equal(fila.token_hash, createHash("sha256").update(clave).digest("hex"));
  const volcado = JSON.stringify(c.db.prepare("SELECT * FROM meseros").all());
  assert.equal(volcado.includes(clave), false);

  const ana = c.como(clave);
  assert.equal((await ana("GET", "/panel/sesion")).json.rol, "mesero");
  assert.equal((await ana("GET", "/panel/sesion")).json.mesero.nombre, "Ana");
  // El acceso del mesero nunca llega al panel del restaurante.
  for (const ruta of ["/restaurante/sesion", "/restaurante/meseros", "/restaurante/resumen", "/restaurante/menu"]) {
    const r = await c.llamar("GET", `/api${ruta}`, undefined, { "x-panel-token": clave });
    assert.equal(r.status, 401, ruta);
    const r2 = await c.llamar("GET", `/api${ruta}`, undefined, { "x-restaurante-token": clave });
    assert.equal(r2.status, 401, ruta);
  }
  assert.equal((await c.llamar("POST", "/api/restaurante/meseros", { nombre: "X", mesas: ["1"] }, { "x-panel-token": clave })).status, 401);
  assert.equal((await ana("GET", "/menu")).status, 200); // el menú activo sí lo lee

  const nueva = (await c.rest("POST", `/meseros/${id}/token`)).json.token as string;
  assert.notEqual(nueva, clave);
  assert.equal((await ana("GET", "/panel/sesion")).status, 401); // la anterior quedó revocada
  assert.equal((await c.como(nueva)("GET", "/panel/sesion")).status, 200);
  assert.equal((await c.rest("DELETE", `/meseros/${id}/token`)).status, 200);
  assert.equal((await c.como(nueva)("GET", "/panel/sesion")).status, 401);
  assert.equal((await c.rest("GET", "/meseros")).json.meseros[0].tieneAcceso, false);
  // PANEL_TOKEN sigue siendo el acceso general, sin turno.
  assert.deepEqual((await c.como(PANEL)("GET", "/panel/sesion")).json, { ok: true });
  assert.equal((await c.como(PANEL)("POST", "/mesas", { nombre: "Mesa 99" })).status, 201);
  assert.equal((await c.como("clave-que-no-existe-ni-de-lejos")("GET", "/panel/sesion")).status, 401);
});

test("selector del turno: de 0:30 a 16:00, de 30 en 30, y 8:00 por omisión", async () => {
  const c = montar();
  const { id } = await altaAna(c);
  const info = (await c.rest("GET", "/meseros")).json.turno;
  assert.deepEqual(info, { pasoMinutos: 30, minimoMinutos: 30, maximoMinutos: 960, porOmisionMinutos: 480 });
  for (const malo of [0, 15, 29, 31, 45, 990, 1000, -30, 480.5, "480", null]) {
    assert.equal((await c.rest("POST", `/meseros/${id}/turno`, { minutos: malo })).status, 400, String(malo));
  }
  const omision = await c.rest("POST", `/meseros/${id}/turno`, {});
  assert.equal(omision.status, 201);
  assert.equal(Date.parse(omision.json.turno.fin) - t0, 480 * MIN);
  assert.equal(omision.json.turno.restanteSeg, 480 * 60);
  assert.equal((await c.rest("POST", `/meseros/${id}/turno`, { minutos: 30 })).status, 409); // ya hay uno
  assert.equal((await c.rest("DELETE", `/meseros/${id}/turno`)).json.turno.activo, false);
  for (const ok of [30, 60, 480, 960]) {
    assert.equal((await c.rest("POST", `/meseros/${id}/turno`, { minutos: ok })).status, 201, String(ok));
    await c.rest("DELETE", `/meseros/${id}/turno`);
  }
  assert.equal((await c.rest("POST", `/meseros/${id}/turno`, { minutos: 30, mesas: [] })).status, 400);
  // Extender suma 30 y no pasa de 16 h en total.
  await c.rest("POST", `/meseros/${id}/turno`, { minutos: 960 });
  assert.equal((await c.rest("POST", `/meseros/${id}/turno/extender`, { minutos: 30 })).status, 400);
  await c.rest("DELETE", `/meseros/${id}/turno`);
  await c.rest("POST", `/meseros/${id}/turno`, { minutos: 60 });
  const ext = await c.rest("POST", `/meseros/${id}/turno/extender`, { minutos: 30 });
  assert.equal(Date.parse(ext.json.turno.fin) - t0, 90 * MIN);
  assert.equal((await c.rest("POST", `/meseros/${id}/turno/extender`, { minutos: 20 })).status, 400);
});

test("sin turno, vencido o con una mesa ajena: 403 turno_inactivo; con turno y mesa suya, cobra normal", async () => {
  const c = montar();
  const { id, clave } = await altaAna(c);
  const ana = c.como(clave);
  // Sin turno.
  let r = await ana("POST", "/mesas", { nombre: "Mesa 1" });
  assert.deepEqual([r.status, r.json.codigo], [403, "turno_inactivo"]);
  assert.deepEqual((await ana("GET", "/mesas")).json.mesas, []);
  assert.equal((await ana("GET", "/panel/sesion")).json.turno.activo, false);

  // Turno de 30 min solo en las mesas 1 y Terraza 3.
  await c.rest("POST", `/meseros/${id}/turno`, { minutos: 30, mesas: ["1", "Terraza 3"] });
  const ses = (await ana("GET", "/panel/sesion")).json;
  assert.equal(ses.turno.activo, true);
  assert.equal(ses.turno.servidorMs, t0);
  assert.equal(ses.turno.restanteSeg, 1800);
  r = await ana("POST", "/mesas", { nombre: "Mesa 2" }); // la atiende, pero no la cubre en este turno
  assert.deepEqual([r.status, r.json.codigo], [403, "turno_inactivo"]);
  r = await ana("POST", "/mesas", { nombre: "Mesa 1" }); // "Mesa 1" = "1"
  assert.equal(r.status, 201);
  const mesa = r.json.mesa.id as string;
  assert.equal((c.db.prepare("SELECT mesero_id FROM mesas WHERE id = ?").get(mesa) as { mesero_id: string }).mesero_id, id);
  assert.equal((await ana("POST", `/mesas/${mesa}/articulos`, { nombre: "Tacos", montoCentavos: 12000 })).status, 201);
  assert.deepEqual((await ana("GET", "/mesas")).json.mesas.map((m: { id: string }) => m.id), [mesa]);

  // Una mesa de otro lugar abierta con el acceso general: el mesero no la opera.
  const otra = (await c.como(PANEL)("POST", "/mesas", { nombre: "Mesa 7" })).json.mesa.id as string;
  for (const [m, u, b] of [["POST", `/mesas/${otra}/articulos`, { nombre: "X", montoCentavos: 100 }], ["DELETE", `/mesas/${otra}`, undefined], ["POST", `/mesas/${otra}/pagada-tradicional`, { metodo: "efectivo" }], ["POST", `/mesas/${otra}/cerrar`, undefined]] as const) {
    const x = await ana(m, u, b);
    assert.deepEqual([x.status, x.json.codigo], [403, "turno_inactivo"], u);
  }
  assert.equal((await c.como(PANEL)("POST", `/mesas/${otra}/articulos`, { nombre: "X", montoCentavos: 100 })).status, 201);

  // El turno vence con el reloj del servidor: ni siquiera sobre su propia mesa.
  c.reloj.t = t0 + 31 * MIN;
  for (const [m, u, b] of [["POST", "/mesas", { nombre: "Mesa 1" }], ["POST", `/mesas/${mesa}/articulos`, { nombre: "Y", montoCentavos: 100 }], ["POST", `/mesas/${mesa}/pagada-tradicional`, { metodo: "tarjeta" }], ["DELETE", `/mesas/${mesa}`, undefined]] as const) {
    const x = await ana(m, u, b);
    assert.deepEqual([x.status, x.json.codigo], [403, "turno_inactivo"], u);
  }
  assert.equal((await ana("GET", "/panel/sesion")).json.turno.activo, false);
  assert.equal((await c.como(PANEL)("DELETE", `/mesas/${otra}`)).status, 200); // el acceso general no tiene turno

  // "Terminar turno ahora" corta de inmediato.
  c.reloj.t = t0 + 40 * MIN;
  await c.rest("POST", `/meseros/${id}/turno`, { minutos: 60, mesas: ["1"] });
  assert.equal((await ana("POST", `/mesas/${mesa}/articulos`, { nombre: "Z", montoCentavos: 100 })).status, 201);
  await c.rest("DELETE", `/meseros/${id}/turno`);
  assert.equal((await ana("POST", `/mesas/${mesa}/articulos`, { nombre: "W", montoCentavos: 100 })).status, 403);
  // Una baja corta el acceso.
  await c.rest("DELETE", `/meseros/${id}`);
  assert.equal((await ana("GET", "/panel/sesion")).status, 401);
});

test("un cobro creado dentro del turno sigue su curso cuando el turno termina", async () => {
  const c = montar();
  const { id, clave } = await altaAna(c);
  const ana = c.como(clave);
  await c.rest("POST", `/meseros/${id}/turno`, { minutos: 30, mesas: ["1"] });
  const mesa = (await ana("POST", "/mesas", { nombre: "1" })).json.mesa.id as string;
  const art = (await ana("POST", `/mesas/${mesa}/articulos`, { nombre: "Tacos", montoCentavos: 10000 })).json.articulo.id as string;
  const comensal = (await c.llamar("POST", `/api/mesas/${mesa}/comensales`, { nombre: "Luis" })).json.comensal.id as string;
  await c.llamar("PUT", `/api/mesas/${mesa}/comensales/${comensal}/reclamos/${art}`);
  c.reloj.t = t0 + 25 * MIN;
  const listo = await c.llamar("POST", `/api/mesas/${mesa}/comensales/${comensal}/listo`);
  assert.equal(listo.status, 201);
  const cobro = c.db.prepare("SELECT id, mesero_id, estado FROM cobros WHERE mesa_id = ?").get(mesa) as { id: string; mesero_id: string; estado: string };
  assert.deepEqual([cobro.mesero_id, cobro.estado], [id, "pendiente"]); // queda registrado qué mesero lo originó

  c.reloj.t = t0 + 31 * MIN; // el turno ya terminó; el cobro vence a los 35 min
  assert.equal((await ana("POST", `/mesas/${mesa}/articulos`, { nombre: "Otro", montoCentavos: 100 })).status, 403);
  assert.deepEqual(c.app.servicio.registrarPago(cobro.id, "evt-1"), { resultado: "aplicado", mesaCerrada: true });
  assert.equal((c.db.prepare("SELECT estado FROM cobros WHERE id = ?").get(cobro.id) as { estado: string }).estado, "pagado");
});

test("migración v10 → v11 sobre una copia con datos: conserva todo y agrega meseros, turnos y mesero_id", () => {
  const dir = mkdtempSync(join(tmpdir(), "mesa-mig11-"));
  try {
    const origen = join(dir, "v10.db");
    const v10 = new DatabaseSync(origen);
    v10.exec(readFileSync(new URL("./esquema-v10.sql", import.meta.url), "utf8")); // esquema real de la v10
    v10.exec("INSERT INTO mesas (id, nombre, estado, creada_en) VALUES ('m1','Mesa 1','pagando','2026-12-14T00:00:00Z')");
    v10.exec("INSERT INTO comensales (id, mesa_id, nombre, orden, creado_en) VALUES ('c1','m1','Ana',1,'2026-12-14T00:00:00Z')");
    v10.exec("INSERT INTO cobros (id, mesa_id, comensal_id, monto_centavos, consumo_centavos, propina_centavos, partes_json, estado, creado_en) VALUES ('k1','m1','c1',5500,5000,500,'[]','pagado','2026-12-14T00:00:00Z')");
    v10.exec("PRAGMA user_version = 10");
    v10.close();
    const copia = join(dir, "copia.db");
    const o = new DatabaseSync(origen);
    o.exec(`VACUUM INTO '${copia}'`);
    o.close();
    const db = abrirDb(copia);
    assert.equal((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 13);
    assert.deepEqual({ ...(db.prepare("SELECT nombre, mesero_id FROM mesas").get() as object) }, { nombre: "Mesa 1", mesero_id: null });
    assert.deepEqual({ ...(db.prepare("SELECT monto_centavos AS m, estado, mesero_id FROM cobros").get() as object) }, { m: 5500, estado: "pagado", mesero_id: null });
    assert.equal((db.prepare("SELECT COUNT(*) AS n FROM meseros").get() as { n: number }).n, 0);
    assert.equal((db.prepare("SELECT COUNT(*) AS n FROM turnos").get() as { n: number }).n, 0);
    db.close();
    assert.equal((abrirDb(copia).prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 13); // reabrir no migra otra vez
    assert.equal((new DatabaseSync(origen).prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 10); // el original quedó igual
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("el manifest y el service worker se sirven con su tipo; el SW no toca /api ni los eventos en vivo", async () => {
  const c = montar();
  const m = await c.llamar("GET", "/panel.webmanifest");
  assert.equal(m.status, 200);
  assert.match(String(m.res.headers["content-type"]), /^application\/manifest\+json/);
  const man = JSON.parse(m.res.body);
  assert.deepEqual([man.name, man.short_name, man.start_url, man.display], ["Mesa · Mesero", "Mesa", "/panel", "standalone"]);
  assert.deepEqual(man.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes}/${i.purpose}`), ["192x192/any", "512x512/any", "512x512/maskable"]);
  for (const i of man.icons) assert.equal((await c.llamar("GET", i.src)).res.headers["content-type"], "image/png");
  assert.equal((await c.llamar("GET", "/app/panel/iconos/apple-touch-icon.png")).status, 200);

  const sw = await c.llamar("GET", "/panel-sw.js");
  assert.equal(sw.status, 200);
  assert.match(String(sw.res.headers["content-type"]), /^text\/javascript/);
  assert.equal(sw.res.headers["service-worker-allowed"], "/panel");
  const js = sw.res.body;
  assert.match(js, /startsWith\("\/api\/"\)/); // /api/* (y por tanto SSE) va directo a la red
  const cascaron = /const CASCARON = (\[[^\]]*\])/.exec(js)![1]!;
  assert.equal(cascaron.includes("/api"), false);
  assert.equal(/respondWith/.test(js.split("startsWith(\"/api/\")")[0]!), false); // nada se responde desde caché antes de descartar /api

  const html = (await c.llamar("GET", "/panel")).res.body;
  for (const trozo of ['rel="manifest" href="/panel.webmanifest"', 'name="theme-color"', 'rel="apple-touch-icon"']) assert.ok(html.includes(trozo), trozo);
  // El SW se registra solo desde el panel del mesero.
  assert.equal((await c.llamar("GET", "/restaurante")).res.body.includes("panel-sw.js"), false);
  assert.equal(readFileSync(new URL("../../app/restaurante/restaurante.js", import.meta.url), "utf8").includes("serviceWorker"), false);
});
