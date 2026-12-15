// Aviso al POS configurable desde el panel (#44): contrato mesa.pos.v1, API key en cabecera, AES-256-GCM, ML-DSA-65 y TLS X25519MLKEM768.
// Solo servidores falsos locales y valores falsos; los certificados de prueba se crean en un directorio temporal (nunca en el repo).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createPublicKey, randomBytes, verify } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer as servidorHttp, type IncomingHttpHeaders } from "node:http";
import { createServer as servidorHttps } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { abrirDb } from "../db.ts";
import { crearApp, type OpcionesApp } from "../pruebas-comensal.ts";
import { cifrar, descifrar, ErrorCifrado, leerLlaveMaestra } from "../seguridad/cifrado.ts";
import { firmarMensaje, generarParDeLlaves, huella, mensajeEntrada } from "../seguridad/firmas.ts";
import { enviarEvento, redLocalDeEntorno, urlWebhookValida } from "./webhook.ts";

const RT = "token-restaurante";
const PT = "token-mesero";
const rest = { "x-restaurante-token": RT };
const mesero = { "x-panel-token": PT };
const AHORA = Date.parse("2026-12-15T18:00:00.000Z");
const API_KEY_POS = "pos-key-FALSA-1234567890";
const maestra = () => leerLlaveMaestra(randomBytes(32).toString("base64")).llave!;

function montar(extra: Partial<NonNullable<OpcionesApp["restaurante"]>> = {}, llave: boolean = true) {
  const db = abrirDb(":memory:");
  const app = crearApp(db, {
    panelToken: PT, reloj: () => new Date(AHORA),
    restaurante: { token: RT, llaveMaestra: llave ? maestra() : null, envio: { permitirHttpLocal: true, esperasMs: [5, 5] }, ...extra },
  });
  const j = async (metodo: string, url: string, payload?: unknown, headers: Record<string, string> = rest) => {
    const r = await app.inject({ method: metodo as "GET", url, payload: payload as object | undefined, headers });
    return { status: r.statusCode, json: r.body ? r.json() : null, texto: r.body };
  };
  return { db, app, j };
}

type Recibido = { cabeceras: IncomingHttpHeaders; cuerpo: string };
async function servidorFalso(responder: () => number, tls?: { key: string; cert: string; ecdhCurve?: string }) {
  const recibidos: Recibido[] = [];
  const f = (req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) => {
    let cuerpo = "";
    req.on("data", (c) => (cuerpo += c));
    req.on("end", () => { recibidos.push({ cabeceras: req.headers, cuerpo }); res.writeHead(responder()).end(); });
  };
  const srv = tls ? servidorHttps({ key: tls.key, cert: tls.cert, ecdhCurve: tls.ecdhCurve, minVersion: "TLSv1.3" }, f) : servidorHttp(f);
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  const { port } = srv.address() as { port: number };
  return { recibidos, url: `${tls ? "https" : "http"}://127.0.0.1:${port}/pos`, cerrar: () => new Promise<void>((ok) => srv.close(() => ok())) };
}
const esperar = async (cond: () => boolean) => { for (let i = 0; i < 300 && !cond(); i++) await new Promise((r) => setTimeout(r, 10)); };

/** Mesa con un platillo del POS (idExterno) pedido dos veces y uno libre; una persona; cierre tradicional. */
async function cerrarMesa(c: ReturnType<typeof montar>, nombre = "Mesa 9") {
  await c.j("POST", "/api/pos/v1/menu", { platillos: [{ nombre: "Tacos", precio: "85.00", idExterno: "odoo-42", categoria: "Platos" }] });
  const menuId = (await c.j("GET", "/api/restaurante/menu")).json.platillos[0].id;
  const m = await c.j("POST", "/api/mesas", { nombre, articulos: [{ menuId }, { menuId }, { nombre: "Agua", montoCentavos: 3000 }] }, mesero);
  const id = m.json.mesa.id;
  await c.j("POST", `/api/mesas/${id}/comensales`, { nombre: "Ana Pérez" }, {});
  const cierre = await c.j("POST", `/api/mesas/${id}/pagada-tradicional`, { metodo: "efectivo" }, mesero);
  return { id, cierre };
}
const configurar = (c: ReturnType<typeof montar>, url: string, extra: Record<string, unknown> = {}) =>
  c.j("PUT", "/api/restaurante/pos", { activo: true, url, apiKey: API_KEY_POS, ...extra });

