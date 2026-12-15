import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage } from "node:http";
import { spawnSync } from "node:child_process";
import type { AddressInfo } from "node:net";
import { abrirDb } from "../db.ts";
import { crearApp } from "../pruebas-comensal.ts";
import { crearPuertoPey, ErrorPey, mxnACentavos } from "./cliente.ts";
import { crearPuertoDoble, rutaPagoDoble } from "./doble.ts";
import { configurarPey, resolverModoPey } from "./config.ts";
import { firmarWebhook, rutaWebhookPey, verificarFirma } from "./webhook.ts";
import { iniciarRelojExpiracion } from "./reloj.ts";

// Valores falsos obvios: no son credenciales reales.
const SECRETO = "whsec_" + Buffer.from("secreto-falso-solo-para-pruebas").toString("base64");
const API_KEY_FALSA = "KEY-FALSA-NO-ES-REAL";
const T0 = Date.parse("2026-12-12T18:00:00.000Z");

function montar() {
  const reloj = { t: T0 };
  const puerto = crearPuertoDoble(() => {});
  const logs: string[] = [];
  const db = abrirDb(":memory:");
  const webhook = rutaWebhookPey({
    secreto: SECRETO,
    reloj: () => new Date(reloj.t),
    log: (m) => logs.push(m),
    buscarPorPeyId: (peyId) => (db.prepare("SELECT id FROM cobros WHERE pey_id = ?").get(peyId) as { id: string } | undefined)?.id ?? null,
  });
  const app = crearApp(db, { puerto, panelToken: "t", reloj: () => new Date(reloj.t), extensiones: [webhook, rutaPagoDoble(puerto)] });
  return { app, puerto, reloj, logs };
}
type Ctx = ReturnType<typeof montar>;

const api = async (c: Ctx, metodo: string, url: string, cuerpo?: object, h: Record<string, string> = {}) => {
  const r = await c.app.inject({ method: metodo as "GET", url, payload: cuerpo, headers: h });
  return { status: r.statusCode, json: r.body ? r.json() : null };
};

async function mesaTrio(c: Ctx) {
  const lista: [string, number][] = [["tacos", 12000], ["hamburguesa", 15000], ["ensalada", 11000], ["nachos", 9000], ["postre", 6000]];
  const r = await api(c, "POST", "/api/mesas", { nombre: "Mesa 4", articulos: lista.map(([nombre, montoCentavos]) => ({ nombre, montoCentavos })) }, { "x-panel-token": "t" });
  const mesa: string = r.json.mesa.id;
  const art: Record<string, string> = Object.fromEntries(r.json.articulos.map((a: { id: string; nombre: string }) => [a.nombre.toLowerCase(), a.id]));
  const com: Record<string, string> = {};
  for (const n of ["Ana", "Beto", "Carla"]) com[n] = (await api(c, "POST", `/api/mesas/${mesa}/comensales`, { nombre: n })).json.comensal.id;
  for (const [q, p] of [["Ana", "tacos"], ["Beto", "hamburguesa"], ["Carla", "ensalada"], ["Ana", "nachos"], ["Beto", "nachos"]] as const) {
    await api(c, "PUT", `/api/mesas/${mesa}/comensales/${com[q]}/reclamos/${art[p]}`);
  }
  const listo = async (n: string) => (await api(c, "POST", `/api/mesas/${mesa}/comensales/${com[n]}/listo`)).json.cobro.id as string;
  const estado = async () => (await api(c, "GET", `/api/mesas/${mesa}`)).json;
  return { mesa, listo, estado };
}

/** Cuerpo de `codi.qr.payment_received` (docs/pey.md §6) para un cobro de Mesa. */
const eventoPago = (cobroId: string, montoMxn: number, extra: object = {}) =>
  JSON.stringify({ type: "codi.qr.payment_received", amount: montoMxn, codiQrId: "IDC1", transactionId: "01TX", datePaid: 1_800_000_000, metadata: { trackingKey: "x", externalMetadata: { cobroId } }, ...extra });

