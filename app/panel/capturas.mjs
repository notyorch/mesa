// Recorre el panel en un navegador real y guarda capturas. No es parte de `npm test`: necesita Playwright,
// que no es dependencia del repo. Uso:  PLAYWRIGHT_DIR=/ruta/a/node_modules node app/panel/capturas.mjs [carpeta]
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { abrirDb } from "../../src/db.ts";
import { crearApp } from "../../src/app.ts";

const require = createRequire((process.env.PLAYWRIGHT_DIR ?? process.cwd()) + "/");
const { chromium } = require("playwright");
const salida = process.argv[2] ?? "capturas";
mkdirSync(salida, { recursive: true });

const TOKEN = "token-falso-solo-para-pruebas";
const reloj = { t: Date.now() };
const app = crearApp(abrirDb(":memory:"), { panelToken: TOKEN, reloj: () => new Date(reloj.t) });
await app.listen({ port: 0, host: "127.0.0.1" });
const base = `http://127.0.0.1:${app.server.address().port}`;
const api = async (m, r, c, t = "") => (await fetch(base + "/api" + r, { method: m, headers: { ...(t ? { "X-Panel-Token": t } : {}), ...(c ? { "Content-Type": "application/json" } : {}) }, body: c ? JSON.stringify(c) : undefined })).json();

