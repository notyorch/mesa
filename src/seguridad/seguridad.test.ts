// Pruebas de la auditoría de seguridad (#54, docs/seguridad.md): cabeceras, CORS, límites, bloqueo por tokens, IP real, SSRF del POS, SVG y alcance del mesero.
import { test } from "node:test";
import assert from "node:assert/strict";
import { crearApp, type OpcionesApp } from "../app.ts";
import { abrirDb } from "../db.ts";
import { logoDeBytes } from "../marca/marca.ts";
import { enviarEvento, lookupSeguro, urlWebhookValida } from "../restaurante/webhook.ts";
import { Ventana } from "./limites.ts";

const PT = "k3J9xQ2mZp7LwV4tR8nB5cYd";
const RT = "Hs6Fa1Ge0Uo8Ni3Xj9Tr2Wb7";
const AHORA = Date.parse("2026-12-15T18:00:00.000Z");

function montar(extra: Partial<OpcionesApp> = {}) {
  const app = crearApp(abrirDb(":memory:"), { panelToken: PT, restaurante: { token: RT }, reloj: () => new Date(AHORA), ...extra });
  const j = async (metodo: string, url: string, headers: Record<string, string> = {}, payload?: object) => {
    const r = await app.inject({ method: metodo as "GET", url, headers, payload, remoteAddress: headers["x-ip"] });
    return { status: r.statusCode, headers: r.headers, json: r.body && r.headers["content-type"]?.toString().includes("json") ? r.json() : null };
  };
  return { app, j };
}

test("cabeceras: CSP sin scripts en línea, nosniff, SAMEORIGIN (la vista previa es del mismo origen), sin Referer y no-store en /api", async () => {
  const { j } = montar();
  const p = await j("GET", "/panel");
  assert.match(String(p.headers["content-security-policy"]), /script-src 'self'(;|$)/);
  assert.doesNotMatch(String(p.headers["content-security-policy"]), /script-src[^;]*unsafe/);
  assert.match(String(p.headers["content-security-policy"]), /frame-ancestors 'self'/);
  assert.match(String(p.headers["content-security-policy"]), /object-src 'none'/);
  assert.equal(p.headers["x-content-type-options"], "nosniff");
  assert.equal(p.headers["x-frame-options"], "SAMEORIGIN");
  assert.equal(p.headers["referrer-policy"], "no-referrer");
  assert.ok(p.headers["permissions-policy"]);
  assert.equal(p.headers["strict-transport-security"], undefined, "sin https no hay HSTS");
  assert.equal((await j("GET", "/api/mesas/nada")).headers["cache-control"], "no-store");
  // El logo conserva su CSP más estricto (sandbox).
  const m = await j("GET", "/marca/logo");
  assert.ok(m.status === 404 || String(m.headers["content-security-policy"]).includes("sandbox"));
});

test("HSTS: solo con https detrás de un proxy de confianza, o forzado; se puede apagar", async () => {
  const sinProxy = montar();
  assert.equal((await sinProxy.j("GET", "/salud", { "x-forwarded-proto": "https" })).headers["strict-transport-security"], undefined, "sin trustProxy la cabecera del cliente no cuenta");
  const conProxy = montar({ seguridad: { trustProxy: 1 } });
  assert.match(String((await conProxy.j("GET", "/salud", { "x-forwarded-proto": "https" })).headers["strict-transport-security"]), /^max-age=\d+$/);
  assert.equal((await conProxy.j("GET", "/salud")).headers["strict-transport-security"], undefined);
  assert.equal((await montar({ seguridad: { hsts: 31536000 } }).j("GET", "/salud")).headers["strict-transport-security"], "max-age=31536000");
  assert.equal((await montar({ seguridad: { trustProxy: 1, hsts: false } }).j("GET", "/salud", { "x-forwarded-proto": "https" })).headers["strict-transport-security"], undefined);
});

test("CORS cerrado: ni cabeceras Access-Control-* ni respuesta al preflight", async () => {
  const { j } = montar();
  const g = await j("GET", "/api/mesas/nada", { origin: "https://evil.example" });
  assert.equal(g.headers["access-control-allow-origin"], undefined);
  const pre = await j("OPTIONS", "/api/mesas", { origin: "https://evil.example", "access-control-request-method": "POST" });
  assert.ok(pre.status >= 400);
  assert.equal(pre.headers["access-control-allow-origin"], undefined);
});

test("un POST con content-type distinto de JSON no pasa (cierra el CSRF por formulario)", async () => {
  const { app } = montar();
  const r = await app.inject({ method: "POST", url: "/api/mesas", headers: { "x-panel-token": PT, "content-type": "text/plain" }, payload: "{}" });
  assert.equal(r.statusCode, 400);
  assert.doesNotMatch(r.body, /at |node_modules|Error:/);
});