function enviar(c: Ctx, id: string, cuerpo: string, o: { secreto?: string; ts?: number; firma?: string; cuerpoFirmado?: string } = {}) {
  const ts = o.ts ?? Math.floor(c.reloj.t / 1000);
  return c.app.inject({
    method: "POST",
    url: "/webhooks/pey",
    payload: cuerpo,
    headers: {
      "content-type": "application/json",
      "webhook-id": id,
      "webhook-timestamp": String(ts),
      "webhook-signature": o.firma ?? firmarWebhook(o.secreto ?? SECRETO, id, ts, o.cuerpoFirmado ?? cuerpo),
    },
  });
}

test("firma: válida, inválida, alterada y vieja", () => {
  const cuerpo = Buffer.from('{"a":1}');
  const base = { secreto: SECRETO, id: "msg_1", cuerpo, ahoraSeg: 1000 };
  const f = firmarWebhook(SECRETO, "msg_1", 1000, cuerpo);
  assert.equal(verificarFirma({ ...base, timestamp: "1000", firma: f }), true);
  assert.equal(verificarFirma({ ...base, timestamp: "1000", firma: `v1,otra v1,${f.slice(3)}` }), true, "acepta si alguna de varias coincide");
  assert.equal(verificarFirma({ ...base, timestamp: "1000", firma: firmarWebhook("whsec_" + Buffer.from("otro").toString("base64"), "msg_1", 1000, cuerpo) }), false);
  assert.equal(verificarFirma({ ...base, cuerpo: Buffer.from('{"a":2}'), timestamp: "1000", firma: f }), false);
  assert.equal(verificarFirma({ ...base, timestamp: "1000", firma: f.replace("v1", "v2") }), false);
  assert.equal(verificarFirma({ ...base, ahoraSeg: 1000 + 301, timestamp: "1000", firma: f }), false);
  assert.equal(verificarFirma({ ...base, ahoraSeg: 1000 - 301, timestamp: "1000", firma: f }), false);
  assert.equal(verificarFirma({ ...base, timestamp: undefined, firma: f }), false);
  assert.equal(verificarFirma({ ...base, id: undefined, timestamp: "1000", firma: f }), false);
});

test("firma: vector de Standard Webhooks calculado a mano con node:crypto", async () => {
  const { createHmac } = await import("node:crypto");
  const esperado = createHmac("sha256", Buffer.from("secreto-falso-solo-para-pruebas")).update("id1.5.{}").digest("base64");
  assert.equal(firmarWebhook(SECRETO, "id1", 5, "{}"), `v1,${esperado}`);
});

test("webhook: 401 con firma inválida, cuerpo alterado, timestamp viejo o sin cabeceras; no toca la mesa", async () => {
  const c = montar();
  const { listo, estado } = await mesaTrio(c);
  const cobro = await listo("Ana");
  const cuerpo = eventoPago(cobro, 203.5);
  assert.equal((await enviar(c, "e1", cuerpo, { secreto: "whsec_" + Buffer.from("malo").toString("base64") })).statusCode, 401);
  assert.equal((await enviar(c, "e2", cuerpo, { cuerpoFirmado: eventoPago(cobro, 1) })).statusCode, 401);
  assert.equal((await enviar(c, "e3", cuerpo, { ts: Math.floor(c.reloj.t / 1000) - 3600 })).statusCode, 401);
  assert.equal((await c.app.inject({ method: "POST", url: "/webhooks/pey", payload: cuerpo, headers: { "content-type": "application/json" } })).statusCode, 401);
  assert.equal((await estado()).cobros[0].estado, "pendiente");
});

test("webhook: sin PEY_WEBHOOK_SECRET responde 503", async () => {
  const app = crearApp(abrirDb(":memory:"), { extensiones: [rutaWebhookPey({ secreto: undefined, log: () => {} })] });
  const r = await app.inject({ method: "POST", url: "/webhooks/pey", payload: "{}", headers: { "content-type": "application/json" } });
  assert.equal(r.statusCode, 503);
});

