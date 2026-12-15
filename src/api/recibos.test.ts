// Recibos simbólicos (v1.9): por comensal (sin token) y por mesa (con token). Webhook firmado con valores falsos y sin red.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { abrirDb } from "../db.ts";
import { crearApp } from "../pruebas-comensal.ts";
import { firmarWebhook, rutaWebhookPey } from "../pey/webhook.ts";
import { crearConciliador } from "../pey/conciliacion.ts";

const SECRETO = "whsec_" + Buffer.from("secreto-falso-solo-para-pruebas").toString("base64");
const TOKEN = "token-de-prueba";
const mesero = { "x-panel-token": TOKEN };
const T0 = Date.parse("2026-12-15T18:00:00.000Z");

function montar() {
  const reloj = { t: T0 };
  const db = abrirDb(":memory:");
  const puerto = {
    async crearCobro(p: { cobroId: string }) { return { peyId: `pey-${p.cobroId}`, enlace: null, qr: null, medio: "push_notification" as const }; },
    async cancelarCobro() {},
  };
  const webhook = rutaWebhookPey({ secreto: SECRETO, reloj: () => new Date(reloj.t), log: () => {} });
  const app = crearApp(db, { puerto, panelToken: TOKEN, reloj: () => new Date(reloj.t), extensiones: [webhook] });
  const api = async (metodo: string, url: string, cuerpo?: unknown, cab: Record<string, string> = {}) => {
    const r = await app.inject({ method: metodo as "GET", url, payload: cuerpo as object | undefined, headers: cab });
    return { status: r.statusCode, json: r.body ? r.json() : null };
  };
  const pagarWebhook = (id: string, cuerpo: object) => {
    const texto = JSON.stringify({ type: "codi.pn.payment_received", ...cuerpo });
    const ts = Math.floor(reloj.t / 1000);
    return app.inject({ method: "POST", url: "/webhooks/pey", payload: texto, headers: { "content-type": "application/json", "webhook-id": id, "webhook-timestamp": String(ts), "webhook-signature": firmarWebhook(SECRETO, id, ts, texto) } });
  };
  return { app, db, reloj, api, pagarWebhook };
}

/** Mesa §3.4 con los tres "Listo". */
async function trio(c: ReturnType<typeof montar>) {
  const lista: [string, number][] = [["tacos", 12000], ["hamburguesa", 15000], ["ensalada", 11000], ["nachos", 9000], ["postre", 6000]];
  const r = await c.api("POST", "/api/mesas", { nombre: "Mesa 4", articulos: lista.map(([nombre, montoCentavos]) => ({ nombre, montoCentavos })) }, mesero);
  const mesa: string = r.json.mesa.id;
  const art: Record<string, string> = Object.fromEntries(r.json.articulos.map((a: { id: string; nombre: string }) => [a.nombre, a.id]));
  const com: Record<string, string> = {};
  for (const n of ["Ana", "Beto", "Carla"]) com[n] = (await c.api("POST", `/api/mesas/${mesa}/comensales`, { nombre: n })).json.comensal.id;
  for (const [q, p] of [["Ana", "tacos"], ["Beto", "hamburguesa"], ["Carla", "ensalada"], ["Ana", "nachos"], ["Beto", "nachos"]] as const) {
    await c.api("PUT", `/api/mesas/${mesa}/comensales/${com[q]}/reclamos/${art[p]}`);
  }
  const cobro: Record<string, string> = {};
  for (const n of ["Ana", "Beto", "Carla"]) cobro[n] = (await c.api("POST", `/api/mesas/${mesa}/comensales/${com[n]}/listo`, { celular: "5500000000" })).json.cobro.id;
  const recibo = (n: string) => c.api("GET", `/api/mesas/${mesa}/comensales/${com[n]}/recibo`);
  return { mesa, com, cobro, recibo };
}

const pagoAna = (cobroId: string) => ({
  amount: 203.5, transactionId: "TXANA", datePaid: Math.floor((T0 + 60_000) / 1000),
  metadata: { clabe: "000000000000000000", bankCode: 40012, accountType: 40, trackingKey: "RASTREOFALSO1", externalMetadata: { cobroId } },
});