// ----- validador mínimo del subconjunto de JSON Schema que usa docs/contrato-pos.schema.json -----
type Esquema = { type?: string | string[]; const?: unknown; enum?: unknown[]; required?: string[]; properties?: Record<string, Esquema>; additionalProperties?: boolean; items?: Esquema; minimum?: number; minLength?: number; maxLength?: number; pattern?: string };
function validar(v: unknown, e: Esquema, ruta = "$"): string[] {
  const err: string[] = [];
  const tipo = (t: string) => t === "null" ? v === null : t === "integer" ? Number.isInteger(v) : t === "array" ? Array.isArray(v) : t === "object" ? typeof v === "object" && v !== null && !Array.isArray(v) : typeof v === t;
  if (e.type && ![e.type].flat().some(tipo)) return [`${ruta}: tipo ${JSON.stringify(e.type)}`];
  if ("const" in e && v !== e.const) err.push(`${ruta}: const`);
  if (e.enum && !e.enum.includes(v)) err.push(`${ruta}: enum`);
  if (typeof v === "number" && e.minimum !== undefined && v < e.minimum) err.push(`${ruta}: mínimo`);
  if (typeof v === "string") {
    if (e.minLength !== undefined && v.length < e.minLength) err.push(`${ruta}: muy corto`);
    if (e.maxLength !== undefined && v.length > e.maxLength) err.push(`${ruta}: muy largo`);
    if (e.pattern && !new RegExp(e.pattern).test(v)) err.push(`${ruta}: patrón`);
  }
  if (Array.isArray(v) && e.items) v.forEach((x, i) => err.push(...validar(x, e.items!, `${ruta}[${i}]`)));
  if (typeof v === "object" && v !== null && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    for (const r of e.required ?? []) if (!(r in o)) err.push(`${ruta}.${r}: falta`);
    for (const [k, x] of Object.entries(o)) {
      if (e.properties?.[k]) err.push(...validar(x, e.properties[k]!, `${ruta}.${k}`));
      else if (e.additionalProperties === false) err.push(`${ruta}.${k}: no permitido`);
    }
  }
  return err;
}
const esquema = JSON.parse(readFileSync(new URL("../../docs/contrato-pos.schema.json", import.meta.url), "utf8")) as Esquema;

// ---------- contrato ----------

test("contrato: el aviso cumple el schema, separa las propinas y agrupa líneas iguales con su idExterno", async () => {
  const srv = await servidorFalso(() => 200);
  try {
    const c = montar();
    assert.equal((await configurar(c, srv.url)).status, 200);
    const { id, cierre } = await cerrarMesa(c);
    assert.equal(cierre.status, 200);
    await esperar(() => srv.recibidos.length >= 1);
    const ev = JSON.parse(srv.recibidos[0]!.cuerpo);
    assert.deepEqual(validar(ev, esquema), []);
    assert.equal(ev.version, "mesa.pos.v1");
    assert.deepEqual(ev.lineas.map((l: { platillo: string; idExterno: string | null; cantidad: number; precioUnitarioCentavos: number; importeCentavos: number }) => [l.platillo, l.idExterno, l.cantidad, l.precioUnitarioCentavos, l.importeCentavos]),
      [["Tacos", "odoo-42", 2, 8500, 17000], ["Agua", null, 1, 3000, 3000]]);
    assert.equal(ev.subtotalCentavos, 20000);
    assert.deepEqual(ev.propinas, { incluidas: true, montoCentavos: 2000 }); // propina aparte, no como línea
    assert.ok(!ev.lineas.some((l: { platillo: string }) => /propina/i.test(l.platillo)));
    assert.equal(ev.totalCentavos, 22000);
    assert.equal(ev.moneda, "MXN");
    assert.deepEqual(ev.pagos, [{ medio: "efectivo", montoCentavos: 22000, referenciaPey: null, claveRastreo: null }]);
    assert.equal(ev.pagos.reduce((t: number, p: { montoCentavos: number }) => t + p.montoCentavos, 0), ev.totalCentavos);
    assert.equal(ev.folio, id);
    assert.equal(ev.personas, 1);
    assert.equal(ev.comensales, undefined); // sin nombres de comensales por omisión
    assert.ok(!srv.recibidos[0]!.cuerpo.includes("Ana"));
  } finally {
    await srv.cerrar();
  }
});