test("flujo Ana/Beto/Carla con el doble hasta mesa_cerrada, por webhook firmado", async () => {
  const c = montar();
  const { listo, estado } = await mesaTrio(c);
  const ids = { Ana: await listo("Ana"), Beto: await listo("Beto"), Carla: await listo("Carla") };
  assert.deepEqual([...c.puerto.creados.values()].map((p) => p.montoCentavos), [20350, 23650, 14300]);
  assert.match((await api(c, "GET", `/api/mesas/${(await estado()).mesa.id}`)).json.cobros[0].estado, /pendiente/);

  let r = await enviar(c, "wh_1", eventoPago(ids.Ana, 203.5));
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.json(), { ok: true, resultado: "aplicado", mesaCerrada: false });
  r = await enviar(c, "wh_2", eventoPago(ids.Beto, 236.5, { transactionId: "01TY" }));
  assert.equal(r.json().mesaCerrada, false);
  assert.equal((await estado()).faltaCentavos, 14300);
  r = await enviar(c, "wh_3", eventoPago(ids.Carla, 143, { transactionId: "01TZ" }));
  assert.deepEqual(r.json(), { ok: true, resultado: "aplicado", mesaCerrada: true });
  const fin = await estado();
  assert.equal(fin.mesa.estado, "cerrada");
  assert.equal(fin.pagadoCentavos, 58300);
  assert.ok(c.logs.every((l) => !l.includes(SECRETO) && !l.includes("trackingKey")), "los logs no llevan secretos ni cuerpo");
});

test("webhook repetido: 200 y no se cuenta dos veces", async () => {
  const c = montar();
  const { listo, estado } = await mesaTrio(c);
  const cobro = await listo("Ana");
  const cuerpo = eventoPago(cobro, 203.5);
  assert.equal((await enviar(c, "wh_1", cuerpo)).json().resultado, "aplicado");
  const pagadoEn = (await estado()).cobros[0].pagadoEn;
  const dos = await enviar(c, "wh_1", cuerpo);
  assert.equal(dos.statusCode, 200);
  assert.equal(dos.json().resultado, "repetido");
  assert.equal((await enviar(c, "wh_otro", cuerpo)).json().resultado, "repetido", "mismo transactionId con otro webhook-id: ya aplicado");
  assert.equal((await enviar(c, "wh_otro2", eventoPago(cobro, 203.5, { transactionId: "01OTRO" }))).json().resultado, "duplicado", "otro pago al mismo QR");
  assert.equal((await estado()).cobros[0].pagadoEn, pagadoEn);
});

test("webhook con monto distinto: 200 pero no marca pagado ni cierra", async () => {
  const c = montar();
  const { listo, estado } = await mesaTrio(c);
  const cobro = await listo("Ana");
  const r = await enviar(c, "wh_1", eventoPago(cobro, 203.49));
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().resultado, "monto_distinto");
  assert.equal((await estado()).cobros[0].estado, "pendiente");
  assert.equal((await enviar(c, "wh_2", JSON.stringify({ type: "codi.qr.payment_received", metadata: { externalMetadata: { cobroId: cobro } } }))).json().resultado, "sin_monto");
});

test("webhook: ubica el cobro por codiQrId si falta la metadata; evento ajeno y cobro desconocido dan 200", async () => {
  const c = montar();
  const { listo, estado } = await mesaTrio(c);
  const cobro = await listo("Ana");
  const peyId = c.puerto.creados.get(cobro)!.peyId;
  const sin = JSON.stringify({ type: "codi.pn.payment_received", amount: 203.5, codiQrId: peyId });
  assert.equal((await enviar(c, "wh_1", sin)).json().resultado, "aplicado");
  assert.equal((await estado()).cobros[0].estado, "pagado");
  assert.equal((await enviar(c, "wh_2", JSON.stringify({ type: "payment_link.status_updated" }))).json().resultado, "ignorado");
  assert.equal((await enviar(c, "wh_3", eventoPago("no-existe", 1))).json().resultado, "no_encontrado");
  assert.equal((await enviar(c, "wh_4", JSON.stringify({ type: "codi.qr.payment_received", amount: 1 }))).json().resultado, "no_encontrado");
  assert.equal((await enviar(c, "wh_5", "no es json")).statusCode, 400);
});

