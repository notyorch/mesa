// Capturas de la marca: comensal (cuenta, total y cobro) y panel, con la marca por omisión y con la de ejemplo,
// a 390x844 y 1180x820. Servidor en memoria con un doble de Pey; no toca data/ ni el puerto 3000.
// Uso: node marca/capturas.mjs <carpeta-de-salida> [ruta/a/marca.json]   (CHROME_BIN para elegir navegador)
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { abrirDb } from "../src/db.ts";
import { crearApp } from "../src/app.ts";
import { cargarMarca, marcaPorOmision } from "../src/marca/marca.ts";

const salida = process.argv[2] ?? "capturas-marca";
const ejemplo = process.argv[3] ?? "marca/ejemplos/cigarra-zurda/marca.json";
mkdirSync(salida, { recursive: true });
const TOKEN = "token-de-prueba";
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const doble = {
  async crearCobro(p) { return { peyId: `doble-${p.cobroId}`, enlace: `https://pago.invalido/c/${p.cobroId}`, qr: `https://qr.invalido/codi?ref=${p.cobroId}` }; },
  async cancelarCobro() {},
};
function buscarChrome() {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
  const raiz = join(homedir(), ".cache", "ms-playwright");
  if (existsSync(raiz)) for (const d of readdirSync(raiz).sort().reverse()) {
    const p = join(raiz, d, "chrome-linux64", "chrome");
    if (d.startsWith("chromium-") && existsSync(p)) return p;
  }
  return "chromium";
}

const dir = mkdtempSync(join(tmpdir(), "mesa-marca-chrome-"));
const chrome = spawn(buscarChrome(), ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=9334", `--user-data-dir=${dir}`, "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
let ws;
for (let i = 0; i < 50 && !ws; i++) {
  try { const l = await (await fetch("http://127.0.0.1:9334/json/list")).json(); ws = l.find((t) => t.type === "page")?.webSocketDebuggerUrl; } catch { await espera(200); }
}
if (!ws) { chrome.kill(); throw new Error("No arrancó Chrome."); }
const sock = new WebSocket(ws);
await new Promise((ok) => sock.addEventListener("open", ok, { once: true }));
let n = 0; const pend = new Map(); const problemas = [];
sock.addEventListener("message", (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); }
  else if (d.method === "Runtime.exceptionThrown") problemas.push(`excepción: ${d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text}`);
  else if (d.method === "Network.requestWillBeSent" && !/^(http:\/\/127\.0\.0\.1|data:|about:)/.test(d.params.request.url)) problemas.push(`petición externa: ${d.params.request.url}`);
});
const cdp = (method, params = {}) => new Promise((ok, no) => { const id = ++n; pend.set(id, (d) => (d.error ? no(new Error(JSON.stringify(d.error))) : ok(d.result))); sock.send(JSON.stringify({ id, method, params })); });
const js = async (expr) => { const r = await cdp("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? "error"); return r.result.value; };
await cdp("Runtime.enable"); await cdp("Page.enable"); await cdp("Network.enable");
const ir = async (u) => { await cdp("Page.navigate", { url: u }); await espera(900); };
const hay = async (t, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await js(`document.body.innerText.includes(${JSON.stringify(t)})`)) return; await espera(100); } throw new Error(`No apareció: ${t}`); };
const toca = (t) => js(`(() => { const e = [...document.querySelectorAll("button, a")].find((x) => x.innerText.trim().includes(${JSON.stringify(t)})); if (!e) throw new Error("no hay botón: ${t}"); e.click(); return true; })()`);
const foto = async (nombre, completa = false) => { const r = await cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: completa }); writeFileSync(join(salida, `${nombre}.png`), Buffer.from(r.data, "base64")); console.log("captura", nombre); };

