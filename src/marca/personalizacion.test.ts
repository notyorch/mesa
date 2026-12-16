import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, copyFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { abrirDb } from "../db.ts";
import { crearApp, type OpcionesApp } from "../app.ts";
import { FONDOS, listarContrastes, marcaPorOmision } from "./marca.ts";
import { PRESETS, presetPorId } from "./presets.ts";
import { marcaDeConfig } from "./personalizacion.ts";
import { ipBloqueada, iconosDelHtml, pngDeIco } from "./favicon.ts";

const SCRATCH = process.env.KIROCREW_SCRATCH ?? tmpdir();
const RT = "token-restaurante-prueba";
const rest = { "x-restaurante-token": RT };
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 7)]);
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="#b23a1e"/></svg>';
const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64");

function montar(extra: OpcionesApp = {}, db = abrirDb(":memory:")) {
  const app = crearApp(db, { restaurante: { token: RT }, ...extra });
  const j = async (metodo: string, url: string, payload?: unknown, headers: Record<string, string> = rest) => {
    const r = await app.inject({ method: metodo as "GET", url, payload: payload as object | undefined, headers });
    return { status: r.statusCode, json: r.body && r.headers["content-type"]?.toString().includes("json") ? r.json() : null, texto: r.body };
  };
  return { app, db, j };
}
const borrador = (c: Record<string, unknown> = {}) => ({ preset: null, nombre: "Fonda Prueba", combinacion: "mesa", forma: "redondeada", fondo: "solido", colores: { dia: {}, noche: {} }, ...c });

// ---------- acceso y estado inicial ----------

test("sin token o con token malo: 503 y 401; el estado inicial es la marca de respaldo, igual que hoy", async () => {
  const { j } = montar();
  assert.equal((await j("GET", "/api/restaurante/marca", undefined, {})).status, 401);
  assert.equal((await j("GET", "/api/restaurante/marca", undefined, { "x-restaurante-token": "otro" })).status, 401);
  assert.equal((await j("PUT", "/api/restaurante/marca", borrador(), {})).status, 401);
  assert.equal((await montar({ restaurante: {} }).j("GET", "/api/restaurante/marca")).status, 503);
  const g = (await j("GET", "/api/restaurante/marca")).json;
  assert.equal(g.origen, "respaldo");
  assert.equal(g.puedeDeshacer, false);
  assert.equal(g.config.nombre, "Mesa");
  assert.equal(g.config.forma, "redondeada");
  assert.equal(g.config.fondo, "solido");
  assert.deepEqual(g.config.colores, { dia: {}, noche: {} });
  assert.equal(g.logo, null);
  assert.equal(g.presets.length, 6);
  assert.equal(g.combinaciones.length, 8);
  assert.ok(g.combinaciones.every((c: { fuentes: { titulos: { archivos: unknown[] } } }) => c.fuentes.titulos.archivos.length > 0));
});

test("sin marca guardada todo se ve como hoy: /marca.css solo trae la estructura y las apps no cambian", async () => {
  const { app } = montar();
  const css = (await app.inject({ url: "/marca.css" })).body;
  assert.doesNotMatch(css, /--radio|--primario:|@font-face|backdrop|color-mix/);
  assert.deepEqual((await app.inject({ url: "/marca.json" })).json(), { nombre: "Mesa", logo: null, mostrarFuncionaConMesa: true });
  assert.doesNotMatch((await app.inject({ url: "/m/demo" })).body, /class="m-marca/);
  const r = (await app.inject({ url: "/restaurante" })).body;
  assert.match(r, /<title>Mesa · Panel del restaurante<\/title>/);
  assert.match(r, /href="\/marca.css"/);
});

// ---------- PUT / GET y validaciones ----------

test("PUT publica y GET lo devuelve; la marca cambia en toda la app sin reiniciar y manda sobre el respaldo", async () => {
  const { app, j } = montar({ marca: { ...marcaPorOmision(), nombre: "Del archivo" } });
  assert.equal((await app.inject({ url: "/marca.json" })).json().nombre, "Del archivo");
  const p = PRESETS.find((x) => x.id === "tulum")!;
  const r = await j("PUT", "/api/restaurante/marca", borrador({ preset: "tulum", nombre: "Mariscos Tulum", combinacion: p.combinacion, forma: "suave", fondo: "translucido", colores: p.colores }));
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.origen, "personalizada");
  assert.equal(r.json.puedeDeshacer, true);
  const g = (await j("GET", "/api/restaurante/marca")).json;
  assert.equal(g.config.nombre, "Mariscos Tulum");
  assert.equal(g.config.preset, "tulum");
  assert.equal(g.config.combinacion, "fresca");
  assert.equal(g.config.colores.dia.primario, "#0a6f61");
  assert.equal((await app.inject({ url: "/marca.json" })).json().nombre, "Mariscos Tulum");
  assert.match((await app.inject({ url: "/m/demo" })).body, /<title>Mariscos Tulum/);
  assert.match((await app.inject({ url: "/restaurante" })).body, /<title>Mariscos Tulum · Panel del restaurante/);
  assert.match((await app.inject({ url: "/panel" })).body, /class="m-marca__nombre">Mariscos Tulum</);
});

