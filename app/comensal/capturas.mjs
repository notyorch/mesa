// Recorre la app del comensal en un Chrome real (headless, vista de celular) contra el API real del repo
// y guarda una captura por pantalla. Uso: node app/comensal/capturas.mjs <carpeta-de-salida>
// Variable CHROME_BIN para elegir el navegador. Sin Pey: el puerto de cobros es un doble de prueba.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, mkdtempSync, readdirSync, existsSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import { join } from "node:path";
import { abrirDb } from "../../src/db.ts";
import { crearApp } from "../../src/app.ts";

const salida = process.argv[2] ?? "capturas";
mkdirSync(salida, { recursive: true });
const TOKEN = "token-de-prueba";
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

function buscarChrome() {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
  const raiz = join(homedir(), ".cache", "ms-playwright");
  if (existsSync(raiz)) for (const d of readdirSync(raiz).sort().reverse()) {
    const p = join(raiz, d, "chrome-linux64", "chrome");
    if (d.startsWith("chromium-") && existsSync(p)) return p;
  }
  return "chromium";
}

// ----- servidor con el API real -----
const desfase = { ms: 0 };
const reloj = () => new Date(Date.now() + desfase.ms);
const doble = {
  async crearCobro(p) { return { peyId: `doble-${p.cobroId}`, enlace: `https://pago.invalido/c/${p.cobroId}`, qr: `https://qr.invalido/codi?ref=${p.cobroId}&monto=${p.montoCentavos}&concepto=${encodeURIComponent(p.concepto)}` }; },
  async cancelarCobro() {},
};
const app = crearApp(abrirDb(":memory:"), { panelToken: TOKEN, reloj, puerto: doble });
const appSinPey = crearApp(abrirDb(":memory:"), { panelToken: TOKEN, reloj });
await app.listen({ port: 0, host: "127.0.0.1" }); await appSinPey.listen({ port: 0, host: "127.0.0.1" });
const url = (a) => `http://127.0.0.1:${a.server.address().port}`;
const http = async (a, metodo, ruta, cuerpo, cab = {}) => {
  const r = await fetch(url(a) + ruta, { method: metodo, headers: { ...(cuerpo ? { "content-type": "application/json" } : {}), ...cab }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  return r.json();
};
async function nuevaMesa(a, nombre, lista) {
  const r = await http(a, "POST", "/api/mesas", { nombre, articulos: lista.map(([n, m]) => ({ nombre: n, montoCentavos: m })) }, { "x-panel-token": TOKEN });
  return { id: r.mesa.id, art: Object.fromEntries(r.articulos.map((x) => [x.nombre, x.id])) };
}
const unir = async (a, mesa, nombre) => (await http(a, "POST", `/api/mesas/${mesa}/comensales`, { nombre })).comensal.id;
const reclamar = (a, mesa, c, art) => http(a, "PUT", `/api/mesas/${mesa}/comensales/${c}/reclamos/${art}`);
const TRIO = [["Tacos", 12000], ["Hamburguesa", 15000], ["Ensalada", 11000], ["Nachos", 9000], ["Postre", 6000]];

// ----- Chrome por CDP -----
const dir = mkdtempSync(join(tmpdir(), "mesa-chrome-"));
const chrome = spawn(buscarChrome(), ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=9333", `--user-data-dir=${dir}`, "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
let ws;
for (let i = 0; i < 50 && !ws; i++) {
  try { const l = await (await fetch("http://127.0.0.1:9333/json/list")).json(); ws = l.find((t) => t.type === "page")?.webSocketDebuggerUrl; } catch { await espera(200); }
}
if (!ws) { chrome.kill(); throw new Error("No arrancó Chrome."); }
const sock = new WebSocket(ws);
await new Promise((ok) => sock.addEventListener("open", ok, { once: true }));
let n = 0; const pend = new Map(); const problemas = [];
sock.addEventListener("message", (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); }
  else if (d.method === "Runtime.exceptionThrown") problemas.push(`excepción: ${d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text}`);
  else if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") problemas.push(`consola: ${d.params.args.map((a) => a.value ?? a.description).join(" ")}`);
  else if (d.method === "Network.loadingFailed") problemas.push(`red: ${d.params.errorText} ${d.params.requestId}`);
});
const cdp = (method, params = {}) => new Promise((ok, no) => { const id = ++n; pend.set(id, (d) => (d.error ? no(new Error(JSON.stringify(d.error))) : ok(d.result))); sock.send(JSON.stringify({ id, method, params })); });
const js = async (expr) => { const r = await cdp("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? "error en la página"); return r.result.value; };
await cdp("Runtime.enable"); await cdp("Page.enable"); await cdp("Network.enable");
await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
const ir = async (u) => { await cdp("Page.navigate", { url: u }); await espera(600); };
const cuando = async (cond, que, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(cond)) return; await espera(100); } throw new Error(`No apareció: ${que}\n${(await js("document.body.innerText")).slice(0, 600)}`); };
const texto = () => js("document.body.innerText");
const hay = (t) => cuando(`document.body.innerText.includes(${JSON.stringify(t)})`, t);
const toca = (t, sel = "button, a") => js(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.innerText.trim().includes(${JSON.stringify(t)})); if (!e) throw new Error("no hay botón: ${t}"); e.click(); return true; })()`);
const foto = async (nombre) => { const r = await cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: true }); writeFileSync(join(salida, `${nombre}.png`), Buffer.from(r.data, "base64")); console.log("captura", nombre); };
const verifica = (ok, msg) => { if (!ok) throw new Error(`Falló: ${msg}`); console.log("ok:", msg); };

try {
  // === 1. Mesa con Pey de mentiras: flujo de Ana ===
  const M = await nuevaMesa(app, "Mesa 4", TRIO);
  const beto = await unir(app, M.id, "Beto"), carla = await unir(app, M.id, "Carla");
  await reclamar(app, M.id, beto, M.art.Hamburguesa); await reclamar(app, M.id, carla, M.art.Ensalada); await reclamar(app, M.id, beto, M.art.Nachos);
  await ir(`${url(app)}/m/${M.id}`);
  await hay("¡Hola! Estás en la Mesa 4"); await foto("01-unirse");
  await js(`(() => { const i = document.getElementById("nombre"); i.value = "Ana"; i.dispatchEvent(new Event("input")); })()`);
  await toca("Entrar a la mesa");
  await hay("¿Qué te comiste?"); await foto("02-eligiendo-vacio");
  await toca("Tacos", ".m-platillo"); await cuando(`document.querySelector('.m-platillo[aria-pressed="true"]')`, "Tacos reclamado");
  await toca("Nachos", ".m-platillo"); await hay("Tú y Beto");
  await hay("$185.00"); verifica((await texto()).includes("Tu parte hasta ahora"), "Ana ve consumo $185.00 (R1-R3, backend)");
  await foto("03-eligiendo");
  // compartido por toda la mesa y de vuelta
  await js(`document.querySelector(".m-mas > summary").click()`);
  await foto("03b-para-toda-la-mesa");
  await toca("Revisar mi total"); await hay("Total a pagar"); verifica((await texto()).includes("$203.50"), "total $203.50 con propina 10%"); await foto("04-total");
  await toca("15%", ".m-chip"); await hay("$212.75"); verifica(true, "propina 15% → $212.75");
  await toca("Otra", ".m-chip"); await js(`(() => { const i = document.getElementById("otra"); i.value = "-5"; i.dispatchEvent(new Event("change")); })()`);
  await hay("La propina no puede ser menor a $0.00."); await foto("04b-propina-error");
  await js(`(() => { const i = document.getElementById("otra"); i.value = "0"; i.dispatchEvent(new Event("change")); })()`);
  await hay("$185.00"); verifica(!(await texto()).includes("$203.50"), "propina en $0 → total $185.00");
  await toca("10%", ".m-chip"); await hay("$203.50");
  await toca("Listo, generar mi cobro"); await hay("Paga tu parte"); await hay("Pagar con mi banco");
  verifica(await js(`document.querySelector('a.m-boton--primario').href.startsWith("https://pago.invalido/")`), "botón 'Pagar con mi banco' con el enlace del cobro");
  await foto("05-pagar");
  await toca("Mostrar QR para otro celular"); await cuando(`document.querySelector(".m-qr svg")`, "QR dibujado"); await foto("05b-qr");
  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
  await js(`window.Mesa.tema("noche")`); await foto("05c-pagar-noche"); await js(`window.Mesa.tema("dia")`);
  await cdp("Emulation.setEmulatedMedia", { features: [] });
  // editar de nuevo (R9) y volver a Listo
  await toca("Cancelar mi cobro y editar"); await hay("Tu total"); await toca("Listo, generar mi cobro"); await hay("Paga tu parte");

  const est = (await http(app, "GET", `/api/mesas/${M.id}`));
  const cobro = (id) => est.cobros.find((c) => c.comensalId === id);
  const ana = est.comensales.find((c) => c.nombre === "Ana").id;
  for (const q of [beto, carla]) await http(app, "POST", `/api/mesas/${M.id}/comensales/${q}/listo`);
  const cobros = (await http(app, "GET", `/api/mesas/${M.id}`)).cobros.filter((c) => c.estado === "pendiente");
  const deQuien = (id) => cobros.find((c) => c.comensalId === id);
  app.servicio.registrarPago(deQuien(ana).id, "ev-ana", { montoCentavos: 20350 });
  await hay("¡Listo, pagaste tu parte!"); await hay("Beto"); await foto("06-pagado");
  app.servicio.registrarPago(deQuien(beto).id, "ev-beto", { montoCentavos: 23650 });
  await hay("Pagado $440.00"); verifica(true, "Beto pagó y Ana lo ve sin recargar");
  desfase.ms += 11 * 60_000; app.servicio.expirarVencidos();
  await hay("A Carla se le venció su cobro"); await foto("07-faltante-cubrir");
  await toca("Cubrir esta parte"); await hay("La parte de Carla"); await foto("08-pagar-cobertura");
  const cob = (await http(app, "GET", `/api/mesas/${M.id}`)).cobros.find((c) => c.cubreCobroId);
  app.servicio.registrarPago(cob.id, "ev-cob", { montoCentavos: 14300 });
  await hay("La mesa está cerrada"); await foto("09-cerrada");
  void cobro;

  // === 2. Cobro vencido propio ===
  const V = await nuevaMesa(app, "Mesa 5", TRIO);
  await ir(`${url(app)}/m/${V.id}`); await hay("¡Hola!");
  await js(`(() => { const i = document.getElementById("nombre"); i.value = "Dana"; i.dispatchEvent(new Event("input")); })()`);
  await toca("Entrar a la mesa"); await hay("¿Qué te comiste?"); await toca("Tacos", ".m-platillo"); await cuando(`document.querySelector('.m-platillo[aria-pressed="true"]')`, "reclamado"); await toca("Revisar mi total"); await hay("Total a pagar"); await toca("Listo, generar mi cobro"); await hay("Paga tu parte");
  desfase.ms += 11 * 60_000; app.servicio.expirarVencidos();
  await hay("Tu cobro venció"); await foto("10-vencido");
  await toca("Generar un cobro nuevo"); await hay("Paga tu parte"); verifica(true, "Dana genera un cobro nuevo tras vencer");

  // === 3. Sin Pey: aviso honesto ===
  const S = await nuevaMesa(appSinPey, "Mesa 6", TRIO);
  await ir(`${url(appSinPey)}/m/${S.id}`); await hay("¡Hola!");
  await js(`(() => { const i = document.getElementById("nombre"); i.value = "Eli"; i.dispatchEvent(new Event("input")); })()`);
  await toca("Entrar a la mesa"); await hay("¿Qué te comiste?"); await toca("Tacos", ".m-platillo"); await cuando(`document.querySelector('.m-platillo[aria-pressed="true"]')`, "reclamado"); await toca("Revisar mi total"); await hay("Total a pagar"); await toca("Listo, generar mi cobro");
  await hay("no trae enlace ni QR"); verifica(!(await js(`!!document.querySelector("a.m-boton--primario")`)), "sin Pey no hay botón de pago falso"); await foto("11-sin-pey");

  // === 4. Mesa inexistente y sin conexión ===
  await ir(`${url(app)}/m/noexiste`); await hay("Esta mesa ya no está abierta"); await foto("12-mesa-no-existe");
  await ir(`${url(app)}/m/${M.id}`); await hay("La mesa está cerrada");
  await cdp("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await js(`window.dispatchEvent(new Event("offline"))`); await hay("Sin conexión"); await foto("13-sin-conexion");
  await cdp("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  console.log(problemas.length ? `Problemas del navegador:\n${[...new Set(problemas)].join("\n")}` : "Sin errores en la consola del navegador.");
} finally {
  sock.close(); chrome.kill(); app.server.closeAllConnections(); appSinPey.server.closeAllConnections(); await app.close(); await appSinPey.close();
}