test("cuerpo mayor a 1 MiB: 413 sin detalles", async () => {
  const { app } = montar();
  const r = await app.inject({ method: "POST", url: "/api/mesas", headers: { "x-panel-token": PT, "content-type": "application/json" }, payload: " ".repeat(1024 * 1024 + 10) });
  assert.equal(r.statusCode, 413);
});

test("fuerza bruta: tras 10 tokens incorrectos la IP queda bloqueada (429) también con el token correcto; otra IP no", async () => {
  const { j } = montar();
  for (let i = 0; i < 10; i++) assert.equal((await j("GET", "/api/mesas", { "x-panel-token": `mal-${i}` })).status, 401);
  const bloqueada = await j("GET", "/api/mesas", { "x-panel-token": PT });
  assert.equal(bloqueada.status, 429);
  assert.equal(bloqueada.json.codigo, "demasiados_intentos");
  assert.equal((await j("GET", "/api/restaurante/sesion", { "x-restaurante-token": RT })).status, 429, "el bloqueo cubre también el panel del restaurante");
  assert.equal((await j("GET", "/api/mesas/nada")).status, 404, "las rutas del comensal, sin credenciales, siguen");
  assert.equal((await j("GET", "/api/mesas", { "x-panel-token": PT, "x-ip": "203.0.113.9" })).status, 200, "otra IP no se afecta");
});

test("IP real: sin trustProxy, X-Forwarded-For no sirve para esquivar el bloqueo; con un salto de confianza cuenta solo lo que añade el proxy", async () => {
  const a = montar();
  for (let i = 0; i < 10; i++) await a.j("GET", "/api/mesas", { "x-panel-token": "mal", "x-forwarded-for": `198.51.100.${i}` });
  assert.equal((await a.j("GET", "/api/mesas", { "x-panel-token": PT, "x-forwarded-for": "198.51.100.200" })).status, 429);
  const b = montar({ seguridad: { trustProxy: 1 } });
  // El atacante antepone IP falsas; el proxy añade la real al final: siempre es la misma.
  for (let i = 0; i < 10; i++) await b.j("GET", "/api/mesas", { "x-panel-token": "mal", "x-forwarded-for": `1.1.1.${i}, 198.51.100.7` });
  assert.equal((await b.j("GET", "/api/mesas", { "x-panel-token": PT, "x-forwarded-for": "9.9.9.9, 198.51.100.7" })).status, 429);
  assert.equal((await b.j("GET", "/api/mesas", { "x-panel-token": PT, "x-forwarded-for": "9.9.9.9, 198.51.100.8" })).status, 200);
});

test("límite general por IP a /api (429 con Retry-After); /salud y los estáticos no cuentan", async () => {
  const { j } = montar({ seguridad: { limiteApiPorMinuto: 5 } });
  for (let i = 0; i < 5; i++) assert.equal((await j("GET", "/api/mesas/nada")).status, 404);
  const r = await j("GET", "/api/mesas/nada");
  assert.equal(r.status, 429);
  assert.equal(r.headers["retry-after"], "60");
  assert.equal((await j("GET", "/salud")).status, 200);
  assert.equal((await j("GET", "/panel")).status, 200);
});

test("Ventana: cuenta por clave y se reinicia al vencer", () => {
  let t = 0;
  const v = new Ventana(1000, () => t);
  assert.equal(v.golpe("a"), 1);
  assert.equal(v.golpe("a"), 2);
  assert.equal(v.golpe("b"), 1);
  t = 1000;
  assert.equal(v.cuenta("a"), 0);
  assert.equal(v.golpe("a"), 1);
});

test("SSE: máximo de conexiones abiertas por IP", async () => {
  const { app, j } = montar({ seguridad: { maxSsePorIp: 2 } });
  const mesa = (await j("POST", "/api/mesas", { "x-panel-token": PT }, { nombre: "Uno", articulos: [{ nombre: "Taco", montoCentavos: 1000 }] })).json.mesa.id;
  await app.listen({ port: 0, host: "127.0.0.1" });
  const puerto = (app.server.address() as { port: number }).port;
  const abrir = async () => { const ac = new AbortController(); const r = await fetch(`http://127.0.0.1:${puerto}/api/mesas/${mesa}/eventos`, { signal: ac.signal }); return { r, ac }; };
  const a = await abrir(), b = await abrir(), c = await abrir();
  assert.deepEqual([a.r.status, b.r.status, c.r.status], [200, 200, 429]);
  a.ac.abort();
  await new Promise((r) => setTimeout(r, 100));
  const d = await abrir();
  assert.equal(d.r.status, 200, "al cerrar una conexión se libera el lugar");
  b.ac.abort(); d.ac.abort();
  await app.close();
});

