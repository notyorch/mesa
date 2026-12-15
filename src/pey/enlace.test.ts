// Cobro por link de pago (#32): servidor HTTP falso local (sin red externa), `app.inject` y valores falsos obvios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { abrirDb } from "../db.ts";
import { crearApp } from "../pruebas-comensal.ts";
import { crearPuertoPey, leerMedioPey, normalizarUrlPublica } from "./cliente.ts";
import { configurarPey } from "./config.ts";
import { crearConciliador } from "./conciliacion.ts";
import { crearPuertoDoble } from "./doble.ts";
import { firmarWebhook, rutaWebhookPey } from "./webhook.ts";

const SECRETO = "whsec_" + Buffer.from("secreto-falso-solo-para-pruebas").toString("base64");
const T0 = Date.parse("2026-12-15T18:00:00.000Z");
const BASE = "https://mesa-falsa.invalid";

type Vista = { metodo: string; url: string; cuerpo: string };
async function peyFalso(opts: { urlDelLink?: string } = {}) {
  const vistas: Vista[] = [];
  const enlaces = new Map<string, unknown>(); // id -> respuesta de GET /payment-link/{id}
  const srv = createServer((req, res) => {
    const trozos: Buffer[] = [];
    req.on("data", (d) => trozos.push(d));
    req.on("end", () => {
      const url = req.url ?? "";
      vistas.push({ metodo: req.method ?? "", url, cuerpo: Buffer.concat(trozos).toString("utf8") });
      const ok = () => res.writeHead(200, { "content-type": "application/json" });
      if (req.method === "POST" && url === "/payment-link/create") {
        ok();
        const n = vistas.filter((v) => v.url === url).length;
        res.end(JSON.stringify({ id: `LINK${n}`, url: opts.urlDelLink ?? `https://app.pey.invalid/payment-link/LINK${n}` }));
      } else if (req.method === "GET" && url.startsWith("/payment-link/")) {
        ok();
        res.end(JSON.stringify(enlaces.get(decodeURIComponent(url.split("/").pop()!)) ?? { id: "x", status: "PENDING", transactions: [] }));
      } else {
        res.writeHead(404);
        res.end("{}");
      }
    });
  });
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  return { url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}`, vistas, enlaces, cerrar: () => srv.closeAllConnections() ?? srv.close() };
}

const tx = (cobroId: string, id: string, mxn: number, extra: object = {}) => ({
  transactionId: id,
  paymentMethod: "CODI",
  datePaid: 1_800_000_000,
  amount: mxn,
  amountBreakdown: { base: mxn },
  applicationFee: null,
  metadata: { externalMetadata: { cobroId } },
  ...extra,
});

async function montar(o: { urlPublica?: string; urlDelLink?: string } = {}) {
  const pey = await peyFalso({ urlDelLink: o.urlDelLink });
  const reloj = { t: T0 };
  const logs: string[] = [];
  const db = abrirDb(":memory:");
  const puerto = crearPuertoPey({ apiKey: "KEY-FALSA-NO-ES-REAL", baseUrl: pey.url, medio: "link", urlPublica: "urlPublica" in o ? o.urlPublica : BASE + "/" });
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
  const listo = () => api("POST", `/api/mesas/${mesa}/comensales/${c}/listo`); // $100 + 10% = $110.00
  const estado = async () => (await api("GET", `/api/mesas/${mesa}`)).json;
  const webhookLink = (id: string, cuerpo: object) => {
    const texto = JSON.stringify({ apiKeyId: "k", type: "payment_link.status_updated", ...cuerpo });
    const ts = Math.floor(reloj.t / 1000);
    return app.inject({ method: "POST", url: "/webhooks/pey", payload: texto, headers: { "content-type": "application/json", "webhook-id": id, "webhook-timestamp": String(ts), "webhook-signature": firmarWebhook(SECRETO, id, ts, texto) } });
  };
  return { app, pey, mesa, listo, estado, webhookLink, conc, logs, db, cerrar: () => pey.cerrar() };
}

test("crear cobro por link manda el cuerpo documentado y devuelve el enlace sin QR", async () => {
  const x = await montar();
  try {
    const r = await x.listo();
    assert.equal(r.status, 201);
    assert.equal(r.json.cobro.enlace, "https://app.pey.invalid/payment-link/LINK1");
    assert.equal(r.json.cobro.qr, null);
    const v = x.pey.vistas.find((q) => q.url === "/payment-link/create")!;
    const cuerpo = JSON.parse(v.cuerpo);
    assert.equal(cuerpo.amount, 110);
    assert.equal(cuerpo.successUrl, `${BASE}/m/${x.mesa}?pago=ok`);
    assert.equal(cuerpo.backUrl, `${BASE}/m/${x.mesa}?pago=cancelado`);
    assert.equal(cuerpo.clientReferenceId, r.json.cobro.id);
    assert.equal(cuerpo.hasTip, false);
    assert.equal(cuerpo.isMultiplePayments, false);
    assert.deepEqual(cuerpo.metadata, { cobroId: r.json.cobro.id, mesaId: x.mesa, comensalId: cuerpo.metadata.comensalId });
    assert.equal(x.pey.vistas.some((q) => q.url === "/codi/qr"), false, "un cobro usa un solo medio");
  } finally { x.cerrar(); }
});

test("un url de Pey que no es https se rechaza", async () => {
  const x = await montar({ urlDelLink: "http://app.pey.invalid/pagar" });
  try {
    const r = await x.listo();
    assert.equal(r.status, 502);
    assert.equal((await x.estado()).cobros[0].estado, "error");
  } finally { x.cerrar(); }
});

test("sin MESA_URL_PUBLICA (o sin https) el cobro falla con mensaje claro y no llama a Pey", async () => {
  for (const urlPublica of [undefined, "http://mesa.invalid"]) {
    const x = await montar({ urlPublica });
    try {
      const r = await x.listo();
      assert.equal(r.status, 502);
      assert.match(r.json.error, /URL pública de Mesa/);
      assert.equal(x.pey.vistas.length, 0);
    } finally { x.cerrar(); }
  }
});

test("el arranque no se cae sin MESA_URL_PUBLICA: solo advierte", () => {
  const c = configurarPey({ PEY_API_KEY: "KEY-FALSA-NO-ES-REAL", PEY_WEBHOOK_SECRET: SECRETO, PEY_MEDIO: "link" });
  assert.equal(c.medio, "link");
  assert.ok(c.advertencias.some((a) => a.includes("MESA_URL_PUBLICA")));
  assert.equal(configurarPey({ PEY_API_KEY: "KEY-FALSA-NO-ES-REAL", PEY_WEBHOOK_SECRET: SECRETO, PEY_MEDIO: "qr" }).advertencias.length, 0);
  assert.throws(() => leerMedioPey("paloma"), /PEY_MEDIO inválido/);
  assert.equal(normalizarUrlPublica("https://mesa.invalid:8112/"), "https://mesa.invalid:8112");
  assert.equal(normalizarUrlPublica("http://mesa.invalid"), null);
});

test("webhook PAID cierra la mesa; PROCESSING y PARTIAL no", async () => {
  const x = await montar();
  try {
    const cobro = (await x.listo()).json.cobro.id as string;
    for (const status of ["PROCESSING", "PARTIAL"]) {
      const r = await x.webhookLink(`wh_${status}`, { paymentLinkId: "LINK1", status, clientReferenceId: cobro, remainingAmount: 10, transactions: [tx(cobro, "01TXA", 100)] });
      assert.equal(r.json().resultado, "ignorado");
    }
    assert.equal((await x.estado()).cerrada, false);
    const r = await x.webhookLink("wh_paid", { paymentLinkId: "LINK1", status: "PAID", clientReferenceId: cobro, remainingAmount: 0, transactions: [tx(cobro, "01TXA", 110)] });
    assert.deepEqual([r.json().resultado, r.json().mesaCerrada], ["aplicado", true]);
    const d = await x.estado();
    assert.equal(d.cerrada, true);
    assert.deepEqual(d.alertasPago, []);
  } finally { x.cerrar(); }
});

test("webhook PAID sin metadata se ubica por paymentLinkId y por clientReferenceId; monto distinto alerta", async () => {
  const x = await montar();
  try {
    const cobro = (await x.listo()).json.cobro.id as string;
    const sinMeta = (id: string, mxn: number) => ({ transactionId: id, paymentMethod: "CARD", datePaid: 1, amount: mxn, amountBreakdown: { base: mxn } });
    const a = await x.webhookLink("wh_1", { paymentLinkId: "LINK1", status: "PAID", clientReferenceId: "", remainingAmount: 0, transactions: [sinMeta("01TXA", 50)] });
    assert.equal(a.json().resultado, "monto_distinto");
    assert.equal((await x.estado()).cerrada, false);
    const b = await x.webhookLink("wh_2", { paymentLinkId: "desconocido", status: "PAID", clientReferenceId: cobro, remainingAmount: 0, transactions: [sinMeta("01TXB", 110)] });
    assert.equal(b.json().resultado, "aplicado");
    assert.equal((await x.estado()).cerrada, true);
  } finally { x.cerrar(); }
});

test("el monto se compara con la base: la comisión que Pey sume al amount no genera monto_distinto", async () => {
  const x = await montar();
  try {
    const cobro = (await x.listo()).json.cobro.id as string;
    const r = await x.webhookLink("wh_1", { paymentLinkId: "LINK1", status: "PAID", clientReferenceId: cobro, remainingAmount: 0, transactions: [tx(cobro, "01TXA", 113.5, { amountBreakdown: { base: 110, fee: 3.5 } })] });
    assert.equal(r.json().resultado, "aplicado");
  } finally { x.cerrar(); }
});

test("la consulta GET /payment-link/{id} cierra la mesa y el webhook del mismo pago no da duplicado; otro pago sí", async () => {
  const x = await montar();
  try {
    const cobro = (await x.listo()).json.cobro.id as string;
    x.pey.enlaces.set("LINK1", { id: "LINK1", status: "PAID", paymentMethods: ["CODI", "CARD"], remainingAmount: 0, transactions: [tx(cobro, "01TXA", 110)] });
    const r = await x.conc.tick();
    assert.deepEqual([r.consultados, r.pagos], [1, 1]);
    assert.ok(x.pey.vistas.some((v) => v.metodo === "GET" && v.url === "/payment-link/LINK1"));
    assert.equal(x.pey.vistas.some((v) => v.url.startsWith("/transaction/")), false);
    assert.equal((await x.estado()).cerrada, true);
    const w = await x.webhookLink("wh_1", { paymentLinkId: "LINK1", status: "PAID", clientReferenceId: cobro, remainingAmount: 0, transactions: [tx(cobro, "01TXA", 110)] });
    assert.equal(w.json().resultado, "repetido");
    assert.deepEqual((await x.estado()).alertasPago, []);
    const otro = await x.webhookLink("wh_2", { paymentLinkId: "LINK1", status: "PAID", clientReferenceId: cobro, remainingAmount: 0, transactions: [tx(cobro, "01TXB", 110)] });
    assert.equal(otro.json().resultado, "duplicado");
    assert.equal((await x.estado()).alertasPago.length, 1);
  } finally { x.cerrar(); }
});

test("si el webhook llega primero, la consulta del link no alerta", async () => {
  const x = await montar();
  try {
    const cobro = (await x.listo()).json.cobro.id as string;
    await x.webhookLink("wh_1", { paymentLinkId: "LINK1", status: "PAID", clientReferenceId: cobro, remainingAmount: 0, transactions: [tx(cobro, "01TXA", 110)] });
    x.pey.enlaces.set("LINK1", { id: "LINK1", status: "PAID", transactions: [tx(cobro, "01TXA", 110)] });
    await x.conc.tick();
    assert.deepEqual((await x.estado()).alertasPago, []);
  } finally { x.cerrar(); }
});

test("pago de un link ya vencido en Mesa lo registra la consulta (pago tardío vigente)", async () => {
  const x = await montar();
  try {
    const cobro = (await x.listo()).json.cobro.id as string;
    // Mesa lo venció por su reloj; el link sigue pagable (Pey no lo cancela). La consulta lo registra.
    x.db.prepare("UPDATE cobros SET estado = 'expirado' WHERE id = ?").run(cobro);
    x.pey.enlaces.set("LINK1", { id: "LINK1", status: "PAID", transactions: [tx(cobro, "01TXA", 110)] });
    const r = await x.conc.tick();
    assert.equal(r.pagos, 1);
    assert.equal((await x.estado()).cobros[0].estado, "pagado");
  } finally { x.cerrar(); }
});

test("PEY_MEDIO=qr sigue usando /codi/qr; el doble genera enlace falso con medio link", async () => {
  const pey = await peyFalso();
  try {
    const qr = crearPuertoPey({ apiKey: "KEY-FALSA-NO-ES-REAL", baseUrl: pey.url, medio: "qr" });
    const p = { cobroId: "c1", mesaId: "m1", comensalId: "k1", comensalNombre: "Ana", montoCentavos: 11000, concepto: "Mesa 1 · Ana", expiraEn: new Date(Date.now() + 600_000).toISOString() };
    await qr.crearCobro(p).catch(() => {}); // el servidor falso no tiene /codi/qr (404): basta ver la ruta
    assert.equal(pey.vistas[0]!.url, "/codi/qr");
    const doble = await crearPuertoDoble(() => {}, "link").crearCobro(p);
    assert.match(doble.enlace!, /^https:\/\/pey-doble\.invalid\/pagar\/DOBLE/);
    assert.equal(doble.qr, null);
  } finally { pey.cerrar(); }
});