test("contrato: mesa por número (por omisión) o por nombre, y propinas apagadas", async () => {
  for (const [ident, esperado] of [["numero", "9"], ["nombre", "Mesa 9"]] as const) {
    const srv = await servidorFalso(() => 200);
    try {
      const c = montar();
      await configurar(c, srv.url, { identificadorMesa: ident });
      await cerrarMesa(c);
      await esperar(() => srv.recibidos.length >= 1);
      const ev = JSON.parse(srv.recibidos[0]!.cuerpo);
      assert.deepEqual(ev.mesa, { numero: 9, nombre: "Mesa 9", identificador: esperado });
    } finally {
      await srv.cerrar();
    }
  }
  const srv = await servidorFalso(() => 200);
  try {
    const c = montar();
    await configurar(c, srv.url, { incluirPropinas: false, incluirNombres: true });
    await cerrarMesa(c, "Terraza");
    await esperar(() => srv.recibidos.length >= 1);
    const ev = JSON.parse(srv.recibidos[0]!.cuerpo);
    assert.deepEqual(validar(ev, esquema), []);
    assert.deepEqual(ev.mesa, { numero: null, nombre: "Terraza", identificador: "Terraza" }); // sin número se usa el nombre
    assert.deepEqual(ev.propinas, { incluidas: false, montoCentavos: 0 });
    assert.equal(ev.totalCentavos, 20000);
    assert.equal(ev.pagos[0].montoCentavos, 20000); // los pagos suman el total sin propinas
    assert.deepEqual(ev.comensales, [{ nombre: "Ana Pérez" }]);
  } finally {
    await srv.cerrar();
  }
});

test("el schema rechaza un evento con campos de más o montos con decimales", () => {
  const ok = { version: "mesa.pos.v1", evento: "mesa.cerrada", id: "evt_1", fecha: "2026-12-15T18:00:00.000Z", restaurante: { nombre: "" }, mesa: { numero: 1, nombre: "Mesa 1", identificador: "1" }, personas: 1, lineas: [], subtotalCentavos: 0, propinas: { incluidas: true, montoCentavos: 0 }, totalCentavos: 0, moneda: "MXN", pagos: [], folio: "f" };
  assert.deepEqual(validar(ok, esquema), []);
  assert.notDeepEqual(validar({ ...ok, celular: "5512345678" }, esquema), []);
  assert.notDeepEqual(validar({ ...ok, totalCentavos: 10.5 }, esquema), []);
  assert.notDeepEqual(validar({ ...ok, moneda: "pesos" }, esquema), []);
});

// ---------- API key en cabecera, nunca en el cuerpo ni en logs ----------

test("la API key del POS viaja en Authorization: Bearer, no en el cuerpo, y nunca sale por el API ni por logs", async () => {
  const srv = await servidorFalso(() => 200);
  const logs: string[] = [];
  const original = console.error;
  console.error = (...a: unknown[]) => { logs.push(a.join(" ")); };
  try {
    const c = montar();
    const put = await configurar(c, srv.url);
    assert.equal(put.status, 200);
    assert.deepEqual(put.json.apiKey, { configurada: true, ultimos4: "7890" });
    assert.ok(!put.texto.includes(API_KEY_POS));
    assert.ok(!(await c.j("GET", "/api/restaurante/pos")).texto.includes(API_KEY_POS));
    assert.ok(!(await c.j("GET", "/api/restaurante/pey")).texto.includes(API_KEY_POS));
    await cerrarMesa(c);
    await esperar(() => srv.recibidos.length >= 1);
    const r = srv.recibidos[0]!;
    assert.equal(r.cabeceras.authorization, `Bearer ${API_KEY_POS}`);
    assert.ok(!r.cuerpo.includes(API_KEY_POS));
    assert.ok(!r.cuerpo.toLowerCase().includes("apikey"));
    // En la base solo está cifrada.
    const fila = c.db.prepare("SELECT api_key_cifrada AS k FROM pos_config").get() as { k: string };
    assert.ok(!fila.k.includes(API_KEY_POS) && fila.k.startsWith("1."));
    // "Reemplazar": una API key nueva cambia los últimos 4 y la anterior deja de usarse.
    const nueva = await c.j("PUT", "/api/restaurante/pos", { apiKey: "otra-key-FALSA-wxyz" });
    assert.equal(nueva.json.apiKey.ultimos4, "wxyz");
    // Un fallo del POS no escribe la key en los logs.
    await servidorFalso(() => 200).then((s) => s.cerrar());
    await c.j("PUT", "/api/restaurante/pos", { url: "http://127.0.0.1:1/pos" });
    const p = await c.j("POST", "/api/restaurante/pos/prueba");
    assert.equal(p.json.ok, false);
    assert.ok(![...logs, p.texto].some((l) => l.includes(API_KEY_POS) || l.includes("otra-key-FALSA")));
  } finally {
    console.error = original;
    await srv.cerrar();
  }
});

