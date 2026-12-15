/*
 * Servidor local para probar la web del comensal. Solo para desarrollo.
 * No necesita instalar nada: usa Node.js.
 *
 *   node comensal/servidor-local.js          (desde la raiz del repositorio)
 *   node comensal/servidor-local.js 9000     (otro puerto)
 *
 * Ademas de servir los archivos, atiende la API simulada (/api/...) y guarda las
 * mesas en memoria: todos los celulares o pestanas que entren a la misma mesa se
 * ven entre si. Al detener el servidor, las mesas vuelven a empezar.
 *
 * Escucha solo en 127.0.0.1 (esta computadora). Para abrirla desde el emulador
 * de Android Studio usa la direccion especial http://10.0.2.2:<puerto>/ ,
 * que el emulador traduce a 127.0.0.1 de esta computadora.
 */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");

const RAIZ = path.resolve(__dirname, "..");
const PUERTO = parseInt(process.argv[2] || "8080", 10);
const TIPOS = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".md": "text/plain; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
  ".ico": "image/x-icon", ".woff2": "font/woff2"
};

/* ---------- API simulada, compartida por todos los celulares ---------- */
const datos = require("./datos-prueba.js");
const simulado = require("./backend-simulado.js");
const rutasMesero = require("../mesero/rutas-mesero.js");
const memoria = new Map();
const almacen = {
  leer: function (id) { return memoria.has(id) ? JSON.parse(memoria.get(id)) : null; },
  guardar: function (id, estado) { memoria.set(id, JSON.stringify(estado)); },
  ids: function () { return Array.from(memoria.keys()); }
};
/* El panel del mesero (mesero/) agrega sus rutas encima de las del comensal; las de Bella no cambian. */
const backend = rutasMesero.crearManejador(almacen, datos, simulado.crearManejador(almacen, datos), { simular: true });

function responderJson(res, status, cuerpo) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(cuerpo));
}

function atenderApi(req, res, url) {
  if (url.pathname === "/api/salud") { responderJson(res, 200, { ok: true, simulado: true }); return; }
  if (["GET", "POST", "DELETE"].indexOf(req.method) < 0) { responderJson(res, 405, { error: "metodo-no-permitido" }); return; }
  let texto = "";
  let excedido = false;
  req.on("data", function (trozo) {
    texto += trozo;
    if (texto.length > 10000) { excedido = true; req.destroy(); }
  });
  req.on("end", function () {
    if (excedido) return;
    let cuerpo = {};
    if (texto) {
      try { cuerpo = JSON.parse(texto); } catch (e) { responderJson(res, 400, { error: "json-invalido" }); return; }
    }
    const consulta = {};
    url.searchParams.forEach(function (v, k) { consulta[k] = v; });
    let r;
    try { r = backend.manejar(req.method, decodeURIComponent(url.pathname), consulta, cuerpo); }
    catch (e) { r = { status: 500, cuerpo: { error: "error-interno" } }; }
    responderJson(res, r.status, r.cuerpo);
  });
}

const servidor = http.createServer(function (req, res) {
  let ruta;
  let url;
  try {
    url = new URL(req.url, "http://127.0.0.1");
    ruta = decodeURIComponent(url.pathname);
  } catch (e) { res.writeHead(400); res.end("Solicitud invalida"); return; }

  if (ruta.indexOf("/api/") === 0) { atenderApi(req, res, url); return; }

  if (ruta === "/") { res.writeHead(302, { Location: "/comensal/index.html?mesa=7" }); res.end(); return; }

  let archivo = path.normalize(path.join(RAIZ, ruta));
  /* Nada fuera de la carpeta del repositorio, y nunca la carpeta .git. */
  if (archivo !== RAIZ && !archivo.startsWith(RAIZ + path.sep)) { res.writeHead(403); res.end("Prohibido"); return; }
  if (archivo.split(path.sep).indexOf(".git") >= 0) { res.writeHead(403); res.end("Prohibido"); return; }

  fs.stat(archivo, function (err, info) {
    if (!err && info.isDirectory()) archivo = path.join(archivo, "index.html");
    fs.readFile(archivo, function (err2, datos) {
      if (err2) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); res.end("No encontrado"); return; }
      res.writeHead(200, {
        "Content-Type": TIPOS[path.extname(archivo).toLowerCase()] || "application/octet-stream",
        "Cache-Control": "no-store"
      });
      res.end(datos);
    });
  });
});

servidor.listen(PUERTO, "127.0.0.1", function () {
  console.log("Mesa, servidor local en marcha.");
  console.log("  En esta computadora:    http://127.0.0.1:" + PUERTO + "/comensal/index.html?mesa=7");
  console.log("  En el emulador Android: http://10.0.2.2:" + PUERTO + "/comensal/index.html?mesa=7");
  console.log("Varias personas a la vez: usa ?mesa=10 (mesa vacia). Cada pestana o emulador es una persona.");
  console.log("Para detenerlo: Ctrl + C");
});
servidor.on("error", function (e) {
  console.error(e.code === "EADDRINUSE" ? "El puerto " + PUERTO + " ya esta en uso. Prueba: node comensal/servidor-local.js 9000" : e.message);
  process.exit(1);
});
