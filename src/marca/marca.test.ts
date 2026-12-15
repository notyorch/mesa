import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { abrirDb, sembrarPrueba } from "../db.ts";
import { crearApp } from "../app.ts";
import { cabeceraHtml } from "./rutas.ts";
import { cargarMarca, construirMarca, paletasBase, revisarContraste, MAX_LOGO_BYTES } from "./marca.ts";
import { contraste, esColorValido, leerColor } from "./color.ts";

const SCRATCH = process.env.KIROCREW_SCRATCH ?? tmpdir();
function carpeta(archivos: Record<string, string | Buffer>) {
  const d = mkdtempSync(join(SCRATCH, "marca-"));
  for (const [n, c] of Object.entries(archivos)) { mkdirSync(join(d, n, ".."), { recursive: true }); writeFileSync(join(d, n), c); }
  return d;
}
const appCon = (env: Record<string, string>) => {
  const db = abrirDb(":memory:");
  sembrarPrueba(db);
  const marca = cargarMarca(env);
  return { app: crearApp(db, { marca }), marca };
};
const SVG_OK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="#b23a1e"/></svg>';
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

test("marca por omisión: igual a hoy (sin sobrescribir tokens ni fuentes, sin advertencias)", async () => {
  const { app, marca } = appCon({});
  assert.deepEqual(marca.advertencias, []);
  const css = (await app.inject({ url: "/marca.css" })).body;
  assert.doesNotMatch(css, /--primario:|--font-ui:|--font-display:|@font-face|data-theme/);
  const j = (await app.inject({ url: "/marca.json" })).json();
  assert.deepEqual(j, { nombre: "Mesa", logo: null, mostrarFuncionaConMesa: true });
  assert.equal((await app.inject({ url: "/marca/logo" })).statusCode, 404);
  for (const url of ["/m/demo", "/panel"]) {
    const b = (await app.inject({ url })).body;
    assert.doesNotMatch(b, /class="m-marca|Funciona con Mesa|\{\{marca|<!--marca/);
    assert.match(b, /<title>Mesa/);
  }
});

test("marca/marca.json trae exactamente los tokens de diseno/tokens.css", () => {
  const f = JSON.parse(readFileSync(new URL("../../marca/marca.json", import.meta.url), "utf8"));
  assert.deepEqual(f.colores, paletasBase());
});

test("las apps cargan /marca.css después de tokens.css y bundle.css, y muestran nombre y pie", async () => {
  const d = carpeta({ "m.json": JSON.stringify({ nombre: "Fonda Prueba", logo: "l.svg" }), "l.svg": SVG_OK });
  const { app } = appCon({ MESA_MARCA: join(d, "m.json") });
  for (const url of ["/m/demo", "/panel"]) {
    const b = (await app.inject({ url })).body;
    assert.ok(b.indexOf("/diseno/bundle.css") < b.indexOf("/marca.css"));
    assert.match(b, /class="m-marca__nombre">Fonda Prueba</);
    assert.match(b, /<img class="m-marca__logo" src="\/marca\/logo\?v=/);
    assert.match(b, /data-marca-pie="1"/);
    assert.doesNotMatch(b, /Funciona con Mesa|m-marca-pie/);
    assert.ok(b.indexOf("/diseno/marca.css") < b.indexOf('href="/marca.css"')); // estático primero, dinámico después
  }
  const sin = (await appCon({ MESA_MARCA: join(carpeta({ "m.json": '{"nombre":"Fonda Prueba","mostrarFuncionaConMesa":false}' }), "m.json") }).app.inject({ url: "/panel" })).body;
  assert.match(sin, /data-marca-pie="0"/);
});

test("pie de pago: el logo de Mesa se elige por contraste con el --primario de la marca; sin primario propio no se toca", async () => {
  const { logoDelPie, cssDeMarca } = await import("./rutas.ts");
  const { construirMarca, marcaPorOmision } = await import("./marca.ts");
  const m = construirMarca({ colores: { dia: { primario: "#ffe08a" }, noche: { primario: "#1c1233" } } }, carpeta({}), "t");
  assert.equal(logoDelPie(m, "dia"), "negro"); // primario claro: logo negro
  assert.equal(logoDelPie(m, "noche"), "blanco"); // primario oscuro: logo blanco
  assert.equal(logoDelPie(marcaPorOmision(), "dia"), null);
  assert.doesNotMatch(cssDeMarca(marcaPorOmision()), /pie-marca/);
  assert.match(cssDeMarca(m), /html\[data-theme="dia"\] \.pie-marca \.marca-img--negro \{ display: block; \}/);
});

test("marca personalizada cambia /marca.css; logo SVG se sirve como imagen con CSP", async () => {
  const d = carpeta({
    "m.json": JSON.stringify({ nombre: "Fonda Prueba", logo: "l.svg", colores: { todos: { primario: "#b23a1e" }, noche: { fondo: "rgb(31 19 13)", "sombra-1": "3px 3px 0 #b23a1e" } }, tipografia: { titulos: { familia: "Georgia" } } }),
    "l.svg": SVG_OK,
  });
  const { app, marca } = appCon({ MESA_MARCA: join(d, "m.json") });
  const css = (await app.inject({ url: "/marca.css" })).body;
  assert.match(css, /:root, \[data-theme="dia"\] \{ --primario: #b23a1e;/);
  assert.match(css, /\[data-theme="noche"\] \{ --fondo: rgb\(31 19 13\); --primario: #b23a1e; --sombra-1: 3px 3px 0 #b23a1e;/);
  assert.match(css, /--font-display: 'Georgia', system-ui/);
  assert.doesNotMatch(css, /--font-ui:/);
  const l = await app.inject({ url: (await app.inject({ url: "/marca.json" })).json().logo });
  assert.equal(l.headers["content-type"], "image/svg+xml");
  assert.match(String(l.headers["content-security-policy"]), /default-src 'none'/);
  assert.equal(l.headers["x-content-type-options"], "nosniff");
  // Solo avisos de contraste (el primario rojo en Noche); ninguno de validación.
  assert.deepEqual(marca.advertencias.filter((a) => !a.startsWith("Contraste bajo")), []);
});

test("combinación de tipografía: /marca.css trae solo los @font-face de sus dos familias, locales", async () => {
  const d = carpeta({ "m.json": JSON.stringify({ tipografia: { combinacion: "taqueria" } }) });
  const { app, marca } = appCon({ MESA_MARCA: join(d, "m.json") });
  assert.deepEqual(marca.advertencias, []);
  const css = (await app.inject({ url: "/marca.css" })).body;
  assert.equal((css.match(/@font-face/g) ?? []).length, 3); // Oswald variable + Poppins 500 y 700
  assert.match(css, /--font-display: 'Oswald', system-ui, sans-serif; --font-ui: 'Poppins'/);
  assert.doesNotMatch(css, /https?:|googleapis|Lora|Inter/);
  for (const u of css.matchAll(/url\("([^"]+)"\)/g)) {
    const r = await app.inject({ url: u[1]! });
    assert.equal(r.statusCode, 200, u[1]);
    assert.equal(r.rawPayload.subarray(0, 4).toString("latin1"), "wOF2");
  }
  const mala = construirMarca({ tipografia: { combinacion: "comic" } }, ".", "t");
  assert.match(mala.advertencias.join(""), /combinacion: "comic" no existe/);
  assert.deepEqual(mala.tipografia, {});
  // Avanzado: una familia del catálogo reemplaza solo los títulos.
  const mix = construirMarca({ tipografia: { combinacion: "cafe", titulos: { familia: "Oswald" } } }, ".", "t");
  assert.equal(mix.tipografia.titulos?.familia, "Oswald");
  assert.equal(mix.tipografia.texto?.familia, "Lora");
});

test("catálogo: 15 familias en marca/fuentes/, cada combinación existe y el total cabe en el tope", async () => {
  const { FAMILIAS, COMBINACIONES, TOPE_FUENTES_BYTES } = await import("./fuentes.ts");
  assert.equal(Object.keys(FAMILIAS).length, 15);
  assert.ok(FAMILIAS["Figtree"] && FAMILIAS["Bricolage Grotesque"]);
  let total = 0;
  for (const f of Object.values(FAMILIAS)) for (const a of f.archivos) total += readFileSync(new URL(`../../${a.ruta ?? `marca/fuentes/${a.archivo}`}`, import.meta.url)).length;
  assert.ok(total <= TOPE_FUENTES_BYTES, `${total} bytes`);
  const n = Object.keys(COMBINACIONES).length;
  assert.ok(n >= 6 && n <= 8);
  for (const c of Object.values(COMBINACIONES)) assert.ok(FAMILIAS[c.titulos] && FAMILIAS[c.texto], c.nombre);
  const { app } = appCon({});
  const html = (await app.inject({ url: "/marca/muestras" })).body;
  assert.equal((html.match(/class="muestra"/g) ?? []).length, n);
  assert.match(html, /\$203\.50/);
  assert.doesNotMatch(html, /googleapis\.com\/css|https:\/\/fonts/);
});

test("token desconocido o color inválido se ignora con advertencia", () => {
  const m = construirMarca({ colores: { dia: { inventado: "#fff", primario: "red; background:url(x)", fondo: "#ffffff", tinta: 5 }, rara: {} } }, ".", "t");
  assert.deepEqual(m.colores.dia, { fondo: "#ffffff" });
  const t = m.advertencias.join("\n");
  assert.match(t, /inventado: token desconocido/);
  assert.match(t, /primario: no es un valor válido/);
  assert.match(t, /tinta: no es un valor válido/);
  assert.match(t, /colores\.rara: grupo desconocido/);
});

test("inyección en valores: se ignora y el CSS no se puede cerrar", async () => {
  const mal = ["red}</style><script>alert(1)</script>", "#fff;}body{display:none", "url(javascript:1)", "var(--x);}"];
  for (const v of mal) assert.equal(esColorValido(v), false, v);
  const d = carpeta({ "m.json": JSON.stringify({ nombre: "A</style><script>x</script>", colores: { dia: { primario: mal[0], fondo: mal[1] } }, tipografia: { texto: { familia: 'x"}body{' } } }) });
  const { app, marca } = appCon({ MESA_MARCA: join(d, "m.json") });
  assert.equal(marca.nombre, "Mesa");
  const css = (await app.inject({ url: "/marca.css" })).body;
  assert.doesNotMatch(css, /script|body\{|display: ?none/);
  assert.ok(marca.advertencias.length >= 4);
  // El nombre que sí pasa se escapa en el HTML.
  const ok = appCon({ MESA_MARCA: join(carpeta({ "m.json": JSON.stringify({ nombre: "Tacos & \"Más\"" }) }), "m.json") });
  assert.match((await ok.app.inject({ url: "/panel" })).body, /Tacos &#38; &#34;Más&#34;/);
});

test("SVG con script, on*=, javascript: o recursos externos se rechaza", () => {
  for (const mal of [
    '<svg viewBox="0 0 1 1"><script>alert(1)</script></svg>',
    '<svg viewBox="0 0 1 1" onload="x()"></svg>',
    '<svg viewBox="0 0 1 1"><a href="javascript:alert(1)"><rect/></a></svg>',
    '<svg viewBox="0 0 1 1"><image href="https://x.invalido/a.png"/></svg>',
    '<svg viewBox="0 0 1 1"><foreignObject/></svg>',
  ]) {
    const d = carpeta({ "l.svg": mal });
    const m = construirMarca({ logo: "l.svg" }, d, "t");
    assert.equal(m.logo, null, mal);
    assert.match(m.advertencias.join("\n"), /logo: el SVG se rechazó/);
  }
  assert.ok(construirMarca({ logo: "l.svg" }, carpeta({ "l.svg": SVG_OK }), "t").logo);
  assert.ok(construirMarca({ logo: "l.png" }, carpeta({ "l.png": PNG }), "t").logo);
});

test("logo muy grande, de otro tipo, falso o fuera de la carpeta se rechaza", () => {
  const grande = construirMarca({ logo: "l.png" }, carpeta({ "l.png": Buffer.concat([PNG, Buffer.alloc(MAX_LOGO_BYTES)]) }), "t");
  assert.equal(grande.logo, null);
  assert.match(grande.advertencias.join("\n"), /el máximo es 200 KB/);
  assert.equal(construirMarca({ logo: "l.png" }, carpeta({ "l.png": "no soy png" }), "t").logo, null);
  assert.equal(construirMarca({ logo: "l.gif" }, carpeta({ "l.gif": "GIF89a" }), "t").logo, null);
  assert.equal(construirMarca({ logo: "../etc/passwd" }, carpeta({}), "t").logo, null);
  assert.equal(construirMarca({ logo: "/etc/passwd" }, carpeta({}), "t").logo, null);
});

test("archivo de marca roto o inexistente: arranca con la marca por omisión y advierte", async () => {
  const roto = carpeta({ "m.json": "{ no es json" });
  for (const ruta of [join(roto, "m.json"), join(roto, "no-existe.json")]) {
    const { app, marca } = appCon({ MESA_MARCA: ruta });
    assert.equal(marca.nombre, "Mesa");
    assert.match(marca.advertencias[0]!, /No pude cargar la marca/);
    assert.equal((await app.inject({ url: "/panel" })).statusCode, 200);
  }
  assert.match(construirMarca([], ".", "t").advertencias[0]!, /debe ser un objeto/);
});

test("fuentes .woff2 locales: se declaran con @font-face y se sirven; un archivo falso se ignora", async () => {
  const woff = Buffer.concat([Buffer.from("wOF2"), Buffer.alloc(16)]);
  const d = carpeta({
    "f/a.woff2": woff, "f/falso.woff2": "texto",
    "m.json": JSON.stringify({ tipografia: { titulos: { familia: "Mi Fuente", archivos: [{ archivo: "f/a.woff2", peso: 800 }, { archivo: "f/falso.woff2", peso: 400 }] } } }),
  });
  const { app, marca } = appCon({ MESA_MARCA: join(d, "m.json") });
  const css = (await app.inject({ url: "/marca.css" })).body;
  const url = /url\("(\/marca\/fuentes\/[0-9a-f]+\.woff2)"\)/.exec(css)?.[1];
  assert.ok(url);
  assert.match(css, /font-weight: 800/);
  assert.equal((css.match(/@font-face/g) ?? []).length, 1);
  assert.match(marca.advertencias.join("\n"), /no es un WOFF2 válido/);
  const f = await app.inject({ url: url! });
  assert.equal(f.headers["content-type"], "font/woff2");
  assert.equal((await app.inject({ url: "/marca/fuentes/otro.woff2" })).statusCode, 404);
});

test("nombre que sugiere un producto oficial de Pey, CoDi o Banxico se rechaza", () => {
  for (const n of ["Pey Pay", "Banxico Café", "CoDi Tacos", "Banco de México", "P3Y", "Рey", "C0D1", "B4nx1co", "bancodemexico"]) {
    const m = construirMarca({ nombre: n }, ".", "t");
    assert.equal(m.nombre, "Mesa", n);
    assert.match(m.advertencias.join(""), /No puede parecer Pey, CoDi o Banxico/);
  }
});

test("sucursal opcional en marca.json: se guarda, se muestra bajo el nombre y vacía no deja nada", () => {
  const m = construirMarca({ nombre: "La Cigarra Zurda", sucursal: "  Roma Norte " }, ".", "t");
  assert.equal(m.sucursal, "Roma Norte");
  assert.match(cabeceraHtml(m), /<span class="m-marca__nombre">La Cigarra Zurda<\/span><span class="m-marca__sucursal">Roma Norte<\/span>/);
  for (const v of [undefined, "", "   ", null]) {
    const x = construirMarca({ nombre: "La Cigarra Zurda", sucursal: v }, ".", "t");
    assert.equal(x.sucursal, "");
    assert.doesNotMatch(cabeceraHtml(x), /sucursal/);
  }
  for (const mala of ["Centro <b>", "Sucursal CoDi", "x".repeat(41), 5]) {
    const x = construirMarca({ nombre: "La Cigarra Zurda", sucursal: mala }, ".", "t");
    assert.equal(x.sucursal, "", String(mala));
    assert.match(x.advertencias.join(""), /sucursal:/);
  }
});

test("contraste: la paleta de Mesa pasa AA y una marca con poco contraste avisa los pares", () => {
  assert.deepEqual(revisarContraste({ dia: {}, noche: {} }), []);
  const m = construirMarca({ colores: { dia: { tinta: "#cccccc" } } }, ".", "t");
  const t = m.advertencias.filter((a) => a.startsWith("Contraste bajo"));
  assert.ok(t.some((a) => a.includes("--tinta sobre --fondo")));
  assert.equal(m.colores.dia.tinta, "#cccccc"); // no bloquea
  assert.ok(Math.abs(contraste(leerColor("#000")!, leerColor("#fff")!) - 21) < 0.01);
});

test("marca de ejemplo del repo carga completa y sin advertencias", () => {
  const m = cargarMarca({ MESA_MARCA: new URL("../../marca/ejemplos/cigarra-zurda/marca.json", import.meta.url).pathname });
  assert.deepEqual(m.advertencias, []);
  assert.equal(m.nombre, "La Cigarra Zurda");
  assert.equal(m.tipografia.combinacion, "bistro");
  assert.ok(m.logo);
});
