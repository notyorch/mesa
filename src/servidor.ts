import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { abrirDb, sembrarPrueba } from "./db.ts";
import { crearApp } from "./app.ts";
import { configurarPey } from "./pey/config.ts";
import { iniciarRelojExpiracion } from "./pey/reloj.ts";
import { iniciarConciliacion } from "./pey/conciliacion.ts";
import { redLocalDeEntorno, urlWebhookValida } from "./restaurante/webhook.ts";
import { cargarMarca } from "./marca/marca.ts";
import { leerLlaveMaestra } from "./seguridad/cifrado.ts";
import { revisarSecretos } from "./seguridad/arranque.ts";

// Antes de abrir nada: en producción un token ausente o débil impide arrancar (docs/seguridad.md §2).
const revision = revisarSecretos(process.env);
for (const a of revision.avisos) console.warn(`Seguridad: ${a}`);
if (revision.errores.length > 0) {
  for (const e of revision.errores) console.error(`Seguridad: ${e}`);
  console.error("Mesa no arranca en producción con esta configuración. Corrige las variables y vuelve a intentar.");
  process.exit(1);
}

const puerto = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "127.0.0.1";

// DB_PATH: archivo SQLite. ":memory:" solo en pruebas; por omisión data/mesa.db.
const ruta = process.env.DB_PATH || "data/mesa.db";
if (ruta !== ":memory:") mkdirSync(dirname(ruta), { recursive: true });
const db = abrirDb(ruta);
// La mesa de prueba (Ana, Beto y Carla) solo se crea si se pide con SEMBRAR_PRUEBA=1.
if (process.env.SEMBRAR_PRUEBA === "1") sembrarPrueba(db);

const panelToken = process.env.PANEL_TOKEN || undefined;
if (!panelToken) console.warn("PANEL_TOKEN no está definido: las rutas del mesero responderán 503.");

// Pey: modo real por omisión; el doble solo fuera de producción (lanza si no).
const pey = configurarPey(process.env, {
  buscarPorPeyId: (peyId) => (db.prepare("SELECT id FROM cobros WHERE pey_id = ?").get(peyId) as { id: string } | undefined)?.id ?? null,
});
for (const a of pey.advertencias) console.warn(a);
const NOMBRE_MEDIO: Record<string, string> = { link: "enlace de pago de Pey", push_notification: "solicitud de pago al celular", qr: "código QR" };
console.log(`Pey: modo ${pey.modo}, cobro por ${NOMBRE_MEDIO[pey.medio] ?? pey.medio}.`);

// Marca (white label): nunca tumba el arranque; lo que falle se avisa aquí.
const marca = cargarMarca(process.env);
for (const a of marca.advertencias) console.warn(`Marca: ${a}`);
console.log(`Marca: ${marca.nombre} (${marca.origen}).`);

const limitePorMinuto = Number(process.env.LIMITE_PETICIONES_POR_MINUTO) || undefined;
// Panel del restaurante (#36): RESTAURANTE_TOKEN propio; POS_WEBHOOK_URL (https) y POS_WEBHOOK_SECRETO activan el aviso saliente al cerrar mesas.
const restauranteToken = process.env.RESTAURANTE_TOKEN || undefined;
if (!restauranteToken) console.warn("RESTAURANTE_TOKEN no está definido: /api/restaurante y /api/pos responderán 503.");
// Secretos en reposo (#44): sin MESA_LLAVE_MAESTRA el servidor arranca, pero el panel no deja guardar secretos.
const maestra = leerLlaveMaestra(process.env.MESA_LLAVE_MAESTRA);
if (!maestra.llave) console.warn(`${maestra.motivo} El panel no podrá guardar secretos (API key del POS) ni generar la llave ML-DSA-65 de Mesa.`);
// Desarrollo: POS_PERMITIR_RED_LOCAL=1 deja que el aviso al POS vaya a un receptor local o de la red privada. En producción se ignora.
const redLocal = redLocalDeEntorno(process.env);
if (redLocal.aviso) console.warn(redLocal.aviso);
let webhookPos: { url: string; secreto: string; apiKey?: string } | undefined;
if (process.env.POS_WEBHOOK_URL) {
  if (!urlWebhookValida(process.env.POS_WEBHOOK_URL, redLocal.permitida)) console.warn("POS_WEBHOOK_URL debe ser una URL https: el webhook saliente al POS queda apagado.");
  else if (!process.env.POS_WEBHOOK_SECRETO) console.warn("POS_WEBHOOK_SECRETO no está definido: el webhook saliente al POS queda apagado.");
  else webhookPos = { url: process.env.POS_WEBHOOK_URL, secreto: process.env.POS_WEBHOOK_SECRETO, apiKey: process.env.POS_WEBHOOK_API_KEY || undefined };
}
const app = crearApp(db, {
  seguridad: {
    trustProxy: Number(process.env.TRUST_PROXY) || 0,
    // MESA_HSTS: vacío = solo en peticiones https; 0 = apagado; un número = segundos de max-age.
    hsts: process.env.MESA_HSTS === undefined || process.env.MESA_HSTS === "" ? undefined : Number(process.env.MESA_HSTS) > 0 ? Number(process.env.MESA_HSTS) : false,
    limiteApiPorMinuto: Number(process.env.LIMITE_API_POR_MINUTO) || undefined,
  },
  marca, panelToken, limitePorMinuto, puerto: pey.puerto, extensiones: pey.extensiones,
  restaurante: {
    token: restauranteToken, webhookPos, llaveMaestra: maestra.llave, ...(redLocal.permitida && { envio: { permitirHttpLocal: true } }),
    pey: { modo: pey.modo, medio: pey.medio, apiKey: Boolean(process.env.PEY_API_KEY), secretoWebhook: Boolean(process.env.PEY_WEBHOOK_SECRET), urlPublica: process.env.MESA_URL_PUBLICA?.trim() || null },
  },
});
// R7: al arrancar y cada 30 s vence lo que lleva más de 10 minutos pendiente.
iniciarRelojExpiracion(app.servicio);
// Respaldo del webhook: consulta a Pey los cobros pendientes cada PEY_CONSULTA_CADA_SEG (15 por omisión; 0 la apaga).
if (pey.conciliacion) {
  iniciarConciliacion({ servicio: app.servicio, cliente: pey.conciliacion.cliente, cadaSeg: pey.conciliacion.cadaSeg, cadaMs: pey.conciliacion.cadaSeg * 1000 });
  console.log(`Conciliación por consulta cada ${pey.conciliacion.cadaSeg} s.`);
}

await app.listen({ port: puerto, host });
console.log(`Mesa lista en http://${host}:${puerto}  (comensal: /m/demo · mesero: /panel · restaurante: /restaurante)`);
