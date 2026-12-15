// Comprueba que el panel no tiene scroll horizontal ni contenido cortado a varios anchos, en Día y Noche.
// No es parte de `npm test`. Uso:  PLAYWRIGHT_DIR=/ruta/a/node_modules node app/panel/anchos.mjs [carpeta]
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { abrirDb } from "../../src/db.ts";
import { crearApp } from "../../src/app.ts";

const require = createRequire((process.env.PLAYWRIGHT_DIR ?? process.cwd()) + "/");
const { chromium } = require("playwright");
const salida = process.argv[2] ?? "capturas-anchos";
mkdirSync(salida, { recursive: true });
const ANCHOS = [320, 390, 768, 1024, 1180, 1366];
const TEMAS = ["dia", "noche"];

const TOKEN = "token-falso-solo-para-pruebas";
const reloj = { t: Date.now() };
const app = crearApp(abrirDb(":memory:"), { panelToken: TOKEN, reloj: () => new Date(reloj.t) });
await app.listen({ port: 0, host: "127.0.0.1" });
const base = `http://127.0.0.1:${app.server.address().port}`;
const api = async (m, r, c, t = "") => (await fetch(base + "/api" + r, { method: m, headers: { ...(t ? { "X-Panel-Token": t } : {}), ...(c ? { "Content-Type": "application/json" } : {}) }, body: c ? JSON.stringify(c) : undefined })).json();

// Mide: scroll horizontal del documento y elementos visibles que se salen de la pantalla o quedan cortados por su contenedor.
const medir = () => {
  const W = window.innerWidth, malos = [];
  const raiz = document.documentElement;
  if (raiz.scrollWidth > W) malos.push(`documento scrollWidth ${raiz.scrollWidth} > ${W}`);
  const raizDialogo = document.querySelector("dialog[open]");
  for (const el of document.querySelectorAll("body *")) {
    if (el.closest("[hidden], .m-oculto") || el.closest("svg") && el.tagName !== "svg") continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none") continue;
    const nombre = el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).join(".") : "") + ` "${(el.textContent || "").trim().slice(0, 24)}"`;
    if (r.right > W + 0.5 || r.left < -0.5) malos.push(`fuera: ${nombre} [${Math.round(r.left)}..${Math.round(r.right)}]`);
    else if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && !["svg", "html", "body"].includes(el.tagName.toLowerCase()) && cs.display !== "inline") malos.push(`cortado: ${nombre} scrollWidth ${el.scrollWidth} > ${el.clientWidth}`);
  }
  void raizDialogo;
  return malos;
};