// ---------- AES-256-GCM ----------

test("AES-256-GCM: ida y vuelta, IV distinto en cada cifrado, tag o AAD alterados fallan, llave inválida", () => {
  const m = maestra();
  const a = cifrar(m, "dato:1", "secreto-falso");
  const b = cifrar(m, "dato:1", "secreto-falso");
  assert.notEqual(a, b); // IV aleatorio
  const [v, iv, ct, tag] = a.split(".") as [string, string, string, string];
  assert.equal(v, "1");
  assert.equal(Buffer.from(iv, "base64url").length, 12);
  assert.equal(Buffer.from(tag, "base64url").length, 16);
  assert.notEqual(iv, b.split(".")[1]);
  assert.equal(descifrar(m, "dato:1", a).toString(), "secreto-falso");
  assert.ok(!a.includes("secreto-falso"));
  const mal = Buffer.from(tag, "base64url");
  mal[0] = mal[0]! ^ 1;
  assert.throws(() => descifrar(m, "dato:1", [v, iv, ct, mal.toString("base64url")].join(".")), (e: unknown) => e instanceof ErrorCifrado && e.codigo === "descifrado_fallido");
  assert.throws(() => descifrar(m, "dato:2", a), /descifrar/); // el id del dato es AAD: no se puede mover a otra fila
  assert.throws(() => descifrar(maestra(), "dato:1", a), /descifrar/);
  assert.throws(() => descifrar(m, "dato:1", "basura"), (e: unknown) => e instanceof ErrorCifrado && e.codigo === "dato_invalido");
  assert.throws(() => cifrar(null, "x", "y"), (e: unknown) => e instanceof ErrorCifrado && e.codigo === "sin_llave_maestra");
  assert.equal(leerLlaveMaestra(undefined).llave, null);
  assert.equal(leerLlaveMaestra(randomBytes(16).toString("base64")).llave, null);
  assert.ok(leerLlaveMaestra(randomBytes(32).toString("base64")).llave);
  assert.ok(!(leerLlaveMaestra("no-es-base64-válido!").motivo ?? "").includes("no-es-base64"));
});

test("sin MESA_LLAVE_MAESTRA: el servidor funciona, el panel no guarda secretos, el aviso está apagado y los cobros siguen", async () => {
  const srv = await servidorFalso(() => 200);
  try {
    const c = montar({}, false);
    const g = await c.j("GET", "/api/restaurante/pos");
    assert.equal(g.status, 200);
    assert.deepEqual(g.json.secretos, { puedeGuardar: false, motivo: "Falta configurar la llave maestra: corre npm run configurar." });
    assert.equal(g.json.llaveMesa, null);
    const sinSecreto = await c.j("PUT", "/api/restaurante/pos", { url: srv.url, apiKey: API_KEY_POS });
    assert.equal(sinSecreto.status, 409);
    assert.equal(sinSecreto.json.codigo, "sin_llave_maestra");
    assert.equal(c.db.prepare("SELECT COUNT(*) AS n FROM pos_config").get()!.n, 0); // no se guardó nada
    assert.equal((await c.j("PUT", "/api/restaurante/pos", { activo: true, url: srv.url })).status, 409);
    assert.equal((await c.j("PUT", "/api/restaurante/pos", { url: srv.url, identificadorMesa: "nombre" })).status, 200); // lo que no es secreto sí se guarda
    assert.equal((await c.j("POST", "/api/restaurante/pos/prueba")).status, 409);
    const { cierre } = await cerrarMesa(c);
    assert.equal(cierre.status, 200);
    assert.equal(cierre.json.mesaCerrada, true);
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(srv.recibidos.length, 0);
    assert.equal((await c.j("GET", "/api/restaurante/pey")).json.webhookPos.configurado, false);
  } finally {
    await srv.cerrar();
  }
});

// ---------- ML-DSA-65 ----------