test("expiración a los 10 min y pago tardío por webhook (R7)", async () => {
  const c = montar();
  const { listo, estado } = await mesaTrio(c);
  const cobro = await listo("Ana");
  const reloj = iniciarRelojExpiracion(c.app.servicio, 3_600_000);
  assert.equal(reloj.tick(), 0);
  c.reloj.t += 10 * 60 * 1000 + 1000;
  assert.equal(reloj.tick(), 1, "el reloj vence el cobro pendiente");
  reloj.detener();
  assert.equal((await estado()).cobros[0].estado, "expirado");
  assert.deepEqual(c.puerto.cancelados, [cobro]);
  const r = await enviar(c, "wh_tarde", eventoPago(cobro, 203.5));
  assert.equal(r.json().resultado, "aplicado", "Pey no avisa vencimientos: un pago tardío se concilia");
  assert.equal((await estado()).cobros[0].estado, "pagado");
});

test("el reloj recupera al arrancar los cobros que vencieron con el servidor apagado", async () => {
  const c = montar();
  const { listo, estado } = await mesaTrio(c);
  await listo("Ana");
  c.reloj.t += 11 * 60 * 1000;
  const reloj = iniciarRelojExpiracion(c.app.servicio, 3_600_000); // el tick inicial corre solo
  reloj.detener();
  assert.equal((await estado()).cobros[0].estado, "expirado");
});

test("doble: /dev/pey/pagar paga y deja claro que es simulado", async () => {
  const logs: string[] = [];
  const puerto = crearPuertoDoble((m) => logs.push(m));
  const app = crearApp(abrirDb(":memory:"), { puerto, panelToken: "t", extensiones: [rutaPagoDoble(puerto)] });
  const c = { app, puerto, reloj: { t: T0 }, logs } as Ctx;
  const { listo, estado } = await mesaTrio(c);
  const cobro = await listo("Ana");
  assert.ok(logs.every((l) => l.startsWith("[PEY DOBLE] SIMULADO")));
  assert.equal((await api(c, "POST", `/dev/pey/pagar/${cobro}`)).json.resultado, "aplicado");
  assert.equal((await estado()).cobros[0].estado, "pagado");
  assert.equal((await api(c, "POST", "/dev/pey/pagar/nada")).status, 404);
});

// ---------- cliente real contra un servidor HTTP falso local (sin red externa) ----------

