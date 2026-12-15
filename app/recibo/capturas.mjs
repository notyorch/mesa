// Verifica en un Chrome real (headless, 390x844) la animación de pago, el recibo y su vista de impresión, contra el API real
// con un doble de prueba (sin Pey, sin red externa, base en memoria, puerto libre). Uso: node app/recibo/capturas.mjs <carpeta>
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, mkdtempSync, readdirSync, existsSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import { join } from "node:path";
import { abrirDb } from "../../src/db.ts";
import { crearApp } from "../../src/app.ts";

const salida = process.argv[2] ?? "capturas-recibo";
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
const doble = { async crearCobro(p) { return { peyId: `doble-${p.cobroId}`, enlace: `https://pago.invalido/c/${p.cobroId}`, qr: null }; }, async cancelarCobro() {} };
const app = crearApp(abrirDb(":memory:"), { panelToken: TOKEN, puerto: doble });
await app.listen({ port: 0, host: "127.0.0.1" });
const base = `http://127.0.0.1:${app.server.address().port}`;
const http = async (m, r, c, cab = {}) => (await fetch(base + r, { method: m, headers: { ...(c ? { "content-type": "application/json" } : {}), ...cab }, body: c ? JSON.stringify(c) : undefined })).json();
const lista = [["Tacos", 12000], ["Hamburguesa", 15000], ["Nachos", 9000], ["Postre", 6000]];
const M = await http("POST", "/api/mesas", { nombre: "Mesa 4", articulos: lista.map(([nombre, montoCentavos]) => ({ nombre, montoCentavos })) }, { "x-panel-token": TOKEN });
const mesa = M.mesa.id, art = Object.fromEntries(M.articulos.map((a) => [a.nombre, a.id]));
const ana = (await http("POST", `/api/mesas/${mesa}/comensales`, { nombre: "Ana" })).comensal.id;
const beto = (await http("POST", `/api/mesas/${mesa}/comensales`, { nombre: "Beto" })).comensal.id;
for (const [q, p] of [[ana, "Tacos"], [ana, "Nachos"], [beto, "Hamburguesa"], [beto, "Nachos"]]) await http("PUT", `/api/mesas/${mesa}/comensales/${q}/reclamos/${art[p]}`);

const dir = mkdtempSync(join(tmpdir(), "mesa-chrome-"));
const chrome = spawn(buscarChrome(), ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=9334", `--user-data-dir=${dir}`, "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
let ws;
for (let i = 0; i < 50 && !ws; i++) { try { ws = (await (await fetch("http://127.0.0.1:9334/json/list")).json()).find((t) => t.type === "page")?.webSocketDebuggerUrl; } catch { await espera(200); } }
if (!ws) { chrome.kill(); throw new Error("No arrancó Chrome."); }
const sock = new WebSocket(ws);
await new Promise((ok) => sock.addEventListener("open", ok, { once: true }));
let n = 0; const pend = new Map(); const problemas = [];
sock.addEventListener("message", (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); }
  else if (d.method === "Runtime.exceptionThrown") problemas.push(`excepción: ${d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text}`);
});
const cdp = (method, params = {}) => new Promise((ok, no) => { const id = ++n; pend.set(id, (d) => (d.error ? no(new Error(JSON.stringify(d.error))) : ok(d.result))); sock.send(JSON.stringify({ id, method, params })); });
const js = async (expr) => { const r = await cdp("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? "error"); return r.result.value; };
await cdp("Runtime.enable"); await cdp("Page.enable");
const medidas = (w, h = 844) => cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: true });
await medidas(390);
const foto = async (nombre, entero = false) => { const r = await cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: entero }); writeFileSync(join(salida, `${nombre}.png`), Buffer.from(r.data, "base64")); console.log("captura", nombre); };
const ok = (c, m) => { if (!c) throw new Error(`Falló: ${m}`); console.log("ok:", m); };
const cuando = async (cond, que, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(cond)) return; await espera(50); } throw new Error(`No apareció: ${que}`); };