test("/marca.css refleja la forma y el fondo de los widgets", async () => {
  const { app, j } = montar();
  const css = async () => (await app.inject({ url: "/marca.css" })).body;
  await j("PUT", "/api/restaurante/marca", borrador({ forma: "recta", fondo: "contorno" }));
  let c = await css();
  assert.match(c, /--radio-s: 0; --radio-m: 0; --radio-l: 0; --radio-pildora: 0;/);
  assert.match(c, /background: transparent; box-shadow: none;/);
  await j("PUT", "/api/restaurante/marca", borrador({ forma: "amplia", fondo: "translucido" }));
  c = await css();
  assert.match(c, /--radio-m: 24px/);
  assert.match(c, /@supports \(background: color-mix\(in srgb, red 50%, transparent\)\)[^}]*\{[^}]*\.m-resumen[^}]*background: color-mix\(in srgb, var\(--superficie\) 72%, transparent\)/);
  assert.match(c, /prefers-reduced-transparency: reduce/);
  assert.doesNotMatch(c, /backdrop-filter: blur/);
  await j("PUT", "/api/restaurante/marca", borrador({ forma: "suave", fondo: "cristal" }));
  c = await css();
  assert.match(c, /@supports \(\(backdrop-filter: blur\(1px\)\) or \(-webkit-backdrop-filter: blur\(1px\)\)\)/);
  assert.match(c, /backdrop-filter: blur\(14px\) saturate\(1\.4\)/);
  assert.match(c, /color-mix\(in srgb, var\(--superficie\) 55%, transparent\)/);
  // Con transparencia reducida vuelve a sólido y apaga el desenfoque.
  assert.match(c, /@media \(prefers-reduced-transparency: reduce\)[^@]*background: var\(--superficie\);[^@]*backdrop-filter: none/);
  await j("PUT", "/api/restaurante/marca", borrador({ forma: "redondeada", fondo: "solido" }));
  c = await css();
  assert.doesNotMatch(c, /--radio|color-mix|backdrop/);
});

test("PUT rechaza lo inválido con 400 y no guarda nada", async () => {
  const { j, db } = montar();
  const malos: [string, unknown][] = [
    ["nombre vacío", borrador({ nombre: "   " })],
    ["nombre largo", borrador({ nombre: "x".repeat(41) })],
    ["nombre con <", borrador({ nombre: "Tacos <b>" })],
    ["nombre Pey", borrador({ nombre: "Pey Restaurante" })],
    ["nombre CoDi", borrador({ nombre: "CoDi Tacos" })],
    ["nombre Banxico", borrador({ nombre: "Banxico Bar" })],
    ["nombre Banco de México", borrador({ nombre: "Banco de México Café" })],
    ["nombre no es texto", borrador({ nombre: 5 })],
    ["forma", borrador({ forma: "triangular" })],
    ["fondo", borrador({ fondo: "neon" })],
    ["combinación", borrador({ combinacion: "comic" })],
    ["preset", borrador({ preset: "no-existe" })],
    ["color inválido", borrador({ colores: { dia: { primario: "red}</style>" }, noche: {} } })],
    ["token desconocido", borrador({ colores: { dia: { inventado: "#ffffff" }, noche: {} } })],
    ["sin noche", borrador({ colores: { dia: {} } })],
    ["no es objeto", [1, 2]],
    ["logo no es objeto", borrador({ logo: "x" })],
  ];
  for (const [que, cuerpo] of malos) {
    const r = await j("PUT", "/api/restaurante/marca", cuerpo);
    assert.equal(r.status, 400, `${que}: ${r.texto}`);
  }
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM marca_guardada").get() as { n: number }).n, 0);
});

test("un contraste bajo no bloquea: se guarda y se avisa; la vista previa devuelve los pares con su razón", async () => {
  const { j } = montar();
  const malo = borrador({ colores: { dia: { tinta: "#cccccc", fondo: "#ffffff" }, noche: {} } });
  const prev = await j("POST", "/api/restaurante/marca/vista-previa", malo);
  assert.equal(prev.status, 200);
  const par = prev.json.contrastes.find((c: { tema: string; texto: string; fondo: string }) => c.tema === "dia" && c.texto === "tinta" && c.fondo === "fondo");
  assert.equal(par.ok, false);
  assert.ok(par.razon < 2);
  assert.ok(prev.json.avisos.some((a: string) => /--tinta sobre --fondo/.test(a)));
  const r = await j("PUT", "/api/restaurante/marca", malo);
  assert.equal(r.status, 200);
  assert.ok(r.json.avisos.length > 0);
});