test("la llave ML-DSA-65 de Mesa se genera una vez, se guarda cifrada y firma cada aviso (válida y alterada)", async () => {
  const srv = await servidorFalso(() => 200);
  try {
    const c = montar();
    const g1 = (await c.j("GET", "/api/restaurante/pos")).json.llaveMesa;
    const g2 = (await c.j("GET", "/api/restaurante/pos")).json.llaveMesa;
    assert.deepEqual(g1, g2); // la misma llave, no una nueva por visita
    assert.equal(g1.algoritmo, "ML-DSA-65");
    const publica = createPublicKey(g1.publicaPem);
    assert.equal(publica.asymmetricKeyType, "ml-dsa-65");
    assert.equal(huella(publica), g1.huella);
    const guardada = c.db.prepare("SELECT privada_cifrada AS p FROM llaves_mesa").get() as { p: string };
    assert.ok(!guardada.p.includes("PRIVATE") && guardada.p.startsWith("1."));
    assert.ok(!(await c.j("GET", "/api/restaurante/pos")).texto.includes("PRIVATE"));

    await configurar(c, srv.url);
    await cerrarMesa(c);
    await esperar(() => srv.recibidos.length >= 1);
    const r = srv.recibidos[0]!;
    const h = r.cabeceras;
    assert.equal(h["mesa-llave"], g1.huella);
    assert.equal(h["mesa-algoritmo"], "ML-DSA-65");
    assert.equal(h["mesa-timestamp"], String(AHORA / 1000));
    const firma = Buffer.from(String(h["mesa-firma"]), "base64");
    assert.equal(firma.length, 3309); // ML-DSA-65
    const mensaje = `${h["mesa-evento-id"]}.${h["mesa-timestamp"]}.${r.cuerpo}`;
    assert.equal(verify(null, Buffer.from(mensaje), publica, firma), true);
    assert.equal(verify(null, Buffer.from(mensaje.replace("22000", "22001")), publica, firma), false); // cuerpo alterado
    assert.equal(verify(null, Buffer.from(`otro.${h["mesa-timestamp"]}.${r.cuerpo}`), publica, firma), false); // id alterado
    const mala = Buffer.from(firma);
    mala[10] = mala[10]! ^ 1;
    assert.equal(verify(null, Buffer.from(mensaje), publica, mala), false);
    assert.equal(h["x-mesa-firma"], undefined); // HMAC solo si el restaurante lo pidió
    // HMAC opcional de compatibilidad.
    await c.j("PUT", "/api/restaurante/pos", { hmacSecreto: "hmac-FALSO-12345" });
    await cerrarMesa(c, "Mesa 10");
    await esperar(() => srv.recibidos.length >= 2);
    assert.match(String(srv.recibidos[1]!.cabeceras["x-mesa-firma"]), /^sha256=[0-9a-f]{64}$/);
    assert.ok(srv.recibidos[1]!.cabeceras["mesa-firma"]); // sigue firmando con ML-DSA
  } finally {
    await srv.cerrar();
  }
});

test("la llave de Mesa persiste: otra instancia con la misma llave maestra y la misma base usa la misma llave", () => {
  const m = maestra();
  const db = abrirDb(":memory:");
  const app1 = crearApp(db, { restaurante: { token: RT, llaveMaestra: m } });
  const app2 = crearApp(db, { restaurante: { token: RT, llaveMaestra: m } });
  const pedir = (a: typeof app1) => a.inject({ method: "GET", url: "/api/restaurante/pos", headers: rest }).then((r) => r.json().llaveMesa.huella);
  return Promise.all([pedir(app1), pedir(app2)]).then(([a, b]) => assert.equal(a, b));
});

// ---------- reintentos y prueba ----------

test("reintentos: dos 500 y un 200; el cierre de la mesa no espera al POS", async () => {
  let intentos = 0;
  const srv = await servidorFalso(() => (++intentos < 3 ? 500 : 200));
  try {
    const c = montar();
    await configurar(c, srv.url);
    const { id, cierre } = await cerrarMesa(c);
    assert.equal(cierre.status, 200);
    assert.equal(srv.recibidos.length <= 1, true); // la respuesta del cierre no esperó los reintentos
    await esperar(() => srv.recibidos.length >= 3);
    assert.equal(srv.recibidos.length, 3);
    assert.equal(new Set(srv.recibidos.map((r) => r.cabeceras["mesa-evento-id"])).size, 1); // mismo id: el POS es idempotente
    assert.equal((await c.j("GET", `/api/mesas/${id}`, undefined, {})).json.mesa.estado, "cerrada");
  } finally {
    await srv.cerrar();
  }
});

