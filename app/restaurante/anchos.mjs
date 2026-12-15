// Comprueba que /restaurante no tiene scroll horizontal ni contenido cortado a varios anchos, en Día y Noche, y que ningún icono de botón es gigante.
// No es parte de `npm test`. Uso:  PLAYWRIGHT_DIR=/ruta/a/node_modules/.. node app/restaurante/anchos.mjs [carpeta]
// Levanta la app en un puerto libre con base en memoria y token falso: no usa .env, Pey ni el servidor real.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { abrirDb } from "../../src/db.ts";
import { crearApp } from "../../src/app.ts";

const require = createRequire((process.env.PLAYWRIGHT_DIR ?? process.cwd()) + "/");
const { chromium } = require("playwright");
const salida = process.argv[2] ?? "capturas-restaurante";
mkdirSync(salida, { recursive: true });
const ANCHOS = [390, 768, 1180, 1366];
const TEMAS = ["dia", "noche"];

const PANEL = "panel-falso-solo-para-pruebas", REST = "restaurante-falso-solo-para-pruebas";
const app = crearApp(abrirDb(":memory:"), {
  panelToken: PANEL,
  restaurante: { token: REST, pey: { modo: "doble", medio: "qr", apiKey: false, secretoWebhook: false, urlPublica: null }, webhookPos: { url: "https://pos.ejemplo.test/hook", secreto: "secreto-falso" } },
});
await app.listen({ port: 0, host: "127.0.0.1" });
const base = `http://127.0.0.1:${app.server.address().port}`;
const api = async (m, r, c, h) => (await fetch(base + "/api" + r, { method: m, headers: { ...h, ...(c ? { "Content-Type": "application/json" } : {}) }, body: c ? JSON.stringify(c) : undefined })).json();
const rest = { "X-Restaurante-Token": REST }, mesero = { "X-Panel-Token": PANEL };

const medir = () => {
  const W = window.innerWidth, malos = [];
  if (document.documentElement.scrollWidth > W) malos.push(`documento scrollWidth ${document.documentElement.scrollWidth} > ${W}`);
  for (const el of document.querySelectorAll("body *")) {
    if (el.closest("[hidden], .m-oculto") || (el.closest("svg") && el.tagName !== "svg")) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none") continue;
    const nombre = el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).join(".") : "") + ` "${(el.textContent || "").trim().slice(0, 24)}"`;
    if (el.closest(".tabla-scroll") && !el.classList.contains("tabla-scroll")) continue; // las tablas anchas se desplazan dentro de su caja
    if (r.right > W + 0.5 || r.left < -0.5) malos.push(`fuera: ${nombre} [${Math.round(r.left)}..${Math.round(r.right)}]`);
    else if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && !["svg", "html", "body"].includes(el.tagName.toLowerCase()) && cs.display !== "inline" && !el.classList.contains("tabla-scroll")) malos.push(`cortado: ${nombre} scrollWidth ${el.scrollWidth} > ${el.clientWidth}`);
  }
  for (const i of document.querySelectorAll(".m-boton svg")) { const r = i.getBoundingClientRect(); if (r.width > 32 || r.height > 32) malos.push(`icono gigante en botón: ${Math.round(r.width)}x${Math.round(r.height)}`); }
  for (const b of document.querySelectorAll(".m-boton")) { if (b.closest("[hidden]")) continue; const r = b.getBoundingClientRect(); if (r.height > 80) malos.push(`botón alto: ${Math.round(r.height)}px "${b.textContent.trim().slice(0, 20)}"`); }
  return malos;
};

const nav = await chromium.launch();
let fallos = 0, total = 0;
try {
  const p = await (await nav.newContext({ viewport: { width: 1180, height: 820 }, locale: "es-MX", timezoneId: "America/Mexico_City" })).newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(e.message));
  const barrido = async (id) => {
    for (const tema of TEMAS) for (const w of ANCHOS) {
      await p.setViewportSize({ width: w, height: 800 });
      await p.evaluate((t) => document.documentElement.setAttribute("data-theme", t), tema);
      await p.waitForTimeout(60);
      const malos = await p.evaluate(medir);
      total++;
      if (malos.length) { fallos++; console.log(`FALLA ${id} ${tema} ${w}px:`, malos.slice(0, 6)); }
      await p.screenshot({ path: join(salida, `${id}-${tema}-${w}.png`), fullPage: true });
    }
    await p.setViewportSize({ width: 1180, height: 820 });
  };

  // Datos: menú con nombres largos, una mesa cerrada con platillos del menú y un pago por CoDi (doble) y otro tradicional.
  const nombres = [["Tacos al pastor con piña y cebolla de la casa", 8550, "Platos fuertes"], ["Agua de horchata", 3500, "Bebidas"], ["Flan napolitano", 6000, "Postres"]];
  const menu = [];
  for (const [nombre, precioCentavos, categoria] of nombres) menu.push((await api("POST", "/restaurante/menu", { nombre, precioCentavos, categoria }, rest)).platillo);
  const mesa = (await api("POST", "/mesas", { nombre: "Cumpleaños de la familia Hernández-Villanueva en terraza", comensalesEsperados: 2 }, mesero)).mesa.id;
  for (const m of menu) await api("POST", `/mesas/${mesa}/articulos`, { menuId: m.id }, mesero);
  const det = await api("GET", `/mesas/${mesa}`);
  const com = [];
  for (const n of ["Ana", "Beto"]) com.push((await api("POST", `/mesas/${mesa}/comensales`, { nombre: n })).comensal.id);
  for (const a of det.articulos) await fetch(`${base}/api/mesas/${mesa}/comensales/${com[0]}/reclamos/${a.id}`, { method: "PUT" });
  await api("POST", `/mesas/${mesa}/comensales/${com[0]}/listo`);
  const cobros = (await api("GET", `/mesas/${mesa}`)).cobros;
  for (const c of cobros) app.servicio.registrarPago(c.id, "e-" + c.id, {});

  await p.goto(base + "/restaurante");
  await barrido("01-acceso");
  await p.fill("#token", REST);
  await p.click("button[type=submit]");
  await p.waitForSelector(".cifra");
  await barrido("02-adopcion");
  await p.click("button.m-chip:has-text('Platillos')");
  await p.waitForSelector(".tabla, .cifra__valor:has-text('Sin datos')");
  await barrido("03-platillos");
  await p.click("button.m-chip:has-text('Menú')");
  await p.waitForSelector("#m-precio");
  await p.waitForSelector(".tabla");
  await barrido("04-menu");
  // CSV con errores y con filas válidas
  await p.fill("#csv", "nombre,precio,categoria,activo\nPozole,120.00,Platos fuertes,sí\nSin precio,,Bebidas,sí");
  await p.click("button:has-text('Revisar antes de guardar')");
  await p.waitForSelector(".fila-error");
  await barrido("05-csv-revision");
  // Edición de un platillo
  await p.click("button:has-text('Editar') >> nth=0");
  await barrido("06-menu-editando");
  await p.click("button.m-chip:has-text('Conexiones')");
  await p.waitForSelector("text=Pey (cobros CoDi)");
  await barrido("07-conexiones");
  if (errores.length) { console.log("errores de página:", errores); fallos++; }
} finally {
  await nav.close();
  await app.close();
}
console.log(`comprobaciones: ${total}, fallas: ${fallos}`);
process.exitCode = fallos ? 1 : 0;