test("la vista previa devuelve el CSS del borrador sin guardar nada", async () => {
  const { j, db, app } = montar();
  const r = await j("POST", "/api/restaurante/marca/vista-previa", borrador({ nombre: "Borrador", forma: "recta", fondo: "cristal", colores: { dia: { primario: "#0a6f61" }, noche: {} } }));
  assert.equal(r.status, 200);
  assert.match(r.json.css, /--primario: #0a6f61/);
  assert.match(r.json.css, /--radio-m: 0/);
  assert.match(r.json.css, /backdrop-filter/);
  assert.equal(r.json.nombre, "Borrador");
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM marca_guardada").get() as { n: number }).n, 0);
  assert.equal((await app.inject({ url: "/marca.json" })).json().nombre, "Mesa");
  assert.equal((await j("POST", "/api/restaurante/marca/vista-previa", borrador({ nombre: "Pey" }))).status, 400);
  // La ruta de la vista previa es solo HTML estático: no crea mesas ni cobros.
  const page = await app.inject({ url: "/restaurante/vista-previa" });
  assert.equal(page.statusCode, 200);
  assert.match(page.body, /vista-previa\.js/);
  assert.doesNotMatch(page.body, /href="\/marca\.css"/);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM mesas").get() as { n: number }).n, 0);
});

// ---------- logo ----------

test("logo: un PNG falso (extensión sin firma) se rechaza; un PNG con firma y un SVG sano se aceptan", async () => {
  const { j } = montar();
  const falso = await j("POST", "/api/restaurante/marca/logo", { nombre: "logo.png", datos: b64("esto no es un png, solo se llama logo.png") });
  assert.equal(falso.status, 400);
  assert.match(falso.json.error, /PNG o SVG/);
  const ok = await j("POST", "/api/restaurante/marca/logo", { datos: b64(PNG) });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.logo.tipo, "png");
  assert.equal(ok.json.logo.datos, b64(PNG));
  assert.equal((await j("POST", "/api/restaurante/marca/logo", { datos: b64(SVG) })).json.logo.tipo, "svg");
});

test("logo: SVG con script, eventos, enlaces externos o elementos activos se rechaza; también más de 200 KB y base64 roto", async () => {
  const { j } = montar();
  const malos = [
    '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><rect/></a></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><div/></foreignObject></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://malo.example/x.png"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><style>@import url(https://malo.example/a.css);</style></svg>',
  ];
  for (const s of malos) assert.equal((await j("POST", "/api/restaurante/marca/logo", { datos: b64(s) })).status, 400, s);
  const grande = Buffer.concat([PNG, Buffer.alloc(200 * 1024)]);
  const g = await j("POST", "/api/restaurante/marca/logo", { datos: b64(grande) });
  assert.equal(g.status, 400);
  assert.equal((await j("POST", "/api/restaurante/marca/logo", { datos: "no es base64 !!" })).status, 400);
  assert.equal((await j("POST", "/api/restaurante/marca/logo", {})).status, 400);
  // El SVG malo tampoco entra por el PUT, aunque el cliente se salte el endpoint de subida.
  assert.equal((await j("PUT", "/api/restaurante/marca", borrador({ logo: { datos: b64(malos[0]!) } }))).status, 400);
});