test("aviso de prueba: evento de ejemplo marcado, resultado con código HTTP y tiempo; con el POS caído devuelve el error sin lanzar", async () => {
  const srv = await servidorFalso(() => 204);
  try {
    const c = montar();
    assert.equal((await c.j("POST", "/api/restaurante/pos/prueba")).status, 400); // sin URL guardada
    await configurar(c, srv.url, { activo: false });
    const p = await c.j("POST", "/api/restaurante/pos/prueba");
    assert.equal(p.status, 200);
    assert.equal(p.json.ok, true);
    assert.equal(p.json.status, 204);
    assert.equal(typeof p.json.ms, "number");
    assert.equal(p.json.tls, null); // http a localhost en pruebas: sin TLS
    const ev = JSON.parse(srv.recibidos[0]!.cuerpo);
    assert.equal(ev.prueba, true);
    assert.deepEqual(validar(ev, esquema), []);
    assert.equal(srv.recibidos.length, 1);
  } finally {
    await srv.cerrar();
  }
  const c2 = montar();
  await c2.j("PUT", "/api/restaurante/pos", { url: "http://127.0.0.1:1/pos" });
  const caido = await c2.j("POST", "/api/restaurante/pos/prueba");
  assert.equal(caido.status, 200);
  assert.equal(caido.json.ok, false);
  assert.equal(caido.json.status, null);
  assert.match(caido.json.error, /ECONNREFUSED/);
});

test("validación de la configuración: URL https y pública, llave del POS ML-DSA-65, valores", async () => {
  const c = montar({ envio: {} }); // sin permitirHttpLocal: reglas de producción
  const put = (b: unknown) => c.j("PUT", "/api/restaurante/pos", b);
  assert.equal((await put({ url: "http://pos.example.com/x" })).status, 400);
  assert.equal((await put({ url: "https://127.0.0.1/x" })).status, 400);
  assert.equal((await put({ url: "https://169.254.169.254/x" })).status, 400);
  assert.equal((await put({ url: "https://user:pass@pos.example.com/x" })).status, 400);
  assert.equal((await put({ activo: true })).status, 400); // activar sin URL
  assert.equal((await put({ identificadorMesa: "otro" })).status, 400);
  assert.equal((await put({ apiKey: "corta" })).status, 400);
  assert.equal((await put({ apiKey: "con espacios dentro" })).status, 400);
  assert.equal((await put({ llavePosPublica: "no es pem" })).status, 400);
  assert.equal((await put({ llavePosPublica: generarParDeLlaves().privadaPem })).status, 400);
  assert.equal((await c.j("PUT", "/api/restaurante/pos", { url: "https://pos.example.com/x" }, {})).status, 401);
  const ok = await put({ activo: true, url: "https://pos.example.com/x", apiKey: API_KEY_POS, llavePosPublica: generarParDeLlaves().publicaPem });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.activo, true);
  assert.equal(ok.json.host, "pos.example.com");
  assert.equal(typeof ok.json.llavePos.huella, "string");
  assert.equal((await put({ apiKey: null })).json.apiKey.configurada, false);
});

// ---------- entrada del POS firmada con ML-DSA-65 ----------