test("el mesero con acceso propio no lee el recibo de una mesa que no es de su turno", async () => {
  const { j } = montar();
  const r = { "x-restaurante-token": RT };
  const mesero = (await j("POST", "/api/restaurante/meseros", r, { nombre: "Luz", mesas: ["1"] })).json;
  await j("POST", `/api/restaurante/meseros/${mesero.mesero.id}/turno`, r, { minutos: 60 });
  const h = { "x-panel-token": mesero.token };
  const propia = (await j("POST", "/api/mesas", h, { nombre: "Mesa 1", articulos: [{ nombre: "Taco", montoCentavos: 1000 }] })).json.mesa.id;
  const ajena = (await j("POST", "/api/mesas", { "x-panel-token": PT }, { nombre: "Mesa 2", articulos: [{ nombre: "Taco", montoCentavos: 1000 }] })).json.mesa.id;
  assert.notEqual((await j("GET", `/api/mesas/${propia}/recibo`, h)).status, 403, "la de su turno pasa (409 mientras no esté pagada)");
  const x = await j("GET", `/api/mesas/${ajena}/recibo`, h);
  assert.equal(x.status, 403);
  assert.notEqual((await j("GET", `/api/mesas/${ajena}/recibo`, { "x-panel-token": PT })).status, 403, "PANEL_TOKEN sigue siendo el acceso general");
});

test("SSRF del aviso al POS: IP internas en cualquier escritura, nombres internos y metadatos de la nube no se aceptan", () => {
  for (const ip of ["127.0.0.1", "10.0.0.5", "172.16.0.1", "192.168.1.1", "100.64.0.1", "0.0.0.0", "198.18.0.1", "224.0.0.1", "2852039166", "0xa9.0xfe.0xa9.0xfe", "[::1]", "[::ffff:a9fe:a9fe]", "[fd00::1]", "[fe80::1]", "[64:ff9b::a9fe:a9fe]", "[2002:a9fe:a9fe::1]"]) {
    assert.equal(urlWebhookValida(`https://${ip}/hook`), null, ip);
  }
  for (const h of ["localhost", "metadata.google.internal", "servicio.local", "x.localhost"]) assert.equal(urlWebhookValida(`https://${h}/hook`), null, h);
  assert.equal(urlWebhookValida("http://pos.example.com/hook"), null, "solo https");
  assert.equal(urlWebhookValida("https://u:p@pos.example.com/hook"), null, "sin credenciales en la URL");
  assert.ok(urlWebhookValida("https://pos.example.com/hook"));
});

test("SSRF del aviso al POS: un nombre que resuelve a una dirección interna se rechaza al conectar", async () => {
  const error = await new Promise<{ code?: string } | null>((ok) => lookupSeguro("localhost", {}, (e) => ok(e as { code?: string } | null)));
  assert.equal(error?.code, "EDESTINO");
  const r = await enviarEvento({ url: new URL("https://localhost:9/hook"), apiKey: null, hmac: "x", llave: null, opciones: { timeoutMs: 2000 } },
    { id: "e1", tipo: "prueba" } as never, AHORA);
  assert.equal(r.ok, false);
  assert.equal(r.status, null);
  assert.match(r.error ?? "", /no permitido/);
});

test("logo SVG: se rechazan referencias numéricas que esconden javascript:, animaciones y DOCTYPE con definiciones", () => {
  const svg = (x: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg">${x}</svg>`);
  assert.ok(logoDeBytes(svg('<circle cx="5" cy="5" r="4" fill="#123456"/>')));
  for (const malo of ['<a href="&#106;avascript:alert(1)"><rect/></a>', '<set attributeName="href" to="x"/>', '<animate attributeName="href" values="x"/>', '<text>&#x3C;script&#x3E;</text>']) {
    assert.throws(() => logoDeBytes(svg(malo)), /SVG se rechazó/, malo);
  }
  assert.throws(() => logoDeBytes(Buffer.from('<!DOCTYPE svg [<!ENTITY x "y">]><svg xmlns="http://www.w3.org/2000/svg"/>')), /SVG se rechazó/);
});

test("la raíz lleva al panel del restaurante", async () => {
  const { j } = montar();
  const r = await j("GET", "/");
  assert.equal(r.status, 302);
  assert.equal(r.headers.location, "/restaurante");
});
