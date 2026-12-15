// Cobro por push CoDi (PEY_MEDIO=push_notification): servidor HTTP falso local (sin red externa), `app.inject` y valores falsos obvios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readdirSync, readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { abrirDb } from "../db.ts";
import { crearApp } from "../pruebas-comensal.ts";
import { crearPuertoPey } from "./cliente.ts";
import { configurarPey } from "./config.ts";
import { crearConciliador } from "./conciliacion.ts";
import { crearPuertoDoble } from "./doble.ts";
import { firmarWebhook, rutaWebhookPey } from "./webhook.ts";

const SECRETO = "whsec_" + Buffer.from("secreto-falso-solo-para-pruebas").toString("base64");
const T0 = Date.parse("2026-12-15T18:00:00.000Z");
const CEL = "5500000000"; // obviamente falso
const CEL2 = "5511111111";

type Vista = { metodo: string; url: string; cuerpo: string };
type Modo = { crear: "ok" | "500" | "numero_malo" };
async function peyFalso() {
  const vistas: Vista[] = [];
  const modo: Modo = { crear: "ok" };
  const transacciones = new Map<string, unknown>(); // id -> respuesta de GET /transaction/{id}
  const srv = createServer((req, res) => {
    const trozos: Buffer[] = [];
    req.on("data", (d) => trozos.push(d));
    req.on("end", () => {
      const url = req.url ?? "";
      vistas.push({ metodo: req.method ?? "", url, cuerpo: Buffer.concat(trozos).toString("utf8") });
      const json = (c: number, o: unknown) => { res.writeHead(c, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
      if (req.method === "POST" && url === "/codi/pn") {
        if (modo.crear === "500") return json(500, { error: { message: "Error creating CoDi push notification", type: "INTERNAL_SERVER_ERROR", requestId: "r1" } });
        if (modo.crear === "numero_malo") return json(400, { error: { message: `phoneNumber must be a 10-digit string (${CEL})`, type: "INVALID_PARAMETER", requestId: "r2" } });
        const n = vistas.filter((v) => v.url === url).length;
        return json(200, { transactionId: `PN${n}`, codiId: "12345678901234567890" });
      }
      if (req.method === "GET" && url.startsWith("/transaction/")) return json(200, transacciones.get(decodeURIComponent(url.split("/").pop()!)) ?? { id: "x", status: "PENDING", amount: 110 });
      if (req.method === "GET" && url.startsWith("/payment-link/")) return json(200, { id: "L1", status: "PENDING", transactions: [] });
      json(404, {});
    });
  });
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  return { url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}`, vistas, modo, transacciones, cerrar: () => srv.closeAllConnections() ?? srv.close() };
}

async function montar(o: { archivo?: boolean } = {}) {
  const pey = await peyFalso();
  const reloj = { t: T0 };
  const logs: string[] = [];
  const dir = o.archivo ? mkdtempSync(join(process.env.KIROCREW_SCRATCH ?? tmpdir(), "mesa-push_notification-")) : null;
  const db = abrirDb(dir ? join(dir, "mesa.db") : ":memory:");
  const puerto = crearPuertoPey({ apiKey: "KEY-FALSA-NO-ES-REAL", baseUrl: pey.url, medio: "push_notification" });
  const webhook = rutaWebhookPey({
    secreto: SECRETO,
    reloj: () => new Date(reloj.t),
    log: (m) => logs.push(m),
    buscarPorPeyId: (peyId) => (db.prepare("SELECT id FROM cobros WHERE pey_id = ?").get(peyId) as { id: string } | undefined)?.id ?? null,
  });
  const app = crearApp(db, { puerto, panelToken: "t", reloj: () => new Date(reloj.t), extensiones: [webhook] });
  const conc = crearConciliador({ servicio: app.servicio, cliente: puerto.cliente, cadaMs: 15_000, reloj: () => new Date(reloj.t), log: (m) => logs.push(m) });
  const api = async (metodo: string, url: string, cuerpo?: object) => {
    const r = await app.inject({ method: metodo as "GET", url, payload: cuerpo, headers: { "x-panel-token": "t" } });
    return { status: r.statusCode, json: r.body ? r.json() : null };
  };
  const m = (await api("POST", "/api/mesas", { nombre: "Mesa 1", articulos: [{ nombre: "Tacos", montoCentavos: 10000 }] })).json;
  const mesa: string = m.mesa.id;
  const c = (await api("POST", `/api/mesas/${mesa}/comensales`, { nombre: "Ana" })).json.comensal.id;
  await api("PUT", `/api/mesas/${mesa}/comensales/${c}/reclamos/${m.articulos[0].id}`);
  const ruta = (r: string) => `/api/mesas/${mesa}/comensales/${c}/${r}`;
  const listo = (celular: unknown = CEL) => api("POST", ruta("listo"), celular === null ? {} : { celular }); // null = sin celular; // $100 + 10% = $110.00
  const reenviar = (celular: unknown = CEL) => api("POST", ruta("reenviar"), { celular });
  const estado = async () => (await api("GET", `/api/mesas/${mesa}`)).json;
  const webhookPn = (id: string, cuerpo: object) => {
    const texto = JSON.stringify({ apiKeyId: "k", type: "codi.pn.payment_received", ...cuerpo });
    const ts = Math.floor(reloj.t / 1000);
    return app.inject({ method: "POST", url: "/webhooks/pey", payload: texto, headers: { "content-type": "application/json", "webhook-id": id, "webhook-timestamp": String(ts), "webhook-signature": firmarWebhook(SECRETO, id, ts, texto) } });
  };
  return { app, pey, mesa, reloj, listo, reenviar, estado, webhookPn, conc, logs, db, dir, api, cerrar: () => pey.cerrar() };
}

test("push: POST /codi/pn con amount en pesos, phoneNumber, concept, expiration 600 y metadata; guarda transactionId, codiId y solo los últimos 4", async () => {
  const x = await montar();
  try {
    const r = await x.listo();
    assert.equal(r.status, 201);
    const v = x.pey.vistas.find((q) => q.url === "/codi/pn")!;
    assert.equal(v.metodo, "POST");
    const cuerpo = JSON.parse(v.cuerpo);
    assert.deepEqual(cuerpo, {
      amount: 110,
      phoneNumber: CEL,
      concept: "Mesa 1 · Ana",
      expiration: 600,
      metadata: { cobroId: r.json.cobro.id, mesaId: x.mesa, comensalId: cuerpo.metadata.comensalId },
    });
    assert.equal(r.json.cobro.medio, "push_notification");
    assert.equal(r.json.cobro.celularFinal, "0000");
    assert.equal(r.json.cobro.enlace, null);
    assert.equal(r.json.cobro.qr, null);
    const fila = x.db.prepare("SELECT pey_id, codi_id, medio, celular_final FROM cobros").get() as Record<string, string>;
    assert.deepEqual({ ...fila }, { pey_id: "PN1", codi_id: "12345678901234567890", medio: "push_notification", celular_final: "0000" });
    assert.equal(x.pey.vistas.some((q) => q.url === "/codi/qr" || q.url === "/payment-link/create"), false, "un cobro usa un solo medio");
    // la vista pública de la mesa no trae el celular, ni su final, y avisa que la app lo pide
    const pub = await x.estado();
    assert.equal(pub.requiereCelular, true);
    assert.equal("celularFinal" in pub.cobros[0], false);
    assert.equal("medio" in pub.cobros[0], false);
  } finally { x.cerrar(); }
});

test("celular inválido o ausente: 400 y no se llama a Pey; acepta espacios y guiones", async () => {
  const x = await montar();
  try {
    for (const malo of ["12345", "55000000001", "55000000ab", "+525500000000", 5500000000]) {
      const r = await x.listo(malo);
      assert.equal(r.status, 400, String(malo));
      assert.equal(r.json.codigo, "peticion_invalida");
    }
    const sin = await x.listo(null);
    assert.equal(sin.status, 400);
    assert.equal(sin.json.codigo, "celular_requerido");
    assert.equal(x.pey.vistas.length, 0);
    assert.equal((await x.estado()).cobros.length, 0);
    const ok = await x.listo("55 0000-0000");
    assert.equal(ok.status, 201);
    assert.equal(JSON.parse(x.pey.vistas[0]!.cuerpo).phoneNumber, CEL);
  } finally { x.cerrar(); }
});

test("privacidad: el celular completo no queda en la base (archivo y WAL) ni en logs ni en la respuesta", async () => {
  const salidas: string[] = [];
  const originales = { log: console.log, warn: console.warn, error: console.error, info: console.info };
  for (const k of ["log", "warn", "error", "info"] as const) console[k] = (...a: unknown[]) => { salidas.push(a.map(String).join(" ")); };
  const x = await montar({ archivo: true });
  try {
    const r = await x.listo();
    assert.equal(r.status, 201);
    x.pey.modo.crear = "numero_malo"; // el error de Pey que repite el número no debe llegar a la base ni a logs
    const m2 = await x.api("POST", `/api/mesas/${x.mesa}/comensales`, { nombre: "Beto" });
    const art = (await x.estado()).articulos[0].id;
    await x.api("PUT", `/api/mesas/${x.mesa}/comensales/${m2.json.comensal.id}/reclamos/${art}`);
    const falla = await x.api("POST", `/api/mesas/${x.mesa}/comensales/${m2.json.comensal.id}/listo`, { celular: CEL2 });
    assert.equal(falla.status, 422);
    assert.doesNotMatch(JSON.stringify(falla.json), new RegExp(CEL2));
    await x.webhookPn("evt-1", { amount: 110, transactionId: "PN1", metadata: { externalMetadata: { cobroId: r.json.cobro.id } } });
    await x.conc.tick();
    x.db.exec("PRAGMA wal_checkpoint(PASSIVE)");
    const archivos = readdirSync(x.dir!).map((f) => readFileSync(join(x.dir!, f)).toString("latin1"));
    assert.ok(archivos.length >= 1);
    for (const n of [CEL, CEL2]) {
      assert.ok(archivos.every((a) => !a.includes(n)), `el número ${n} no debe estar en la base`);
      assert.ok(salidas.every((l) => !l.includes(n)), `el número ${n} no debe estar en console`);
      assert.ok(x.logs.every((l) => !l.includes(n)), `el número ${n} no debe estar en los logs del webhook/conciliación`);
      assert.doesNotMatch(JSON.stringify(await x.estado()), new RegExp(n));
    }
    const err = x.db.prepare("SELECT error_detalle FROM cobros WHERE estado = 'error'").get() as { error_detalle: string };
    assert.ok(!err.error_detalle.includes(CEL));
  } finally {
    Object.assign(console, originales);
    x.cerrar();
  }
});

test("Pey rechaza el número: 422 con mensaje claro, el comensal queda sin bloquear y reintenta con otro número", async () => {
  const x = await montar();
  try {
    x.pey.modo.crear = "numero_malo";
    const r = await x.listo();
    assert.equal(r.status, 422);
    assert.equal(r.json.codigo, "celular_rechazado");
    assert.match(r.json.error, /No pudimos enviar la solicitud a ese número/);
    let d = await x.estado();
    assert.equal(d.cobros[0].estado, "error");
    assert.equal(d.comensales[0].listo, false);
    x.pey.modo.crear = "ok";
    const otra = await x.listo(CEL2);
    assert.equal(otra.status, 201);
    assert.equal(otra.json.cobro.celularFinal, "1111");
    d = await x.estado();
    assert.equal(d.cobros.filter((c: { estado: string }) => c.estado === "pendiente").length, 1);
  } finally { x.cerrar(); }
});

test("error 500 de Pey al crear el push: 502 con mensaje claro y el cobro queda en error", async () => {
  const x = await montar();
  try {
    x.pey.modo.crear = "500";
    const r = await x.listo();
    assert.equal(r.status, 502);
    assert.equal(r.json.codigo, "pey_no_disponible");
    assert.match(r.json.error, /No pudimos generar el cobro/);
    assert.equal((await x.estado()).cobros[0].estado, "error");
  } finally { x.cerrar(); }
});

test("webhook codi.pn.payment_received: por metadata cierra la mesa; reintentos no duplican", async () => {
  const x = await montar();
  try {
    const r = await x.listo();
    const cuerpo = { amount: 110, transactionId: "PN1", numRef: "0", datePaid: 1_800_000_000, metadata: { externalMetadata: { cobroId: r.json.cobro.id }, trackingKey: "k" } };
    const w = await x.webhookPn("evt-1", cuerpo);
    assert.equal(w.json().resultado, "aplicado");
    assert.equal(w.json().mesaCerrada, true);
    assert.equal((await x.estado()).cerrada, true);
    assert.equal((await x.webhookPn("evt-2", cuerpo)).json().resultado, "repetido", "misma llave tx:<transactionId>");
  } finally { x.cerrar(); }
});

test("webhook push_notification sin metadata: ubica el cobro por transactionId = peyId", async () => {
  const x = await montar();
  try {
    await x.listo();
    const w = await x.webhookPn("evt-1", { amount: 110, transactionId: "PN1" });
    assert.equal(w.json().resultado, "aplicado");
    assert.equal((await x.estado()).cerrada, true);
  } finally { x.cerrar(); }
});

test("webhook push_notification con otro monto: alerta monto_distinto y la mesa no cierra", async () => {
  const x = await montar();
  try {
    const r = await x.listo();
    const w = await x.webhookPn("evt-1", { amount: 112.5, transactionId: "PN1", metadata: { externalMetadata: { cobroId: r.json.cobro.id } } });
    assert.equal(w.json().resultado, "monto_distinto");
    const d = await x.estado();
    assert.equal(d.cerrada, false);
    assert.equal(d.alertasPago[0].tipo, "monto_distinto");
  } finally { x.cerrar(); }
});

test("conciliación push_notification: GET /transaction/{id} cierra la mesa; webhook y consulta del mismo pago no duplican", async () => {
  const x = await montar();
  try {
    await x.listo();
    let res = await x.conc.tick();
    assert.equal(res.pagos, 0);
    assert.ok(x.pey.vistas.some((q) => q.metodo === "GET" && q.url === "/transaction/PN1"));
    x.pey.transacciones.set("PN1", { id: "PN1", status: "PAID", amount: 110, amountBreakdown: { base: 110, tip: 0 }, payableType: "API_CODI_PN", datePaid: 1_800_000_000 });
    x.reloj.t += 20_000;
    res = await x.conc.tick();
    assert.equal(res.pagos, 1);
    assert.equal((await x.estado()).cerrada, true);
    // el webhook del mismo pago llega después: es el mismo `tx:PN1`
    const w = await x.webhookPn("evt-9", { amount: 110, transactionId: "PN1" });
    assert.equal(w.json().resultado, "repetido");
    assert.equal((await x.estado()).alertasPago.length, 0);
  } finally { x.cerrar(); }
});

test("reenviar: con la solicitud vigente 409 y no se crea otra; al vencer crea una nueva y queda una sola viva", async () => {
  const x = await montar();
  try {
    const primero = await x.listo();
    const sinPonerse = await x.reenviar();
    assert.equal(sinPonerse.status, 409);
    assert.equal(sinPonerse.json.codigo, "cobro_vigente");
    assert.equal(x.pey.vistas.filter((q) => q.url === "/codi/pn").length, 1);
    assert.equal((await x.reenviar("123")).status, 400);
    x.reloj.t += 11 * 60_000; // vence a los 10 min (R7)
    const nuevo = await x.reenviar(CEL2);
    assert.equal(nuevo.status, 201);
    assert.notEqual(nuevo.json.cobro.id, primero.json.cobro.id);
    assert.equal(nuevo.json.cobro.celularFinal, "1111");
    assert.equal(x.pey.vistas.filter((q) => q.url === "/codi/pn").length, 2);
    const d = await x.estado();
    assert.deepEqual(d.cobros.map((c: { estado: string }) => c.estado), ["expirado", "pendiente"]);
    assert.equal((await x.reenviar()).status, 409, "ya hay uno vivo otra vez");
  } finally { x.cerrar(); }
});

test("un pago ya confirmado no se puede reenviar", async () => {
  const x = await montar();
  try {
    const r = await x.listo();
    await x.webhookPn("evt-1", { amount: 110, transactionId: "PN1", metadata: { externalMetadata: { cobroId: r.json.cobro.id } } });
    assert.equal((await x.reenviar()).status, 409);
  } finally { x.cerrar(); }
});

test("link con comisión de Pey: se registra, no causa monto_distinto y el panel la ve en la vista pública", async () => {
  const x = await montar();
  try {
    const r = await x.listo();
    const texto = JSON.stringify({
      type: "payment_link.status_updated", status: "PAID", paymentLinkId: "L1",
      transactions: [{ transactionId: "T1", paymentMethod: "CODI", amount: 112.5, amountBreakdown: { base: 110, tip: 0, fee: 2.5 }, datePaid: 1_800_000_000, metadata: { externalMetadata: { cobroId: r.json.cobro.id } } }],
    });
    const ts = Math.floor(x.reloj.t / 1000);
    const w = await x.app.inject({ method: "POST", url: "/webhooks/pey", payload: texto, headers: { "content-type": "application/json", "webhook-id": "evt-l", "webhook-timestamp": String(ts), "webhook-signature": firmarWebhook(SECRETO, "evt-l", ts, texto) } });
    assert.equal(w.json().resultado, "aplicado");
    const d = await x.estado();
    assert.equal(d.cobros[0].comisionCentavos, 250);
    assert.equal(d.alertasPago.length, 0);
    assert.equal(d.cerrada, true);
  } finally { x.cerrar(); }
});

test("cobros de enlace ya creados (sin medio guardado) se siguen conciliando por GET /payment-link", async () => {
  const x = await montar();
  try {
    await x.listo();
    x.db.prepare("UPDATE cobros SET medio = NULL, enlace = 'https://app.pey.invalid/payment-link/L1', pey_id = 'L1', celular_final = NULL").run();
    assert.deepEqual(x.app.servicio.cobrosAConciliar().map((c) => c.medio), ["link"]);
    await x.conc.tick();
    assert.ok(x.pey.vistas.some((q) => q.metodo === "GET" && q.url === "/payment-link/L1"));
    x.db.prepare("UPDATE cobros SET enlace = NULL").run();
    assert.deepEqual(x.app.servicio.cobrosAConciliar().map((c) => c.medio), ["qr"]);
  } finally { x.cerrar(); }
});

test("configuración: push_notification es el medio por omisión y no exige MESA_URL_PUBLICA; link advierte de la comisión; PEY_MEDIO inválido falla", () => {
  const base = { PEY_API_KEY: "KEY-FALSA-NO-ES-REAL", PEY_WEBHOOK_SECRET: SECRETO };
  const push_notification = configurarPey(base);
  assert.equal(push_notification.medio, "push_notification");
  assert.equal(push_notification.puerto.requiereCelular, true);
  assert.deepEqual(push_notification.advertencias, []);
  const link = configurarPey({ ...base, PEY_MEDIO: "link", MESA_URL_PUBLICA: "https://mesa.invalid" });
  assert.equal(link.puerto.requiereCelular, false);
  assert.ok(link.advertencias.some((a) => /comisión/.test(a)));
  assert.equal(configurarPey({ ...base, PEY_MEDIO: "qr" }).advertencias.length, 0);
  assert.throws(() => configurarPey({ ...base, PEY_MEDIO: "sms" }), /PEY_MEDIO inválido/);
});

test("doble con push_notification: crea un cobro simulado sin guardar el número y la ruta de prueba lo marca pagado", async () => {
  const doble = crearPuertoDoble(() => {}, "push_notification");
  const db = abrirDb(":memory:");
  const { rutaPagoDoble } = await import("./doble.ts");
  const app = crearApp(db, { puerto: doble, panelToken: "t", extensiones: [rutaPagoDoble(doble)] });
  const h = { "x-panel-token": "t" };
  const m = (await app.inject({ method: "POST", url: "/api/mesas", headers: h, payload: { nombre: "Mesa 1", articulos: [{ nombre: "Tacos", montoCentavos: 10000 }] } })).json();
  const c = (await app.inject({ method: "POST", url: `/api/mesas/${m.mesa.id}/comensales`, payload: { nombre: "Ana" } })).json().comensal.id;
  await app.inject({ method: "PUT", url: `/api/mesas/${m.mesa.id}/comensales/${c}/reclamos/${m.articulos[0].id}` });
  const listo = await app.inject({ method: "POST", url: `/api/mesas/${m.mesa.id}/comensales/${c}/listo`, payload: { celular: CEL } });
  assert.equal(listo.statusCode, 201);
  assert.equal(listo.json().cobro.medio, "push_notification");
  assert.equal(JSON.stringify([...doble.creados.values()]).includes(CEL), false);
  const pago = await app.inject({ method: "POST", url: `/dev/pey/pagar/${listo.json().cobro.id}` });
  assert.equal(pago.json().mesaCerrada, true);
});