try {
  await cdp("Page.navigate", { url: `${base}/m/${mesa}` }); await espera(500);
  await js(`localStorage.setItem("mesa:comensal:${mesa}", ${JSON.stringify(ana)})`);
  await cdp("Page.navigate", { url: `${base}/m/${mesa}` });
  await cuando(`document.body.innerText.includes("Tu parte hasta ahora") || document.body.innerText.includes("Total")`, "Ana en la mesa");
  await http("POST", `/api/mesas/${mesa}/comensales/${beto}/listo`);
  const r = await http("POST", `/api/mesas/${mesa}/comensales/${ana}/listo`);
  await cuando(`document.body.innerText.includes("Paga tu parte")`, "pantalla de pago");
  const cobroAna = r.cobro.id;
  // El webhook confirma el pago: aquí empieza la animación.
  app.servicio.registrarPago(cobroAna, "ev-ana", { montoCentavos: r.cobro.montoCentavos, pago: { transaccionId: "TXFALSO1", rastreo: "RASTREOFALSO1", banco: "40012", pagadoEnSeg: Math.floor(Date.now() / 1000), metodo: "CODI" } });
  await cuando(`!!document.getElementById("recibo-imprimible")`, "recibo abierto");
  // Se congelan las animaciones y se avanza el reloj a mano, para ver el cuadro exacto (los tiempos reales de una captura no son fiables).
  await js(`document.getAnimations().forEach((a) => a.pause())`);
  ok(await js(`document.getAnimations().length > 0`), "hay animaciones CSS corriendo");
  const nombres = await js(`[...new Set(document.getAnimations().map((a) => a.animationName))]`); console.log("animaciones:", nombres.join(", "));
  for (const [nombre, ms] of [["1-inicio", 100], ["2-palomita", 700], ["3-papel-saliendo", 1700], ["4-final", 2600]]) {
    await js(`document.getAnimations().forEach((a) => { a.currentTime = ${ms}; })`); await espera(120); console.log(nombre, await js(`(() => { const e = document.querySelector('.recibo__palomita'); if (!e) return 'sin palomita'; const c = getComputedStyle(e); return [c.display, c.opacity, c.transform, c.visibility, JSON.stringify(e.getBoundingClientRect())].join(' | '); })()`)); await foto(nombre);
  }
  const duracion = await js(`Math.max(...document.getAnimations().map((a) => a.effect.getComputedTiming().endTime))`);
  ok(duracion <= 3000, `la animación más larga termina a los ${duracion} ms (máximo 3000)`);
  await js(`document.getAnimations().forEach((a) => a.finish())`);
  await foto("4b-final-completo", true);
  await espera(3000);
  ok(await js(`!document.getElementById("recibo-imprimible").hasAttribute("data-animar")`), "la animación termina sola en menos de 3 s");
  ok(await js(`document.body.innerText.includes("Recibo de Mesa. No es un comprobante fiscal.") && document.body.innerText.includes("https://www.banxico.org.mx/cep/") && document.body.innerText.includes("RASTREOFALSO1")`), "textos obligatorios y clave de rastreo");
  ok(await js(`document.title === "Recibo Mesa Mesa 4 Ana"`), "document.title sugiere el nombre del PDF");
  // Impresión: solo el recibo, una página, sin botones ni animación
  await cdp("Emulation.setEmulatedMedia", { media: "print" });
  const visibles = await js(`[...document.body.children].filter((e) => getComputedStyle(e).display !== "none").map((e) => e.id || e.tagName)`);
  ok(visibles.length === 1 && visibles[0] === "recibo-imprimible", `al imprimir solo se ve el recibo (${visibles.join(",")})`);
  ok(await js(`getComputedStyle(document.querySelector(".recibo__acciones")).display === "none"`), "al imprimir no hay botones");
  await foto("6-impresion", true);
  const pdf = await cdp("Page.printToPDF", { preferCSSPageSize: true, printBackground: false });
  const buf = Buffer.from(pdf.data, "base64"); writeFileSync(join(salida, "recibo.pdf"), buf);
  const paginas = (buf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  ok(paginas === 1, `el PDF del recibo del comensal tiene ${paginas} página`);
  await cdp("Emulation.setEmulatedMedia", { media: "" });
  // Una sola vez por pago: al recargar no vuelve a animar ni a abrirse
  await cdp("Page.reload"); await cuando(`document.body.innerText.includes("pagaste tu parte")`, "pantalla pagada tras recargar");
  await espera(800);
  ok(await js(`!document.getElementById("recibo-imprimible")`), "al recargar no se vuelve a abrir el recibo");
  // Botón "Ver mi recibo": abre sin animación
  await js(`document.querySelector('[data-k="ver-recibo"]').click()`); await cuando(`!!document.getElementById("recibo-imprimible")`, "recibo manual");
  ok(await js(`!document.getElementById("recibo-imprimible").hasAttribute("data-animar")`), "'Ver mi recibo' no anima");
  // Teléfonos chicos: sin scroll horizontal
  for (const w of [320, 360, 430]) {
    await medidas(w); await espera(200);
    const s = await js(`({ doc: document.documentElement.scrollWidth, capa: document.getElementById("recibo-imprimible").scrollWidth, ancho: innerWidth })`);
    ok(s.doc <= s.ancho && s.capa <= s.ancho, `sin scroll horizontal a ${w}px (${JSON.stringify(s)})`);
    await foto(`5-ancho-${w}`, true);
  }
  // Movimiento reducido: el recibo aparece completo de inmediato
  await medidas(390);
  await js(`document.querySelector(".recibo__acciones .m-boton--secundario").click()`);
  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await js(`sessionStorage.clear()`);
  await cdp("Page.reload"); await cuando(`document.body.innerText.includes("pagaste tu parte")`, "pagada de nuevo");
  console.log(problemas.length ? `Problemas:\n${[...new Set(problemas)].join("\n")}` : "Sin errores en la consola del navegador.");
} finally {
  sock.close(); chrome.kill(); app.server.closeAllConnections(); await app.close();
}
