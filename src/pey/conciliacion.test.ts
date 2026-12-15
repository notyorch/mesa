// Conciliación por consulta (#9) contra un servidor HTTP falso local: sin red externa y con valores falsos obvios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { abrirDb } from "../db.ts";
import { crearApp } from "../pruebas-comensal.ts";
import { crearClientePey } from "./cliente.ts";
import { configurarPey } from "./config.ts";
import { crearConciliador, leerConsultaCadaSeg, MAX_CONSULTAS_POR_CICLO } from "./conciliacion.ts";
import { firmarWebhook, rutaWebhookPey } from "./webhook.ts";

const SECRETO = "whsec_" + Buffer.from("secreto-falso-solo-para-pruebas").toString("base64");
const T0 = Date.parse("2026-12-15T18:00:00.000Z");

type Respuesta = { status: number; cuerpo?: string };
async function peyFalso() {
  const porQr = new Map<string, Respuesta>();
  const vistas: string[] = [];
  const srv = createServer((req, res) => {
    vistas.push(req.url ?? "");
    const id = decodeURIComponent((req.url ?? "").split("/").pop() ?? "");
    const r = porQr.get(id) ?? { status: 200, cuerpo: JSON.stringify({ items: [], nextToken: null }) };
    res.writeHead(r.status, { "content-type": "application/json" });
    res.end(r.cuerpo ?? "");
  });
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  return { url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}`, porQr, vistas, cerrar: () => srv.closeAllConnections() ?? srv.close() };
}
const pagado = (id: string, mxn: number) => JSON.stringify({ items: [{ id, status: "PAID", amount: mxn, datePaid: 1_800_000_000 }], nextToken: null });

async function montar() {
  const pey = await peyFalso();
  const reloj = { t: T0 };
  const logs: string[] = [];
  const db = abrirDb(":memory:");
  const puerto = {
    async crearCobro(p: { cobroId: string }) { return { peyId: `QR-${p.cobroId}`, enlace: null, qr: "qr-falso" }; },
    async cancelarCobro() {},
  };
  const webhook = rutaWebhookPey({ secreto: SECRETO, reloj: () => new Date(reloj.t), log: (m) => logs.push(m) });
  const app = crearApp(db, { puerto, panelToken: "t", reloj: () => new Date(reloj.t), extensiones: [webhook] });
  const cliente = crearClientePey({ apiKey: "KEY-FALSA-NO-ES-REAL", baseUrl: pey.url });
  const conc = crearConciliador({ servicio: app.servicio, cliente, cadaMs: 15_000, reloj: () => new Date(reloj.t), log: (m) => logs.push(m) });
  const api = async (metodo: string, url: string, cuerpo?: object) => {
    const r = await app.inject({ method: metodo as "GET", url, payload: cuerpo, headers: { "x-panel-token": "t" } });
    return r.body ? r.json() : null;
  };
  // Mesa de un comensal con un cobro de $100.00 + 10% = $110.00
  const m = await api("POST", "/api/mesas", { nombre: "Mesa 1", articulos: [{ nombre: "Tacos", montoCentavos: 10000 }] });
  const mesa: string = m.mesa.id;
  const c = (await api("POST", `/api/mesas/${mesa}/comensales`, { nombre: "Ana" })).comensal.id;
  await api("PUT", `/api/mesas/${mesa}/comensales/${c}/reclamos/${m.articulos[0].id}`);
  const cobro = (await api("POST", `/api/mesas/${mesa}/comensales/${c}/listo`)).cobro.id as string;
  const estado = () => api("GET", `/api/mesas/${mesa}`);
  const webhookPago = (id: string, transactionId: string, mxn: number) => {
    const cuerpo = JSON.stringify({ type: "codi.qr.payment_received", amount: mxn, codiQrId: `QR-${cobro}`, transactionId, metadata: { externalMetadata: { cobroId: cobro } } });
    const ts = Math.floor(reloj.t / 1000);
    return app.inject({ method: "POST", url: "/webhooks/pey", payload: cuerpo, headers: { "content-type": "application/json", "webhook-id": id, "webhook-timestamp": String(ts), "webhook-signature": firmarWebhook(SECRETO, id, ts, cuerpo) } });
  };
  return { app, pey, reloj, logs, conc, cobro, estado, webhookPago, cerrar: () => pey.cerrar() };
}

test("la consulta detecta el pago PAID y cierra la mesa; el webhook posterior no genera alerta", async () => {
  const x = await montar();
  try {
    x.pey.porQr.set(`QR-${x.cobro}`, { status: 200, cuerpo: pagado("01TXA", 110) });
    const r = await x.conc.tick();
    assert.deepEqual([r.consultados, r.pagos], [1, 1]);
    let d = await x.estado();
    assert.equal(d.cerrada, true);
    assert.equal(d.cobros[0].estado, "pagado");
    // El webhook del MISMO pago llega después: ya aplicado, sin alerta de pago duplicado.
    const w = await x.webhookPago("wh_1", "01TXA", 110);
    assert.equal(w.json().resultado, "repetido");
    d = await x.estado();
    assert.deepEqual(d.alertasPago, []);
    // Un segundo pago DISTINTO al mismo QR sigue siendo duplicado.
    assert.equal((await x.webhookPago("wh_2", "01TXB", 110)).json().resultado, "duplicado");
    assert.equal((await x.estado()).alertasPago.length, 1);
    // Ya pagado y cerrado: no se vuelve a consultar.
    const antes = x.pey.vistas.length;
    await x.conc.tick();
    assert.equal(x.pey.vistas.length, antes);
  } finally { x.cerrar(); }
});

test("si el webhook llega primero, la consulta no vuelve a registrar nada ni alerta", async () => {
  const x = await montar();
  try {
    assert.equal((await x.webhookPago("wh_1", "01TXA", 110)).json().resultado, "aplicado");
    x.pey.porQr.set(`QR-${x.cobro}`, { status: 200, cuerpo: pagado("01TXA", 110) });
    const r = await x.conc.tick();
    assert.equal(r.consultados, 0);
    assert.deepEqual((await x.estado()).alertasPago, []);
    // Aunque la consulta se adelantara (cobro todavía pendiente), la llave tx: es la misma.
    assert.equal(x.app.servicio.registrarPago(x.cobro, "tx:01TXA", { montoCentavos: 11000 }).resultado, "repetido");
  } finally { x.cerrar(); }
});

test("pago tardío: un cobro vencido hace menos de 1 hora se consulta; después de 1 hora, no", async () => {
  const x = await montar();
  try {
    x.reloj.t += 11 * 60_000;
    x.app.servicio.expirarVencidos();
    x.pey.porQr.set(`QR-${x.cobro}`, { status: 200, cuerpo: JSON.stringify({ items: [{ id: "01TXT", status: "PENDING", amount: 110 }] }) });
    assert.equal((await x.conc.tick()).consultados, 1);
    x.reloj.t += 61 * 60_000;
    assert.equal((await x.conc.tick()).consultados, 0);
  } finally { x.cerrar(); }
});

test("monto distinto: no cierra la mesa y deja una alerta una sola vez", async () => {
  const x = await montar();
  try {
    x.pey.porQr.set(`QR-${x.cobro}`, { status: 200, cuerpo: pagado("01TXM", 50) });
    await x.conc.tick(); await x.conc.tick();
    const d = await x.estado();
    assert.equal(d.cerrada, false);
    assert.equal(d.alertasPago.length, 1);
    assert.equal(d.alertasPago[0].tipo, "monto_distinto");
  } finally { x.cerrar(); }
});

test("429: se pausa con retroceso y se reanuda; no se registra nada sensible", async () => {
  const x = await montar();
  try {
    x.pey.porQr.set(`QR-${x.cobro}`, { status: 429, cuerpo: JSON.stringify({ error: { message: "límite", type: "CALL_LIMIT_REACHED", requestId: "req1" } }) });
    const r = await x.conc.tick();
    assert.equal(r.limitado, true);
    const n = x.pey.vistas.length;
    x.reloj.t += 10_000;
    assert.equal((await x.conc.tick()).consultados, 0, "en pausa");
    assert.equal(x.pey.vistas.length, n);
    x.pey.porQr.set(`QR-${x.cobro}`, { status: 200, cuerpo: pagado("01TXR", 110) });
    x.reloj.t += 60_000;
    assert.equal((await x.conc.tick()).pagos, 1);
    assert.ok(!x.logs.join("\n").includes("KEY-FALSA"));
  } finally { x.cerrar(); }
});

test("respuestas raras (500, no JSON, sin items, items basura) no rompen ni registran pagos", async () => {
  const x = await montar();
  try {
    for (const r of [{ status: 500, cuerpo: "boom" }, { status: 200, cuerpo: "no es json" }, { status: 200, cuerpo: "{}" }, { status: 200, cuerpo: JSON.stringify({ items: [null, 5, { id: "01X", status: "PAID" }, { id: "01Y", status: "PAID", amount: "110" }] }) }]) {
      x.pey.porQr.set(`QR-${x.cobro}`, r);
      const res = await x.conc.tick();
      assert.equal(res.pagos, 0);
    }
    assert.equal((await x.estado()).cerrada, false);
  } finally { x.cerrar(); }
});

test(`máximo ${MAX_CONSULTAS_POR_CICLO} consultas por ciclo, repartidas entre ciclos`, async () => {
  const consultados: string[] = [];
  const cobros = Array.from({ length: 12 }, (_, i) => ({ cobroId: `c${i}`, peyId: `q${i}`, estado: "pendiente" as const, medio: "qr" as const }));
  const conc = crearConciliador({
    servicio: { cobrosAConciliar: () => cobros, registrarPago: () => ({ resultado: "sin_cambio", mesaCerrada: false }) },
    cliente: { consultarQr: async (id: string) => { consultados.push(id); return []; }, consultarEnlace: async () => { throw new Error("no"); }, consultarTransaccion: async () => { throw new Error("no"); } },
    cadaMs: 15_000,
    log: () => {},
  });
  await conc.tick();
  assert.equal(consultados.length, MAX_CONSULTAS_POR_CICLO);
  await conc.tick();
  assert.equal(new Set(consultados).size, 12, "el segundo ciclo empieza por los que faltaban");
});

test("PEY_MODO=doble no consulta; PEY_CONSULTA_CADA_SEG: 15 por omisión, 0 la apaga, inválida falla", () => {
  assert.equal(configurarPey({ PEY_MODO: "doble" }).conciliacion, null);
  assert.equal(configurarPey({ PEY_API_KEY: "KEY-FALSA" }).conciliacion?.cadaSeg, 15);
  assert.equal(configurarPey({ PEY_API_KEY: "KEY-FALSA", PEY_CONSULTA_CADA_SEG: "30" }).conciliacion?.cadaSeg, 30);
  assert.equal(configurarPey({ PEY_API_KEY: "KEY-FALSA", PEY_CONSULTA_CADA_SEG: "0" }).conciliacion, null);
  assert.equal(configurarPey({ PEY_CONSULTA_CADA_SEG: "5" }).conciliacion, null, "sin API key no hay a quién consultar");
  assert.throws(() => leerConsultaCadaSeg("abc"), /PEY_CONSULTA_CADA_SEG/);
  assert.throws(() => leerConsultaCadaSeg("-3"), /PEY_CONSULTA_CADA_SEG/);
});