const nav = await chromium.launch();
let fallos = 0, total = 0;
try {
  const ctx = await nav.newContext({ viewport: { width: 1180, height: 820 }, locale: "es-MX", timezoneId: "America/Mexico_City" });
  const p = await ctx.newPage();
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

  // Datos previos para "mesas recientes" (nombres largos a propósito)
  await api("POST", "/mesas", { nombre: "Cumpleaños de la familia Hernández-Villanueva en terraza", articulos: [{ nombre: "Tacos", montoCentavos: 12000 }] }, TOKEN);
  await api("POST", "/mesas", { nombre: "Mesa 2", articulos: [{ nombre: "Café", montoCentavos: 4500 }] }, TOKEN);

  await p.goto(base + "/panel");
  await barrido("01-acceso");
  await p.fill("#token", TOKEN);
  await p.click("button[type=submit]");
  await p.waitForSelector("#nombre-mesa");
  await p.waitForSelector(".reciente");
  await barrido("02-abrir-recientes");

  await p.fill("#nombre-mesa", "Mesa de cumpleaños número siete");
  await p.fill("#esperados", "3");
  await p.click("button[type=submit]");
  await p.waitForSelector("dialog[open] .m-qr svg");
  await barrido("03-qr");
  await p.keyboard.press("Escape");

  const cap = async (n, m) => { await p.fill("#art-nombre", n); await p.fill("#art-monto", m); await p.click("form button[type=submit]"); await p.waitForSelector(`.cuenta__articulo:has-text("${n}")`); };
  await cap("Tacos al pastor con piña y cebolla de la casa", "120");
  for (const [n, m] of [["Hamburguesa", "150"], ["Ensalada", "110"], ["Nachos", "90"], ["Postre", "60"]]) await cap(n, m);
  await barrido("04-cuenta");

  const mesa = new URL(p.url()).searchParams.get("mesa");
  const d0 = await api("GET", `/mesas/${mesa}`);
  const art = Object.fromEntries(d0.articulos.map((a) => [a.nombre, a.id]));
  const com = {};
  for (const n of ["Ana María de los Ángeles", "Beto", "Carla"]) com[n] = (await api("POST", `/mesas/${mesa}/comensales`, { nombre: n })).comensal.id;
  const [A, B, C] = Object.keys(com);
  const tacos = Object.keys(art).find((k) => k.startsWith("Tacos"));
  for (const [q, a] of [[A, tacos], [B, "Hamburguesa"], [C, "Ensalada"], [A, "Nachos"], [B, "Nachos"]]) await api("PUT", `/mesas/${mesa}/comensales/${com[q]}/reclamos/${art[a]}`);
  await p.waitForSelector(".m-fila:has-text('Carla')");
  for (const n of [A, B, C]) await api("POST", `/mesas/${mesa}/comensales/${com[n]}/listo`);
  await p.waitForSelector("text=Falta $583.00");
  await barrido("05-comensales-cobros");

  const cobros = (await api("GET", `/mesas/${mesa}`)).cobros;
  const de = (n) => cobros.find((c) => c.comensalId === com[n]).id;
  app.servicio.registrarPago(de(A), "e1", {});
  app.servicio.registrarPago(de(B), "e2", {});
  await p.waitForSelector("text=Falta $143.00");
  reloj.t += 11 * 60_000; app.servicio.expirarVencidos();
  await p.waitForSelector(".m-alerta:has-text('Faltante: Carla')");
  await barrido("06-faltante");

  await p.click("text=Marcar mesa como pagada");
  await p.waitForSelector("dialog[open]");
  await barrido("07-dialogo-pagada");
  await p.click("dialog[open] button[role=radio]:has-text('Tarjeta')");
  await p.click("button:has-text('Ya cobré')");
  await p.waitForSelector("text=Mesa cerrada");
  await barrido("08-cerrada-recibo");

  // Reembolso: pago tardío en una mesa ya cerrada
  const m2 = (await api("POST", "/mesas", { nombre: "Mesa 8", articulos: [{ nombre: "Tacos", montoCentavos: 10000 }] }, TOKEN)).mesa.id;
  const c2 = (await api("POST", `/mesas/${m2}/comensales`, { nombre: "Luis" })).comensal.id;
  const a2 = (await api("GET", `/mesas/${m2}`)).articulos[0].id;
  await api("PUT", `/mesas/${m2}/comensales/${c2}/reclamos/${a2}`);
  await api("POST", `/mesas/${m2}/comensales/${c2}/listo`);
  const cobro2 = (await api("GET", `/mesas/${m2}`)).cobros[0].id;
  reloj.t += 11 * 60_000; app.servicio.expirarVencidos();
  await p.goto(`${base}/panel?mesa=${m2}`);
  await p.waitForSelector(".m-alerta:has-text('Faltante: Luis')");
  await p.click("text=Marcar mesa como pagada");
  await p.click("dialog[open] button[role=radio]:has-text('Efectivo')");
  await p.click("button:has-text('Ya cobré')");
  await p.waitForSelector("text=Mesa cerrada");
  app.servicio.registrarPago(cobro2, "e3", {});
  await p.waitForSelector(".m-alerta:has-text('Reembolso pendiente')");
  await barrido("09-reembolso");
  if (errores.length) console.log("errores de página:", errores);
} finally {
  await nav.close();
  await app.close();
}
console.log(`comprobaciones: ${total}, fallas: ${fallos}`);
process.exitCode = fallos ? 1 : 0;
