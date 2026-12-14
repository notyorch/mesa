/*
 * Servidor local para probar la web del comensal. Solo para desarrollo.
 * No necesita instalar nada: usa Node.js.
 *
 *   node comensal/servidor-local.js          (desde la raiz del repositorio)
 *   node comensal/servidor-local.js 9000     (otro puerto)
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

const servidor = http.createServer(function (req, res) {
  let ruta;
  try { ruta = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname); }
  catch (e) { res.writeHead(400); res.end("Solicitud invalida"); return; }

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
  console.log("Para detenerlo: Ctrl + C");
});
servidor.on("error", function (e) {
  console.error(e.code === "EADDRINUSE" ? "El puerto " + PUERTO + " ya esta en uso. Prueba: node comensal/servidor-local.js 9000" : e.message);
  process.exit(1);
});