test("recibo del comensal: 409 si no ha pagado; pagado por push guarda y muestra clave de rastreo, banco, transacción y fecha de Pey", async () => {
  const c = montar();
  const m = await trio(c);
  const antes = await m.recibo("Ana");
  assert.equal(antes.status, 409);
  assert.equal(antes.json.codigo, "recibo_no_disponible");
  assert.match(antes.json.error, /pagada o cubierta/);

  c.reloj.t += 60_000;
  assert.equal((await c.pagarWebhook("w1", pagoAna(m.cobro.Ana!))).statusCode, 200);
  const r = await m.recibo("Ana");
  assert.equal(r.status, 200);
  assert.equal(r.json.folio, m.cobro.Ana);
  assert.equal(r.json.mesa.nombre, "Mesa 4");
  assert.deepEqual([r.json.consumoCentavos, r.json.propinaCentavos, r.json.totalCentavos], [18500, 1850, 20350]);
  assert.deepEqual(r.json.partes.map((p: { nombre: string; montoCentavos: number; compartido: boolean }) => [p.nombre, p.montoCentavos, p.compartido]), [["tacos", 12000, false], ["nachos", 4500, true], ["postre", 2000, true]]);
  assert.equal(r.json.partes[2].origen, "sin_reclamar");
  assert.deepEqual(r.json.pago, {
    tipo: "pey", medio: "codi_push", metodoPago: "CODI", pagadoEn: new Date(T0 + 60_000).toISOString(),
    claveRastreo: "RASTREOFALSO1", bancoPagador: "40012", transaccionPey: "TXANA", montoCentavos: 20350,
  });
  assert.doesNotMatch(JSON.stringify(r.json), /000000000000000000|5500000000/);
  // La vista pública de la mesa no expone la clave de rastreo.
  const pub = JSON.stringify((await c.api("GET", `/api/mesas/${m.mesa}`)).json) + JSON.stringify((await c.api("GET", `/api/mesas/${m.mesa}/comensales/${m.com.Ana}`)).json);
  assert.doesNotMatch(pub, /RASTREOFALSO1|TXANA/);
  // Otro comensal que no pagó sigue sin recibo.
  assert.equal((await m.recibo("Beto")).status, 409);
  assert.equal((await c.api("GET", `/api/mesas/${m.mesa}/comensales/noexiste/recibo`)).status, 403);
});