test("el POS puede entrar con una firma ML-DSA-65 de su llave registrada; token, firma alterada, repetida o vieja se rechazan", async () => {
  const par = generarParDeLlaves();
  const c = montar();
  await c.j("PUT", "/api/restaurante/pos", { llavePosPublica: par.publicaPem });
  const cuerpo = JSON.stringify({ platillos: [{ nombre: "Sopa", precio: "50.00", idExterno: "x1" }] });
  const pedir = (marca: number, firmaDe: string, body = cuerpo, url = "/api/pos/v1/menu", extra: Record<string, string> = {}) =>
    c.app.inject({
      method: "POST", url, payload: body,
      headers: { "content-type": "application/json", "pos-timestamp": String(marca), "pos-firma": firmarMensaje(par.privadaPem, mensajeEntrada(String(marca), "POST", url, firmaDe)), "pos-llave": huella(par.publicaPem), ...extra },
    });
  const marca = AHORA / 1000;
  const ok = await pedir(marca, cuerpo);
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.json().creados, 1);
  assert.equal((await pedir(marca, cuerpo)).statusCode, 401); // la misma firma no se acepta dos veces
  assert.equal((await pedir(marca + 1, cuerpo.replace("50.00", "1.00"), cuerpo)).statusCode, 401); // firma de otro cuerpo
  assert.equal((await pedir(marca - 301, cuerpo)).statusCode, 401); // fuera de la ventana de 5 minutos
  assert.equal((await pedir(marca + 2, cuerpo, cuerpo, "/api/pos/v1/menu", { "pos-llave": "0".repeat(64) })).statusCode, 401);
  const otra = generarParDeLlaves();
  const ajena = await c.app.inject({
    method: "POST", url: "/api/pos/v1/menu", payload: cuerpo,
    headers: { "content-type": "application/json", "pos-timestamp": String(marca + 3), "pos-firma": firmarMensaje(otra.privadaPem, mensajeEntrada(String(marca + 3), "POST", "/api/pos/v1/menu", cuerpo)) },
  });
  assert.equal(ajena.statusCode, 401);
  // Lectura firmada (GET con query) y el token sigue valiendo.
  const url = "/api/pos/v1/mesas?estado=cerrada";
  const lectura = await c.app.inject({ method: "GET", url, headers: { "pos-timestamp": String(marca + 4), "pos-firma": firmarMensaje(par.privadaPem, mensajeEntrada(String(marca + 4), "GET", url, "")) } });
  assert.equal(lectura.statusCode, 200);
  assert.equal((await c.j("GET", "/api/pos/v1/mesas")).status, 200);
  assert.equal((await c.j("GET", "/api/pos/v1/mesas", undefined, {})).status, 401);
  // Las rutas del panel no aceptan firma del POS, solo el token.
  const panel = await c.app.inject({ method: "GET", url: "/api/restaurante/resumen", headers: { "pos-timestamp": String(marca), "pos-firma": "x" } });
  assert.equal(panel.statusCode, 401);
  // Sin llave del POS registrada, ninguna firma entra.
  const sin = montar();
  assert.equal((await sin.app.inject({ method: "GET", url, headers: { "pos-timestamp": String(marca), "pos-firma": "x" } })).statusCode, 401);
});

// ---------- migración v7 → v8 ----------

