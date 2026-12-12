import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { abrirDb, sembrarPrueba } from "./db.ts";
import { crearApp } from "./app.ts";

const puerto = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "127.0.0.1";

// DB_PATH: archivo SQLite. ":memory:" solo en pruebas; por omisión data/mesa.db.
const ruta = process.env.DB_PATH || "data/mesa.db";
if (ruta !== ":memory:") mkdirSync(dirname(ruta), { recursive: true });
const db = abrirDb(ruta);
// Los datos de prueba son solo para desarrollo; en producción SEMBRAR_PRUEBA=0.
if (process.env.SEMBRAR_PRUEBA !== "0") sembrarPrueba(db);

const panelToken = process.env.PANEL_TOKEN || undefined;
if (!panelToken) console.warn("PANEL_TOKEN no está definido: las rutas del mesero responderán 503.");

const app = crearApp(db, { panelToken });
// R7: cada 30 s vence lo que lleva más de 10 minutos pendiente.
setInterval(() => app.servicio.expirarVencidos(), 30_000).unref();

await app.listen({ port: puerto, host });
console.log(`Mesa lista en http://${host}:${puerto}  (comensal: /m/demo · mesero: /panel)`);