test("el logo publicado se guarda como dato y se sirve como imagen con CSP; omitirlo lo conserva y null lo quita", async () => {
  const { app, j } = montar();
  const r = await j("PUT", "/api/restaurante/marca", borrador({ logo: { datos: b64(SVG) } }));
  assert.equal(r.status, 200);
  assert.match(r.json.logo.url, /^\/marca\/logo\?v=/);
  const l = await app.inject({ url: "/marca/logo" });
  assert.equal(l.statusCode, 200);
  assert.equal(l.headers["content-type"], "image/svg+xml");
  assert.match(String(l.headers["content-security-policy"]), /sandbox/);
  assert.equal(l.body, SVG);
  assert.match((await app.inject({ url: "/m/demo" })).body, /<img class="m-marca__logo" src="\/marca\/logo\?v=/);
  await j("PUT", "/api/restaurante/marca", borrador({ nombre: "Otro nombre" }));
  assert.equal((await app.inject({ url: "/marca/logo" })).statusCode, 200);
  await j("PUT", "/api/restaurante/marca", borrador({ logo: null }));
  assert.equal((await app.inject({ url: "/marca/logo" })).statusCode, 404);
});

// ---------- persistencia y deshacer ----------

test("lo publicado sobrevive a un reinicio y tiene prioridad sobre el archivo de respaldo", async () => {
  const archivo = join(mkdtempSync(join(SCRATCH, "pers-")), "mesa.db");
  const a = montar({}, abrirDb(archivo));
  assert.equal((await a.j("PUT", "/api/restaurante/marca", borrador({ nombre: "Persistente", forma: "amplia", logo: { datos: b64(PNG) } }))).status, 200);
  a.db.close();
  const b = montar({ marca: { ...marcaPorOmision(), nombre: "Respaldo" } }, abrirDb(archivo));
  const m = (await b.app.inject({ url: "/marca.json" })).json();
  assert.equal(m.nombre, "Persistente");
  assert.match(m.logo, /^\/marca\/logo/);
  assert.match((await b.app.inject({ url: "/marca.css" })).body, /--radio-m: 24px/);
  assert.equal((await b.app.inject({ url: "/marca/logo" })).headers["content-type"], "image/png");
});

test("una marca guardada que ya no es válida no tumba el arranque: manda el respaldo", async () => {
  const db = abrirDb(":memory:");
  db.prepare("INSERT INTO marca_guardada (ranura, config_json, publicada_en) VALUES ('actual', ?, 'x')").run(JSON.stringify({ nombre: "Pey", combinacion: "mesa", colores: { dia: {}, noche: {} } }));
  const { app } = montar({ marca: { ...marcaPorOmision(), nombre: "Respaldo" } }, db);
  assert.equal((await app.inject({ url: "/marca.json" })).json().nombre, "Respaldo");
});

test("deshacer última publicación: vuelve a la anterior, luego al respaldo, y avisa si no hay nada", async () => {
  const { app, j } = montar({ marca: { ...marcaPorOmision(), nombre: "Respaldo" } });
  const nombre = async () => (await app.inject({ url: "/marca.json" })).json().nombre;
  assert.equal((await j("POST", "/api/restaurante/marca/deshacer", {})).status, 409);
  await j("PUT", "/api/restaurante/marca", borrador({ nombre: "Uno" }));
  await j("PUT", "/api/restaurante/marca", borrador({ nombre: "Dos", forma: "recta" }));
  assert.equal(await nombre(), "Dos");
  const d1 = await j("POST", "/api/restaurante/marca/deshacer", {});
  assert.equal(d1.status, 200);
  assert.equal(d1.json.config.nombre, "Uno");
  assert.equal(await nombre(), "Uno");
  assert.doesNotMatch((await app.inject({ url: "/marca.css" })).body, /--radio-m: 0/);
  const d2 = await j("POST", "/api/restaurante/marca/deshacer", {});
  assert.equal(d2.json.origen, "respaldo");
  assert.equal(await nombre(), "Respaldo");
  assert.equal((await j("POST", "/api/restaurante/marca/deshacer", {})).status, 409);
});

test("migración v9 → v10 sobre una copia con datos: agrega marca_guardada y no pierde nada", () => {
  const dir = mkdtempSync(join(SCRATCH, "pers-mig-"));
  const origen = join(dir, "v9.db");
  const nueva = abrirDb(origen);
  nueva.prepare("INSERT INTO mesas (id, nombre, estado, creada_en) VALUES ('m1', 'Vieja', 'abierta', '2026-12-01T00:00:00.000Z')").run();
  nueva.exec("DROP TABLE marca_guardada; PRAGMA user_version = 9;"); // así era la base antes de la v10
  nueva.close();
  const copia = join(dir, "copia.db");
  copyFileSync(origen, copia);
  const db = abrirDb(copia);
  assert.equal((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 13);
  assert.equal((db.prepare("SELECT nombre FROM mesas WHERE id = 'm1'").get() as { nombre: string }).nombre, "Vieja");
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM marca_guardada").get() as { n: number }).n, 0);
  db.prepare("INSERT INTO marca_guardada (ranura, config_json, publicada_en) VALUES ('actual', '{}', 'x')").run();
  assert.throws(() => db.prepare("INSERT INTO marca_guardada (ranura, config_json, publicada_en) VALUES ('otra', '{}', 'x')").run(), /CHECK/);
  db.close();
  assert.equal((abrirDb(copia).prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 13); // reabrir no migra otra vez
  assert.equal((new DatabaseSync(origen).prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 9); // el original quedó igual
});

// ---------- presets ----------

test("cada preset cumple contraste AA (4.5:1) en Día y Noche, con su fondo de widgets y con los otros tres", () => {
  assert.deepEqual(PRESETS.map((p) => p.id), ["mesa", "el-tejolote", "tulum", "medianoche", "tinta", "cristal"]);
  for (const p of PRESETS) for (const f of FONDOS) {
    const malos = listarContrastes(p.colores, f).filter((c) => !c.ok).map((c) => `${c.tema}:${c.texto}/${c.fondo}=${c.razon.toFixed(2)}`);
    assert.deepEqual(malos, [], `${p.id} con fondo ${f}`);
  }
});

test("el id anterior del preset (cigarra-zurda) se lee como el-tejolote", () => {
  assert.equal(presetPorId("cigarra-zurda")?.id, "el-tejolote");
  const r = marcaDeConfig({ preset: "cigarra-zurda", nombre: "Mi local", combinacion: "bistro", colores: { dia: {}, noche: {} } }, null, false);
  assert.deepEqual(r.errores, []);
  assert.equal(r.preset, "el-tejolote");
});

test("cada preset se puede publicar tal cual, y los presets no traen nombre ni logo", async () => {
  const { j } = montar();
  for (const p of PRESETS) {
    assert.ok(!("nombre" in p.colores) && !("logo" in p));
    const r = await j("PUT", "/api/restaurante/marca", borrador({ preset: p.id, combinacion: p.combinacion, forma: p.forma, fondo: p.fondo, colores: p.colores }));
    assert.equal(r.status, 200, `${p.id}: ${r.texto}`);
    assert.deepEqual(r.json.avisos, [], p.id);
  }
});

test("los estilos de fondo cuentan en el contraste: una superficie translúcida clara sobre un fondo oscuro avisa", () => {
  const colores = { dia: { fondo: "#000000", superficie: "#ffffff", tinta: "#ffffff" }, noche: {} };
  assert.ok(listarContrastes(colores, "solido").some((c) => c.tema === "dia" && c.texto === "tinta" && c.fondo === "superficie" && !c.ok));
  const sin = listarContrastes({ dia: { fondo: "#000000", superficie: "#ffffff", tinta: "#777777" }, noche: {} }, "contorno").find((c) => c.tema === "dia" && c.texto === "tinta" && c.fondo === "superficie")!;
  assert.ok(sin.razon > 4.4); // sin fondo, la "superficie" es el fondo negro: el gris se lee
});

// ---------- favicon: SSRF ----------

test("ipBloqueada: privadas, loopback, link-local, metadatos, CGNAT, reservadas e IPv6 equivalentes", () => {
  for (const ip of ["127.0.0.1", "127.8.8.8", "10.0.0.1", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "169.254.0.1", "100.64.0.1", "100.100.100.100", "100.127.255.255",
    "0.0.0.0", "224.0.0.1", "255.255.255.255", "198.18.0.1", "192.0.0.1", "::1", "::", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "::ffff:7f00:1", "fd00::1", "fc00::1", "fe80::1", "ff02::1",
    "64:ff9b::7f00:1", "2002:7f00:1::1", "2001:db8::1", "100::1", "no-es-ip"]) assert.equal(ipBloqueada(ip), true, ip);
  for (const ip of ["8.8.8.8", "93.184.216.34", "172.32.0.1", "100.63.255.255", "100.128.0.1", "2606:4700:4700::1111", "::ffff:8.8.8.8"]) assert.equal(ipBloqueada(ip), false, ip);
  assert.equal(ipBloqueada("127.0.0.1", { permitirLocal: true }), false);
  assert.equal(ipBloqueada("::1", { permitirLocal: true }), false);
  assert.equal(ipBloqueada("169.254.169.254", { permitirLocal: true }), true); // lo local de pruebas no abre lo demás
  assert.equal(ipBloqueada("10.0.0.1", { permitirLocal: true }), true);
});

test("favicon: solo https, sin usuario, solo puerto 443 y nunca IPs prohibidas (sin salir a internet)", async () => {
  const resolver = async (h: string) => (h === "mixto.test" ? [{ address: "93.184.216.34", family: 4 }, { address: "10.0.0.9", family: 4 }] : [{ address: "192.168.0.10", family: 4 }]);
  const { j } = montar({ restaurante: { token: RT, favicon: { resolver, tiempoMs: 300, limitePorMinuto: 1000 } } });
  const pedir = (url: unknown) => j("POST", "/api/restaurante/marca/logo-desde-sitio", { url });
  const casos: [unknown, number, string][] = [
    ["http://ejemplo.test", 400, "logo_esquema"],
    ["ftp://ejemplo.test", 400, "logo_esquema"],
    ["javascript:alert(1)", 400, "logo_entrada"],
    ["", 400, "logo_entrada"],
    [42, 400, "logo_entrada"],
    ["https://127.0.0.1/", 400, "logo_no_permitido"],
    ["https://127.1/", 400, "logo_no_permitido"],
    ["https://2130706433/", 400, "logo_no_permitido"],
    ["https://169.254.169.254/latest/meta-data/", 400, "logo_no_permitido"],
    ["https://100.64.1.2/", 400, "logo_no_permitido"],
    ["https://100.100.100.100/", 400, "logo_no_permitido"],
    ["https://10.0.0.1/", 400, "logo_no_permitido"],
    ["https://192.168.1.1/", 400, "logo_no_permitido"],
    ["https://[::1]/", 400, "logo_no_permitido"],
    ["https://[::ffff:127.0.0.1]/", 400, "logo_no_permitido"],
    ["https://[fd00::1]/", 400, "logo_no_permitido"],
    ["https://[fe80::1]/", 400, "logo_no_permitido"],
    ["https://usuario:clave@ejemplo.test/", 400, "logo_no_permitido"],
    ["https://ejemplo.test:8443/", 400, "logo_no_permitido"],
    ["https://ejemplo.test/", 400, "logo_no_permitido"], // el DNS lo resuelve a 192.168.0.10
    ["mixto.test", 400, "logo_no_permitido"], // sin esquema se completa con https; una sola IP privada entre varias rechaza el nombre
  ];
  for (const [url, status, codigo] of casos) {
    const r = await pedir(url);
    assert.equal(r.status, status, String(url));
    assert.equal(r.json.codigo, codigo, String(url));
  }
});

// ---------- favicon con sitios falsos locales ----------

type Manejador = (req: IncomingMessage, res: ServerResponse) => void;
const servidores: Server[] = [];
async function sitio(m: Manejador) {
  const s = createServer(m);
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
  servidores.push(s);
  return `http://127.0.0.1:${(s.address() as { port: number }).port}`;
}
after(() => { for (const s of servidores) { s.closeAllConnections(); s.close(); } });

const ico = (png: Buffer) => {
  const cab = Buffer.alloc(22);
  cab.writeUInt16LE(1, 2); cab.writeUInt16LE(1, 4);
  cab[6] = 32; cab[7] = 32; cab.writeUInt32LE(png.length, 14); cab.writeUInt32LE(22, 18);
  return Buffer.concat([cab, png]);
};
const montarLocal = () => montar({ restaurante: { token: RT, favicon: { permitirLocal: true, tiempoMs: 400, limitePorMinuto: 1000 } } });
const desdeSitio = (j: ReturnType<typeof montar>["j"], url: string) => j("POST", "/api/restaurante/marca/logo-desde-sitio", { url });

test("favicon: lee los <link rel=icon> del HTML y elige el de mayor tamaño", async () => {
  const PNG_GRANDE = Buffer.concat([PNG, Buffer.from("grande")]);
  const url = await sitio((req, res) => {
    if (req.url === "/") return void res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(
      '<html><head><title>SECRETO-DE-LA-PAGINA</title><link rel="mask-icon" href="/mask.svg"><link rel="icon" sizes="16x16" href="/p16.png">'
      + '<link rel="shortcut icon" href="/favicon.ico"><link rel="apple-touch-icon" sizes="180x180" href="/a180.png"><link rel="icon" sizes="32x32" href="/p32.png"></head></html>');
    if (req.url === "/a180.png") return void res.writeHead(200, { "content-type": "image/png" }).end(PNG_GRANDE);
    if (req.url === "/p16.png" || req.url === "/p32.png") return void res.writeHead(200, { "content-type": "image/png" }).end(PNG);
    res.writeHead(404).end("no");
  });
  const { j } = montarLocal();
  const r = await desdeSitio(j, url);
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.logo.tipo, "png");
  assert.equal(r.json.logo.datos, b64(PNG_GRANDE)); // el de 180x180
  assert.doesNotMatch(r.texto, /SECRETO-DE-LA-PAGINA/);
});

test("favicon: sin <link> usa /favicon.ico (PNG dentro del .ico), y entre un SVG roto y uno sano toma el sano", async () => {
  const urlIco = await sitio((req, res) => {
    if (req.url === "/favicon.ico") return void res.writeHead(200, { "content-type": "image/x-icon" }).end(ico(PNG));
    res.writeHead(200, { "content-type": "text/html" }).end("<html>sin iconos</html>");
  });
  const { j } = montarLocal();
  const r = await desdeSitio(j, urlIco);
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.logo.datos, b64(PNG));
  const urlSvg = await sitio((req, res) => {
    if (req.url === "/") return void res.writeHead(200, { "content-type": "text/html" }).end('<link rel="icon" href="/malo.svg" type="image/svg+xml"><link rel="icon" href="/bueno.svg" sizes="16x16">');
    if (req.url === "/malo.svg") return void res.writeHead(200, { "content-type": "image/svg+xml" }).end('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    if (req.url === "/bueno.svg") return void res.writeHead(200, { "content-type": "image/svg+xml" }).end(SVG);
    res.writeHead(404).end();
  });
  const s = await desdeSitio(j, urlSvg);
  assert.equal(s.status, 200, s.texto);
  assert.equal(s.json.logo.tipo, "svg");
  assert.equal(s.json.logo.datos, b64(SVG));
});

test("favicon: ignora lo que no llega como image/*, lo que no es PNG ni SVG y un .ico solo de mapa de bits", async () => {
  const url = await sitio((req, res) => {
    if (req.url === "/") return void res.writeHead(200, { "content-type": "text/html" }).end('<link rel="icon" href="/html.png" sizes="64x64"><link rel="icon" href="/raro.png" sizes="48x48">');
    if (req.url === "/html.png") return void res.writeHead(200, { "content-type": "text/html" }).end(PNG); // PNG bueno pero con tipo de contenido que no es imagen
    if (req.url === "/raro.png") return void res.writeHead(200, { "content-type": "image/png" }).end("<html>no soy una imagen</html>");
    if (req.url === "/favicon.ico") return void res.writeHead(200, { "content-type": "image/x-icon" }).end(ico(Buffer.from("BM-solo-mapa-de-bits")));
    res.writeHead(404).end();
  });
  const r = await desdeSitio(montarLocal().j, url);
  assert.equal(r.status, 422);
  assert.equal(r.json.codigo, "logo_sin_icono");
  assert.match(r.json.error, /no encontramos un icono PNG o SVG/i);
});

test("favicon: rechaza respuestas demasiado grandes (HTML de más de 1 MB, imagen de más de 200 KB)", async () => {
  const urlHtml = await sitio((req, res) => {
    if (req.url === "/") return void res.writeHead(200, { "content-type": "text/html" }).end(`<link rel="icon" href="/i.png">${"x".repeat(1024 * 1024 + 10)}`);
    if (req.url === "/favicon.png") return void res.writeHead(404).end();
    res.writeHead(404).end();
  });
  const { j } = montarLocal();
  assert.equal((await desdeSitio(j, urlHtml)).json.codigo, "logo_sin_icono"); // el HTML grande se descarta; sin /favicon.* tampoco hay logo
  const urlImg = await sitio((req, res) => {
    if (req.url === "/") return void res.writeHead(200, { "content-type": "text/html" }).end('<link rel="icon" href="/enorme.png">');
    if (req.url === "/enorme.png") return void res.writeHead(200, { "content-type": "image/png" }).end(Buffer.concat([PNG, Buffer.alloc(250 * 1024)]));
    res.writeHead(404).end();
  });
  assert.equal((await desdeSitio(j, urlImg)).json.codigo, "logo_sin_icono");
  // Sin Content-Length, a trozos: se corta al pasar el máximo.
  const urlTrozos = await sitio((req, res) => {
    if (req.url === "/") return void res.writeHead(200, { "content-type": "text/html" }).end('<link rel="icon" href="/chorro.png">');
    res.writeHead(200, { "content-type": "image/png" });
    const t = setInterval(() => res.write(Buffer.alloc(64 * 1024)), 1);
    res.on("close", () => clearInterval(t));
  });
  assert.equal((await desdeSitio(j, urlTrozos)).json.codigo, "logo_sin_icono");
});

test("favicon: tiempo agotado responde con un mensaje fijo y rápido", async () => {
  const url = await sitio(() => { /* nunca responde */ });
  const t0 = Date.now();
  const r = await desdeSitio(montarLocal().j, url);
  assert.equal(r.status, 422);
  assert.equal(r.json.codigo, "logo_tiempo");
  assert.match(r.json.error, /tardó demasiado/);
  assert.ok(Date.now() - t0 < 3000);
});

test("favicon: una redirección hacia una IP privada o de metadatos se rechaza; más de 3 redirecciones también", async () => {
  const { j } = montarLocal();
  for (const destino of ["http://10.0.0.5/secreto", "http://169.254.169.254/latest/meta-data/", "http://100.64.0.9/", "http://[fd00::1]/", "https://192.168.1.1/"]) {
    const url = await sitio((_req, res) => void res.writeHead(302, { location: destino }).end());
    const r = await desdeSitio(j, url);
    assert.equal(r.status, 400, destino);
    assert.equal(r.json.codigo, "logo_no_permitido", destino);
  }
  // Redirección a mitad de camino: la página es buena pero el icono redirige a una IP privada; se prueba el siguiente y no hay más.
  const urlIcono = await sitio((req, res) => {
    if (req.url === "/") return void res.writeHead(200, { "content-type": "text/html" }).end('<link rel="icon" href="/salto.png" sizes="64x64">');
    if (req.url === "/salto.png") return void res.writeHead(302, { location: "http://10.1.1.1/x.png" }).end();
    res.writeHead(404).end();
  });
  assert.equal((await desdeSitio(j, urlIcono)).json.codigo, "logo_sin_icono");
  // Cadena de 5 redirecciones al mismo sitio.
  let base = "";
  base = await sitio((req, res) => {
    const n = Number(req.url!.slice(1)) || 0;
    res.writeHead(302, { location: `${base}/${n + 1}` }).end();
  });
  assert.equal((await desdeSitio(j, base)).status >= 400, true);
  // Con 3 redirecciones, la cuarta petición (la de la página) ya sirve.
  const bueno = await sitio((req, res) => {
    const n = Number(req.url!.slice(1)) || 0;
    if (req.url === "/favicon.png") return void res.writeHead(200, { "content-type": "image/png" }).end(PNG);
    if (n < 3) return void res.writeHead(302, { location: `${bueno}/${n + 1}` }).end();
    res.writeHead(200, { "content-type": "text/html" }).end("<html></html>");
  });
  assert.equal((await desdeSitio(j, bueno)).status, 200);
});

test("favicon: nunca devuelve el contenido de la página ni errores crudos de red", async () => {
  const cerrado = await sitio(() => {});
  const puerto = cerrado.split(":").pop()!;
  for (const s of servidores) { s.closeAllConnections(); s.close(); }
  const r = await desdeSitio(montarLocal().j, `http://127.0.0.1:${puerto}`);
  assert.equal(r.status, 422);
  assert.equal(r.json.codigo, "logo_red");
  assert.doesNotMatch(r.texto, /ECONNREFUSED|errno|127\.0\.0\.1|connect/i);
});

test("favicon: sin la opción de pruebas, localhost no se abre aunque se escriba con http o https", async () => {
  const url = await sitio((_req, res) => void res.writeHead(200, { "content-type": "text/html" }).end("hola"));
  const { j } = montar();
  assert.equal((await desdeSitio(j, url)).json.codigo, "logo_esquema");
  assert.equal((await desdeSitio(j, url.replace("http:", "https:"))).json.codigo, "logo_no_permitido");
});

test("favicon: más de 10 intentos por minuto responde 429", async () => {
  const { j } = montar();
  let ultimo = 0;
  for (let i = 0; i < 11; i++) ultimo = (await desdeSitio(j, "http://ejemplo.test")).status;
  assert.equal(ultimo, 429);
});

test("iconosDelHtml y pngDeIco", () => {
  const base = new URL("https://sitio.test/a/b/");
  const l = iconosDelHtml(`<LINK REL="Shortcut Icon" HREF='/i.ico'><link rel=icon href=r.png sizes="16x16 48x48"><link rel="apple-touch-icon-precomposed" href="/ap.png"><link rel="icon" type="image/svg+xml" href="v.svg"><link rel="stylesheet" href="/x.css"><link rel="icon">`, base);
  assert.deepEqual(l.map((c) => [c.url.href, c.tam]), [["https://sitio.test/i.ico", 1], ["https://sitio.test/a/b/r.png", 48], ["https://sitio.test/ap.png", 180], ["https://sitio.test/a/b/v.svg", 1024]]);
  assert.equal(pngDeIco(Buffer.from("no es ico")), null);
  assert.deepEqual(pngDeIco(ico(PNG)), PNG);
});

// ---------- sucursal y nombres prohibidos ----------

test("la sucursal se guarda con la marca, sale bajo el nombre en el comensal y en la vista previa, y vacía no deja nada", async () => {
  const { app, j } = montar();
  const r = await j("PUT", "/api/restaurante/marca", borrador({ nombre: "El Tejolote", sucursal: " Roma Norte " }));
  assert.equal(r.status, 200);
  assert.equal(r.json.config.sucursal, "Roma Norte");
  assert.match((await app.inject({ url: "/m/demo" })).body, /<span class="m-marca__nombre">El Tejolote<\/span><span class="m-marca__sucursal">Roma Norte<\/span>/);
  assert.match((await app.inject({ url: "/panel" })).body, /m-marca__sucursal">Roma Norte</);
  assert.equal((await app.inject({ url: "/marca.json" })).json().sucursal, "Roma Norte");
  assert.match((await app.inject({ url: "/marca.css" })).body, /\.m-marca__sucursal \{[^}]*var\(--tinta-suave\)/);
  const v = await j("POST", "/api/restaurante/marca/vista-previa", borrador({ nombre: "Mesa", sucursal: "Centro" }));
  assert.equal(v.json.sucursal, "Centro");
  // Vacía: no se muestra nada.
  const sin = await j("PUT", "/api/restaurante/marca", borrador({ nombre: "El Tejolote", sucursal: "" }));
  assert.equal(sin.json.config.sucursal, "");
  assert.doesNotMatch((await app.inject({ url: "/m/demo" })).body, /sucursal/);
  assert.equal("sucursal" in (await app.inject({ url: "/marca.json" })).json(), false);
  // Marca guardada antes de existir el campo (sin "sucursal"): sigue siendo válida.
  assert.equal((await j("PUT", "/api/restaurante/marca", borrador({ nombre: "Mesa" }))).json.config.sucursal, "");
});

test("nombre y sucursal prohibidos, con < > o muy largos se rechazan con 400 al guardar y en la vista previa", async () => {
  const { j, db } = montar();
  const malos = ["P3Y", "p.e.y", "Рey", "CoDi Tacos", "C0D1", "Co-Di", "B4nx1co", "Banco de México", "bancodemexico", "a<b", "x".repeat(41)];
  for (const m of malos) for (const campo of ["nombre", "sucursal"]) {
    const c = borrador({ [campo]: m });
    for (const [metodo, url] of [["PUT", "/api/restaurante/marca"], ["POST", "/api/restaurante/marca/vista-previa"]]) {
      const r = await j(metodo!, url!, c);
      assert.equal(r.status, 400, `${campo} ${m} ${url}`);
    }
  }
  const r = await j("PUT", "/api/restaurante/marca", borrador({ sucursal: "Sucursal Pey" }));
  assert.match(r.json.error, /sucursal: No puede parecer Pey, CoDi o Banxico\./);
  assert.equal((await j("PUT", "/api/restaurante/marca", borrador({ sucursal: 5 }))).status, 400);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM marca_guardada").get() as { n: number }).n, 0);
  // Nombres legítimos parecidos pasan.
  for (const ok of ["Peyote Bar", "Taco di Roma", "El Tejolote"]) assert.equal((await j("POST", "/api/restaurante/marca/vista-previa", borrador({ nombre: ok }))).status, 200, ok);
});