test("recibo por cobertura de otro comensal y recibo de la mesa con CoDi, cobertura y tradicional mezclados", async () => {
  const c = montar();
  const m = await trio(c);
  await c.pagarWebhook("w1", pagoAna(m.cobro.Ana!));
  // Beto y Carla no pagan: vencen a los 10 min.
  c.reloj.t += 11 * 60_000;
  const cu = await c.api("POST", `/api/mesas/${m.mesa}/cobros/${m.cobro.Beto}/cubrir`, { comensalId: m.com.Ana, celular: "5500000000" });
  assert.equal(cu.status, 201);
  // El mesero aún no puede pedir el recibo de la mesa (abierta).
  assert.equal((await c.api("GET", `/api/mesas/${m.mesa}/recibo`, undefined, mesero)).status, 409);
  // Ana paga la parte de Beto por webhook (cobro de cobertura).
  await c.pagarWebhook("w2", { amount: 236.5, transactionId: "TXBETO", datePaid: Math.floor(c.reloj.t / 1000), metadata: { trackingKey: "RASTREOFALSO2", bankCode: 40012, externalMetadata: { cobroId: cu.json.cobro.id } } });
  const rb = await m.recibo("Beto");
  assert.equal(rb.status, 200);
  assert.equal(rb.json.pago.tipo, "cubierto_por_comensal");
  assert.equal(rb.json.pago.cubiertoPor.nombre, "Ana");
  assert.equal(rb.json.pago.pago.claveRastreo, null); // la clave de rastreo de quien cubrió no se expone sin token
  assert.equal(rb.json.pago.pago.medio, "codi_push");
  assert.equal(rb.json.folio, m.cobro.Beto);
  const ra = await m.recibo("Ana");
  assert.deepEqual(ra.json.cubrio.map((x: { nombre: string; montoCentavos: number }) => [x.nombre, x.montoCentavos]), [["Beto", 23650]]);
  // Carla: el mesero cobra su faltante en efectivo y la mesa cierra.
  const t = await c.api("POST", `/api/mesas/${m.mesa}/cobros/${m.cobro.Carla}/tradicional`, { metodo: "efectivo" }, mesero);
  assert.equal(t.json.mesaCerrada, true);
  const rc = await m.recibo("Carla");
  assert.deepEqual(rc.json.pago, { tipo: "tradicional", metodo: "efectivo" });

  assert.equal((await c.api("GET", `/api/mesas/${m.mesa}/recibo`)).json.codigo, "token_invalido");
  assert.equal((await c.api("GET", `/api/mesas/${m.mesa}/recibo`, undefined, { "x-panel-token": "malo" })).status, 401);
  const rm = await c.api("GET", `/api/mesas/${m.mesa}/recibo`, undefined, mesero);
  assert.equal(rm.status, 200);
  assert.equal(rm.json.totalCentavos, 58300);
  assert.equal(rm.json.cobradoCentavos, 58300);
  assert.equal(rm.json.propinaCentavos, 5300);
  assert.equal(rm.json.comensales.length, 3);
  assert.equal(rm.json.comensales.find((x: { comensal: { nombre: string } }) => x.comensal.nombre === "Beto").pago.pago.claveRastreo, "RASTREOFALSO2");
  assert.deepEqual(rm.json.porMedio.slice().sort((a: { medio: string }, b: { medio: string }) => a.medio.localeCompare(b.medio)), [
    { medio: "codi_push", montoCentavos: 20350 + 23650, comensales: 2 },
    { medio: "efectivo", montoCentavos: 14300, comensales: 1 },
  ]);
  assert.equal(rm.json.porMedio.reduce((a: number, x: { montoCentavos: number }) => a + x.montoCentavos, 0), 58300);
});

test("pago de más: el recibo lista la alerta de reembolso", async () => {
  const c = montar();
  const m = await trio(c);
  await c.pagarWebhook("w1", pagoAna(m.cobro.Ana!));
  await c.pagarWebhook("w2", { ...pagoAna(m.cobro.Ana!), transactionId: "TXOTRO" });
  const r = await m.recibo("Ana");
  assert.deepEqual(r.json.alertas, [{ tipo: "duplicado", montoCentavos: 20350, resuelta: false }]);
});

test("la conciliación por consulta también guarda la clave de rastreo", async () => {
  const c = montar();
  const m = await trio(c);
  const conc = crearConciliador({
    servicio: c.app.servicio,
    cliente: {
      consultarQr: async () => [],
      consultarEnlace: async () => { throw new Error("no"); },
      consultarTransaccion: async () => ({ id: "TXCONSULTA", estado: "PAID" as const, montoCentavos: 20350, pagadoEn: 1_800_000_000, rastreo: "RASTREOCONSULTA", banco: "40012", metodo: "CODI" }),
    },
    cadaMs: 15_000, reloj: () => new Date(c.reloj.t), log: () => {},
  });
  await conc.tick();
  const r = await m.recibo("Ana");
  assert.equal(r.json.pago.claveRastreo, "RASTREOCONSULTA");
  assert.equal(r.json.pago.transaccionPey, "TXCONSULTA");
  assert.equal(r.json.pago.pagadoEn, new Date(1_800_000_000_000).toISOString());
});

test("pago sin datos extra (sin clave de rastreo): los campos quedan null y hay recibo", async () => {
  const c = montar();
  const m = await trio(c);
  await c.pagarWebhook("w1", { amount: 203.5, transactionId: "TXSIN", metadata: { externalMetadata: { cobroId: m.cobro.Ana } } });
  const r = await m.recibo("Ana");
  assert.equal(r.json.pago.claveRastreo, null);
  assert.equal(r.json.pago.bancoPagador, null);
  assert.equal(r.json.pago.transaccionPey, "TXSIN");
});