const tamanos = [["390x844", 390, 844, true], ["1180x820", 1180, 820, false]];
try {
  for (const [etiqueta, marca] of [["omision", marcaPorOmision()], ["ejemplo", cargarMarca({ MESA_MARCA: ejemplo })]]) {
    for (const a of marca.advertencias) console.warn(`marca ${etiqueta}: ${a}`);
    const app = crearApp(abrirDb(":memory:"), { panelToken: TOKEN, puerto: doble, marca });
    await app.listen({ port: 0, host: "127.0.0.1" });
    const base = `http://127.0.0.1:${app.server.address().port}`;
    const http = async (metodo, ruta, cuerpo) => (await fetch(base + ruta, { method: metodo, headers: { ...(cuerpo ? { "content-type": "application/json" } : {}), "x-panel-token": TOKEN }, body: cuerpo ? JSON.stringify(cuerpo) : undefined })).json();
    for (const [tam, w, h, movil] of tamanos) {
      await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: movil });
      const r = await http("POST", "/api/mesas", { nombre: "Mesa 7", articulos: [["Tacos", 12000], ["Hamburguesa", 15000], ["Ensalada", 11000], ["Nachos", 9000], ["Postre", 6000]].map(([nombre, montoCentavos]) => ({ nombre, montoCentavos })) });
      const mesa = r.mesa.id;
      const art = Object.fromEntries(r.articulos.map((x) => [x.nombre, x.id]));
      const ana = (await http("POST", `/api/mesas/${mesa}/comensales`, { nombre: "Ana" })).comensal.id;
      const beto = (await http("POST", `/api/mesas/${mesa}/comensales`, { nombre: "Beto" })).comensal.id;
      for (const [c, a] of [[ana, "Tacos"], [ana, "Nachos"], [beto, "Hamburguesa"], [beto, "Nachos"]]) await http("PUT", `/api/mesas/${mesa}/comensales/${c}/reclamos/${art[a]}`);
      await ir(`${base}/m/${mesa}`);
      await js(`localStorage.setItem(${JSON.stringify(`mesa:comensal:${mesa}`)}, ${JSON.stringify(ana)})`);
      await ir(`${base}/m/${mesa}`);
      await hay("Revisar mi total");
      await foto(`${etiqueta}-comensal-cuenta-${tam}`);
      await toca("Revisar mi total"); await hay("Listo");
      await foto(`${etiqueta}-comensal-total-${tam}`);
      await toca("Listo, generar mi cobro"); await espera(1200);
      await foto(`${etiqueta}-comensal-cobro-${tam}`);
      if (movil) {
        // Pago simulado del doble -> recibo del comensal con la marca.
        const d = await http("GET", `/api/mesas/${mesa}`);
        const cobro = (d.cobros ?? []).find((c) => c.comensalId === ana && c.estado === "pendiente");
        if (cobro) {
          app.servicio.registrarPago(cobro.id, `ev-${cobro.id}`, { montoCentavos: cobro.montoCentavos, pago: { transaccionId: "TXFALSO", rastreo: "RASTREOFALSO", banco: "40012", pagadoEnSeg: Math.floor(Date.now() / 1000), metodo: "CODI" } });
          try { await hay("Recibo", 6000); await espera(3200); await foto(`${etiqueta}-comensal-recibo-${tam}`); } catch (e) { console.warn(`sin recibo: ${e.message}`); }
        } else console.warn("sin recibo: no encontré el cobro pendiente de Ana");
      }
      await ir(`${base}/panel`);
      await js(`sessionStorage.setItem("mesa.panel.token", ${JSON.stringify(TOKEN)})`);
      await ir(`${base}/panel?mesa=${mesa}`);
      await hay("Ana");
      await foto(`${etiqueta}-panel-${tam}`);
    }
    if (etiqueta === "ejemplo") {
      await cdp("Emulation.setDeviceMetricsOverride", { width: 1180, height: 820, deviceScaleFactor: 1, mobile: false });
      await ir(`${base}/marca/muestras`); await espera(600);
      await foto("muestras-1180", true);
    }
    await ir("about:blank"); app.server.closeAllConnections(); await app.close();
  }
} finally {
  sock.close(); chrome.kill();
}
console.log(problemas.length ? `Problemas:\n${problemas.join("\n")}` : "Sin errores de página ni peticiones externas.");