async function servidorFalso(responder: (req: IncomingMessage, cuerpo: string) => { status: number; json?: unknown; demoraMs?: number }) {
  const vistas: { metodo?: string; url?: string; auth?: string; cuerpo: string }[] = [];
  const srv = createServer((req, res) => {
    let cuerpo = "";
    req.on("data", (d) => (cuerpo += d));
    req.on("end", () => {
      vistas.push({ metodo: req.method, url: req.url, auth: req.headers.authorization, cuerpo });
      const r = responder(req, cuerpo);
      setTimeout(() => {
        res.writeHead(r.status, { "content-type": "application/json" });
        res.end(r.json === undefined ? "" : JSON.stringify(r.json));
      }, r.demoraMs ?? 0);
    });
  });
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  return { url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}`, vistas, cerrar: () => srv.closeAllConnections() ?? srv.close() };
}

const peticion = { cobroId: "cobro1", mesaId: "m1", comensalId: "c1", comensalNombre: "Ana", montoCentavos: 20350, concepto: "Mesa 4 · Ana con un concepto larguísimo que pasa de cuarenta", expiraEn: new Date(T0 + 600_000).toISOString() };

test("cliente real: POST /codi/qr con Bearer, monto, expiration 600 y metadata", async () => {
  const f = await servidorFalso(() => ({ status: 201, json: { id: "IDC123", qrString: "QR-FALSO", qrImage: null } }));
  try {
    const puerto = crearPuertoPey({ medio: "qr", apiKey: API_KEY_FALSA, baseUrl: f.url + "/", reloj: () => new Date(T0) });
    const r = await puerto.crearCobro(peticion);
    assert.deepEqual(r, { peyId: "IDC123", enlace: null, qr: "QR-FALSO", medio: "qr" });
    const v = f.vistas[0]!;
    assert.equal(v.metodo, "POST");
    assert.equal(v.url, "/codi/qr");
    assert.equal(v.auth, `Bearer ${API_KEY_FALSA}`);
    const cuerpo = JSON.parse(v.cuerpo);
    assert.equal(cuerpo.amount, 203.5);
    assert.equal(cuerpo.expiration, 600);
    assert.equal(cuerpo.concept.length, 40);
    assert.deepEqual(cuerpo.metadata, { cobroId: "cobro1", mesaId: "m1", comensalId: "c1" });
    // plazo corto: nunca menos del mínimo documentado (360)
    await puerto.crearCobro({ ...peticion, expiraEn: new Date(T0 + 30_000).toISOString() });
    assert.equal(JSON.parse(f.vistas[1]!.cuerpo).expiration, 360);
    await puerto.cancelarCobro({ cobroId: "cobro1", peyId: "IDC123" }); // local: no llama a Pey
    assert.equal(f.vistas.length, 2);
  } finally {
    f.cerrar();
  }
});

test("cliente real: errores claros sin la credencial", async () => {
  const f = await servidorFalso((req) =>
    req.url === "/codi/qr"
      ? { status: 400, json: { error: { message: "monto inválido", type: "INVALID_AMOUNT", requestId: "req_9" } } }
      : req.url === "/lento"
        ? { status: 200, json: {} }
        : { status: 201, json: { sin: "campos" } },
  );
  try {
    const puerto = crearPuertoPey({ medio: "qr", apiKey: API_KEY_FALSA, baseUrl: f.url });
    const e = await puerto.crearCobro(peticion).catch((x) => x);
    assert.ok(e instanceof ErrorPey);
    assert.equal(e.status, 400);
    assert.equal(e.requestId, "req_9");
    assert.match(e.message, /INVALID_AMOUNT/);
    assert.ok(!e.message.includes(API_KEY_FALSA));

    const sinKey = await crearPuertoPey({ medio: "qr", apiKey: undefined, baseUrl: f.url }).crearCobro(peticion).catch((x) => x);
    assert.match(sinKey.message, /PEY_API_KEY/);

    const lento = await servidorFalso(() => ({ status: 201, json: { id: "x", qrString: "y" }, demoraMs: 300 }));
    try {
      const t = await crearPuertoPey({ medio: "qr", apiKey: API_KEY_FALSA, baseUrl: lento.url, timeoutMs: 50 }).crearCobro(peticion).catch((x) => x);
      assert.match(t.message, /no respondió/);
      assert.ok(!t.message.includes(API_KEY_FALSA));
    } finally {
      lento.cerrar();
    }
    const raro = await crearPuertoPey({ medio: "qr", apiKey: API_KEY_FALSA, baseUrl: f.url + "/x" }).crearCobro(peticion).catch((x) => x);
    assert.ok(raro instanceof ErrorPey);
  } finally {
    f.cerrar();
  }
});

test("cliente real: consulta de estatus de un QR (respaldo) y montos a centavos", async () => {
  const f = await servidorFalso(() => ({ status: 200, json: { items: [{ id: "01A", status: "PAID", amount: 203.5, datePaid: 1_800_000_000 }, { id: "01B", status: "PENDING", amount: 1.1 }, { raro: true }], nextToken: null } }));
  try {
    const { cliente } = crearPuertoPey({ medio: "qr", apiKey: API_KEY_FALSA, baseUrl: f.url });
    const t = await cliente.consultarQr("ID/C 1");
    assert.equal(f.vistas[0]!.url, "/transaction/codi/qr/ID%2FC%201");
    assert.deepEqual(t, [
      { id: "01A", estado: "PAID", montoCentavos: 20350, pagadoEn: 1_800_000_000, rastreo: null, banco: null, metodo: null },
      { id: "01B", estado: "PENDING", montoCentavos: 110, pagadoEn: null, rastreo: null, banco: null, metodo: null },
    ]);
    assert.equal(mxnACentavos(0.07 * 3), 21);
  } finally {
    f.cerrar();
  }
});

// ---------- modo y arranque ----------

test("PEY_MODO: real por omisión; el doble no se permite en producción", () => {
  assert.equal(resolverModoPey({}), "real");
  assert.equal(resolverModoPey({ PEY_MODO: "doble" }), "doble");
  assert.equal(resolverModoPey({ NODE_ENV: "production", PEY_MODO: "real" }), "real");
  assert.throws(() => resolverModoPey({ NODE_ENV: "production", PEY_MODO: "doble" }), /producción/);
  assert.throws(() => resolverModoPey({ PEY_MODO: "otro" }), /inválido/);
  assert.throws(() => resolverModoPey({ PEY_MODO: "doble", PEY_API_KEY: "KEY-FALSA-NO-ES-REAL" }), /credenciales/);
  assert.throws(() => resolverModoPey({ PEY_MODO: "doble", PEY_WEBHOOK_SECRET: "secreto-falso" }), /credenciales/);
  assert.equal(resolverModoPey({ PEY_MODO: "real", PEY_API_KEY: "KEY-FALSA-NO-ES-REAL" }), "real");
  const real = configurarPey({ PEY_API_KEY: API_KEY_FALSA, PEY_WEBHOOK_SECRET: SECRETO, MESA_URL_PUBLICA: "https://mesa.invalid" });
  assert.equal(real.modo, "real");
  assert.equal(real.advertencias.length, 0);
  assert.equal(real.extensiones.length, 1, "en modo real no hay ruta de pago simulado");
  const doble = configurarPey({ PEY_MODO: "doble" });
  assert.ok(doble.advertencias.some((a) => a.includes("SIMULADOS")));
  assert.equal(doble.extensiones.length, 2);
});

test("el servidor se niega a arrancar en producción con el doble", () => {
  const r = spawnSync(process.execPath, ["src/servidor.ts"], {
    env: { PATH: process.env.PATH, NODE_ENV: "production", PEY_MODO: "doble", DB_PATH: ":memory:", PORT: "0", SEMBRAR_PRUEBA: "0", PANEL_TOKEN: "k3J9xQ2mZp7LwV4tR8nB5cYd", RESTAURANTE_TOKEN: "Hs6Fa1Ge0Uo8Ni3Xj9Tr2Wb7" },
    encoding: "utf8",
    timeout: 20_000,
  });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /PEY_MODO debe ser real en producción/);
});

test("el servidor se niega a arrancar en producción sin tokens o con tokens débiles, y no imprime el valor", () => {
  const r = spawnSync(process.execPath, ["src/servidor.ts"], {
    env: { PATH: process.env.PATH, NODE_ENV: "production", PEY_MODO: "real", DB_PATH: ":memory:", PORT: "0", SEMBRAR_PRUEBA: "0", PANEL_TOKEN: "corto-secreto" },
    encoding: "utf8",
    timeout: 20_000,
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /PANEL_TOKEN tiene menos de 24 caracteres/);
  assert.match(r.stderr, /RESTAURANTE_TOKEN no está definido/);
  assert.doesNotMatch(r.stderr + r.stdout, /corto-secreto/);
});