test("migración v4 → v5 conserva los datos y deja los datos de pago en null", () => {
  const dir = mkdtempSync(join(process.env.KIROCREW_SCRATCH ?? tmpdir(), "mesa-mig-"));
  const nuevo = join(dir, "nuevo.db");
  abrirDb(nuevo).close();
  // Se reconstruye una base v4: sin las 5 columnas nuevas.
  const v4 = join(dir, "v4.db");
  copyFileSync(nuevo, v4);
  const raw = new DatabaseSync(v4);
  raw.exec("PRAGMA journal_mode = DELETE");
  for (const col of ["rastreo", "banco_pagador", "pey_transaccion_id", "metodo_pago", "pagado_pey_en"]) raw.exec(`ALTER TABLE cobros DROP COLUMN ${col}`);
  raw.exec("ALTER TABLE articulos DROP COLUMN menu_id; DROP TABLE menu; DROP TABLE pos_config; DROP TABLE llaves_mesa; DROP TABLE marca_guardada"); // lo agrega la migración 6 (menú del restaurante)
  raw.exec("INSERT INTO mesas (id, nombre, estado, creada_en) VALUES ('m1','Mesa vieja','pagando','2026-12-12T00:00:00Z')");
  raw.exec("INSERT INTO comensales (id, mesa_id, nombre, orden, creado_en) VALUES ('c1','m1','Ana',1,'2026-12-12T00:00:00Z')");
  raw.exec("INSERT INTO cobros (id, mesa_id, comensal_id, monto_centavos, consumo_centavos, propina_centavos, partes_json, estado, creado_en) VALUES ('k1','m1','c1',1100,1000,100,'[]','pagado','2026-12-12T00:00:00Z')");
  raw.exec("PRAGMA user_version = 4");
  raw.close();
  const db = abrirDb(v4);
  assert.equal((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 12);
  const f = db.prepare("SELECT monto_centavos, estado, rastreo, banco_pagador, pey_transaccion_id, metodo_pago, pagado_pey_en FROM cobros WHERE id = 'k1'").get() as Record<string, unknown>;
  assert.deepEqual({ ...f }, { monto_centavos: 1100, estado: "pagado", rastreo: null, banco_pagador: null, pey_transaccion_id: null, metodo_pago: null, pagado_pey_en: null });
  assert.equal((db.prepare("SELECT nombre FROM mesas").get() as { nombre: string }).nombre, "Mesa vieja");
});

test("humo de las vistas del recibo: se sirven, traen los textos obligatorios, sin innerHTML ni CDN, y las dos apps las usan", async () => {
  const c = montar();
  const leer = async (ruta: string) => { const r = await c.app.inject({ method: "GET", url: ruta }); assert.equal(r.statusCode, 200, ruta); return r.body; };
  const recibo = await leer("/app/recibo/recibo.js");
  for (const t of ["Recibo de Mesa. No es un comprobante fiscal.", "El comprobante oficial de tu transferencia es el CEP de Banxico: consúltalo en https://www.banxico.org.mx/cep/ con la clave de rastreo.", "El comprobante de tu transferencia está en la app de tu banco.", "Guardar en PDF", "Guardar o imprimir", "window.print()", "prefers-reduced-motion", "sessionStorage", "Recibo Mesa"]) assert.ok(recibo.includes(t), t);
  const css = await leer("/app/recibo/recibo.css");
  for (const t of ["@media print", "prefers-reduced-motion", "var(--limon)"]) assert.ok(css.includes(t), t);
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|https?:\/\//i, "solo tokens, sin colores literales ni recursos remotos");
  const comensal = await leer("/app/comensal/comensal.js");
  const panel = await leer("/app/panel/panel.js");
  for (const js of [recibo, comensal, panel]) assert.doesNotMatch(js.replace(/^\s*\/\/.*$/gm, ""), /innerHTML|outerHTML|insertAdjacentHTML/);
  assert.ok(comensal.includes("Ver mi recibo") && comensal.includes("reciboAlPagar"));
  assert.ok(panel.includes("Recibo de la mesa") && panel.includes("abrirRecibo"));
  for (const ruta of ["/m/demo", "/panel"]) {
    const html = await leer(ruta);
    assert.ok(html.includes("/app/recibo/recibo.css"), ruta);
    assert.doesNotMatch(html, /src="https?:|href="https?:/);
  }
});