test("migración v7 → v8 sobre una copia de una base v7 con datos: no pierde nada y deja la conexión vacía", () => {
  const dir = mkdtempSync(join(tmpdir(), "mesa-mig8-"));
  try {
    const origen = join(dir, "v7.db");
    const v7 = abrirDb(origen);
    v7.exec("INSERT INTO menu (id, nombre, precio_centavos, creado_en, id_externo) VALUES ('p1','Sopa',5000,'x','odoo-1')");
    v7.exec("INSERT INTO mesas (id, nombre, estado, creada_en) VALUES ('m1','Mesa 1','pagando','2026-12-14T00:00:00Z')");
    v7.exec("INSERT INTO articulos (id, mesa_id, nombre, monto_centavos, orden, menu_id) VALUES ('a1','m1','Sopa',5000,1,'p1')");
    v7.exec("INSERT INTO comensales (id, mesa_id, nombre, orden, creado_en) VALUES ('c1','m1','Ana',1,'2026-12-14T00:00:00Z')");
    v7.exec("INSERT INTO cobros (id, mesa_id, comensal_id, monto_centavos, consumo_centavos, propina_centavos, partes_json, estado, creado_en) VALUES ('k1','m1','c1',5500,5000,500,'[]','pagado','2026-12-14T00:00:00Z')");
    v7.exec("DROP TABLE pos_config; DROP TABLE llaves_mesa; DROP TABLE marca_guardada; PRAGMA user_version = 7;"); // así era la base antes de v8
    v7.close();
    const copia = join(dir, "copia.db");
    const o = new DatabaseSync(origen);
    o.exec(`VACUUM INTO '${copia}'`);
    o.close();
    const db = abrirDb(copia);
    assert.equal((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 12);
    assert.deepEqual({ ...(db.prepare("SELECT nombre, id_externo AS ext, moneda FROM menu").get() as object) }, { nombre: "Sopa", ext: "odoo-1", moneda: "MXN" });
    assert.deepEqual({ ...(db.prepare("SELECT monto_centavos AS m, menu_id AS menu FROM articulos").get() as object) }, { m: 5000, menu: "p1" });
    assert.equal((db.prepare("SELECT COUNT(*) AS n FROM cobros").get() as { n: number }).n, 1);
    assert.equal((db.prepare("SELECT COUNT(*) AS n FROM pos_config").get() as { n: number }).n, 0);
    assert.equal((db.prepare("SELECT COUNT(*) AS n FROM llaves_mesa").get() as { n: number }).n, 0);
    db.close();
    assert.equal((abrirDb(copia).prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 12); // reabrir no migra otra vez
    assert.equal((new DatabaseSync(origen).prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 7); // el original quedó igual
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---------- TLS: X25519MLKEM768 ----------

function certificadoDePrueba() {
  const dir = mkdtempSync(join(process.env.KIROCREW_SCRATCH ?? tmpdir(), "mesa-tls-"));
  try {
    execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-keyout", join(dir, "k.pem"), "-out", join(dir, "c.pem"),
      "-days", "2", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1"], { stdio: "ignore" });
    return { key: readFileSync(join(dir, "k.pem"), "utf8"), cert: readFileSync(join(dir, "c.pem"), "utf8") };
  } catch {
    return null;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const cert = certificadoDePrueba();

test("TLS: con un POS que soporta X25519MLKEM768 se negocia ese grupo; con uno que no, cae a X25519", { skip: cert === null ? "falta openssl" : false }, async () => {
  for (const [curva, esperado] of [["X25519MLKEM768:X25519", "X25519MLKEM768"], ["X25519", "X25519"]] as const) {
    const srv = await servidorFalso(() => 200, { ...cert!, ecdhCurve: curva });
    try {
      const c = montar({ envio: { permitirHttpLocal: true, esperasMs: [], ca: cert!.cert } });
      await configurar(c, srv.url, { activo: false });
      const p = await c.j("POST", "/api/restaurante/pos/prueba");
      assert.equal(p.json.ok, true, p.texto);
      assert.deepEqual(p.json.tls, { protocolo: "TLSv1.3", grupo: esperado });
      assert.equal(srv.recibidos.length, 1);
    } finally {
      await srv.cerrar();
    }
  }
});

test("TLS: un POS que solo habla TLS 1.2 se rechaza (mínimo 1.3) y el error se reporta", { skip: cert === null ? "falta openssl" : false }, async () => {
  const srv = servidorHttps({ key: cert!.key, cert: cert!.cert, maxVersion: "TLSv1.2" }, (_q, r) => r.end());
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  try {
    const url = new URL(`https://127.0.0.1:${(srv.address() as { port: number }).port}/pos`);
    const r = await enviarEvento({ url, apiKey: null, hmac: "x", llave: null, opciones: { ca: cert!.cert } }, { id: "evt_1" } as never, AHORA);
    assert.equal(r.ok, false);
    assert.equal(r.status, null);
  } finally {
    await new Promise<void>((ok) => srv.close(() => ok()));
  }
});

test("POS_PERMITIR_RED_LOCAL: solo con =1 y fuera de producción; en producción se ignora con aviso", () => {
  assert.deepEqual(redLocalDeEntorno({}), { permitida: false, aviso: null });
  assert.deepEqual(redLocalDeEntorno({ POS_PERMITIR_RED_LOCAL: "true" }), { permitida: false, aviso: null });
  const dev = redLocalDeEntorno({ POS_PERMITIR_RED_LOCAL: "1" });
  assert.equal(dev.permitida, true);
  assert.match(dev.aviso!, /Solo para desarrollo/);
  const prod = redLocalDeEntorno({ POS_PERMITIR_RED_LOCAL: "1", NODE_ENV: "production" });
  assert.equal(prod.permitida, false);
  assert.match(prod.aviso!, /se ignora con NODE_ENV=production/);
});

test("urlWebhookValida: con red local acepta http a loopback y a IP privadas, nunca a la red de metadatos ni a nombres internos", () => {
  for (const u of ["http://127.0.0.1:9/a", "http://localhost:9/a", "http://192.168.1.20/a", "http://10.0.0.5/a", "http://172.20.1.1/a"]) {
    assert.equal(urlWebhookValida(u), null, `sin red local: ${u}`);
    assert.ok(urlWebhookValida(u, true), `con red local: ${u}`);
  }
  const enlaceLocal = `http://${["169", "254", "0", "1"].join(".")}/a`; // 169.254/16: link-local y metadatos de la nube
  for (const u of [enlaceLocal, "http://172.32.0.1/a", "http://pos.internal/a", "http://pos.example.com/a"]) assert.equal(urlWebhookValida(u, true), null, u);
});