const nav = await chromium.launch();
const problemas = [];
try {
  const ctx = await nav.newContext({ viewport: { width: 1180, height: 820 }, locale: "es-MX", timezoneId: "America/Mexico_City", permissions: ["clipboard-read", "clipboard-write"] });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => problemas.push(`pageerror: ${e.message}`));
  p.on("console", (m) => { if (["error", "warning"].includes(m.type())) problemas.push(`${m.type()}: ${m.text()}`); });
  p.on("requestfailed", (r) => problemas.push(`fallo: ${r.url()}`));
  const externas = [];
  p.on("request", (r) => { if (!r.url().startsWith(base) && !r.url().startsWith("data:")) externas.push(r.url()); });
  const foto = (n) => p.screenshot({ path: join(salida, `${n}.png`) });
  const lee = (sel) => p.locator(sel).first().innerText();

  // 1. Acceso: token malo, luego bueno
  await p.goto(base + "/panel");
  await foto("01-acceso");
  await p.fill("#token", "token-equivocado");
  await p.click("button[type=submit]");
  await p.waitForSelector("[role=alert]:not([hidden])");
  console.log("error de token:", await lee("form [role=alert]"));
  await p.fill("#token", TOKEN);
  await p.click("button[type=submit]");

  // 2. Abrir mesa
  await p.waitForSelector("#nombre-mesa");
  await p.click("button[type=submit]");
  console.log("nombre vacío:", await lee("#nombre-mesa-error"));
  await p.fill("#nombre-mesa", "Mesa 7");
  await p.fill("#esperados", "3");
  await foto("02-abrir");
  await p.click("button[type=submit]");
  await p.waitForSelector("dialog[open] .m-qr svg");
  await foto("03-qr");
  const enlace = await lee("dialog .enlace-mesa");
  console.log("enlace del QR:", enlace);
  await p.keyboard.press("Escape");

  // 3. Capturar artículos
  const cap = async (n, m) => { await p.fill("#art-nombre", n); await p.fill("#art-monto", m); await p.click("form button[type=submit]"); await p.waitForSelector(`.cuenta__articulo:has-text("${n}")`); };
  await p.fill("#art-nombre", "Tacos"); await p.fill("#art-monto", "abc"); await p.click("form button[type=submit]");
  console.log("monto inválido:", await lee("#art-monto-error"));
  await p.fill("#art-monto", "120");
  await p.click("form button[type=submit]");
  await p.waitForSelector('.cuenta__articulo:has-text("Tacos")');
  await cap("Hamburguesa", "150"); await cap("Ensalada", "110"); await cap("Nachos", "90"); await cap("Postre", "60"); await cap("Agua", "1");
  await p.locator('.cuenta__articulo:has-text("Agua") button:has-text("Corregir")').click();
  await p.fill("#art-monto", "35.50");
  await p.click("form button[type=submit]");
  await p.waitForSelector('.cuenta__articulo:has-text("$35.50")');
  await p.locator('.cuenta__articulo:has-text("Agua") button:has-text("Borrar")').click();
  await p.waitForFunction(() => !document.body.innerText.includes("Agua"));
  await foto("04-cuenta-capturada");

  // 4. Comensales por el API real (sin recargar el panel: debe reaccionar solo)
  const mesa = new URL(p.url()).searchParams.get("mesa");
  const d0 = await api("GET", `/mesas/${mesa}`);
  const art = Object.fromEntries(d0.articulos.map((a) => [a.nombre, a.id]));
  const com = {};
  for (const n of ["Ana", "Beto", "Carla"]) com[n] = (await api("POST", `/mesas/${mesa}/comensales`, { nombre: n })).comensal.id;
  for (const [q, a] of [["Ana", "Tacos"], ["Beto", "Hamburguesa"], ["Carla", "Ensalada"], ["Ana", "Nachos"], ["Beto", "Nachos"]]) await api("PUT", `/mesas/${mesa}/comensales/${com[q]}/reclamos/${art[a]}`);
  await p.waitForSelector(".m-fila:has-text('Carla')");
  await foto("05-comensales-eligiendo");
  for (const n of ["Ana", "Beto", "Carla"]) await api("POST", `/mesas/${mesa}/comensales/${com[n]}/listo`);
  await p.waitForSelector("text=Falta $583.00");
  const filaAna = await p.locator(".m-fila:has-text('Ana')").elementHandle();
  const cobros = (await api("GET", `/mesas/${mesa}`)).cobros;
  const de = (n) => cobros.find((c) => c.comensalId === com[n]).id;
  await foto("06-cobros-generados");

  // 5. Ana paga: la misma fila cambia de estado (no se rehace)
  app.servicio.registrarPago(de("Ana"), "e1", {});
  await p.waitForSelector("text=Falta $379.50");
  console.log("fila de Ana sigue siendo el mismo nodo:", await filaAna.evaluate((el) => el.isConnected && el.getAttribute("data-estado") === "pagado"));
  console.log("anuncio:", await lee("#anuncios"));
  await foto("07-ana-pago");

  app.servicio.registrarPago(de("Beto"), "e2", {});
  await p.waitForSelector("text=Falta $143.00");

  // 6. Carla vence (10 min) y el mesero la cobra en efectivo
  reloj.t += 11 * 60_000;
  app.servicio.expirarVencidos();
  await p.waitForSelector(".m-alerta:has-text('Faltante: Carla')");
  await foto("08-faltante");
  await p.click("text=Cobrar de forma tradicional");
  await foto("09-confirmar-faltante");
  await p.keyboard.press("Enter");  // el foco quedó en "Efectivo": se elige con el teclado
  console.log("foco tras elegir:", await p.evaluate(() => document.activeElement?.textContent));
  await p.click("button:has-text('Ya cobré')");
  await p.waitForSelector(".panel__avisos .m-alerta[data-estado=resuelto]");
  await foto("10-faltante-resuelto");

  // 7. Con el faltante cobrado la mesa llega al 100 % y se cierra sola, sin recargar
  const antes = await p.evaluate(() => performance.timeOrigin);
  await p.waitForSelector("text=Mesa cerrada");
  console.log("sin recargar:", antes === (await p.evaluate(() => performance.timeOrigin)));
  console.log("banner:", await lee(".panel__col > .m-alerta[data-estado=resuelto]:not([hidden]) .m-alerta__titulo"));
  await foto("11-mesa-cerrada");

  // 8. Pago tardío con reembolso en otra mesa
  const m2 = (await api("POST", "/mesas", { nombre: "Mesa 8", articulos: [{ nombre: "Tacos", montoCentavos: 10000 }] }, TOKEN)).mesa.id;
  const c2 = (await api("POST", `/mesas/${m2}/comensales`, { nombre: "Luis" })).comensal.id;
  const a2 = (await api("GET", `/mesas/${m2}`)).articulos[0].id;
  await api("PUT", `/mesas/${m2}/comensales/${c2}/reclamos/${a2}`);
  await api("POST", `/mesas/${m2}/comensales/${c2}/listo`);
  const cobro2 = (await api("GET", `/mesas/${m2}`)).cobros[0].id;
  reloj.t += 11 * 60_000; app.servicio.expirarVencidos();
  await p.goto(`${base}/panel?mesa=${m2}`);
  await p.waitForSelector(".m-alerta:has-text('Faltante: Luis')");
  // el mesero ya lo cobró en efectivo y, después, llega el pago de Luis (tardío)
  await p.click("text=Cobrar de forma tradicional");
  await p.click("button[role=radio]:has-text('Tarjeta')");
  await p.click("button:has-text('Ya cobré')");
  await p.waitForSelector("text=Mesa cerrada");
  app.servicio.registrarPago(cobro2, "e3", {});
  await p.waitForTimeout(600);
  await foto("12-pago-tardio");
  console.log("alertas de reembolso:", await p.locator(".m-alerta:has-text('Reembolso pendiente')").count());

  // 9. Tableta a 1024 px y tema día
  await p.setViewportSize({ width: 1024, height: 768 });
  await p.goto(`${base}/panel?mesa=${mesa}`);
  await p.waitForSelector("text=Mesa cerrada");
  await foto("13-1024-noche");
  await p.click("button[aria-label='Cambiar tema']");
  await foto("14-1024-dia");

  console.log("peticiones externas:", externas.length ? externas : "ninguna");
} finally {
  await nav.close();
  await app.close();
}
console.log("problemas de consola:", problemas.length ? problemas : "ninguno");
