import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import fastifyStatic from "@fastify/static";
import type { DatabaseSync } from "node:sqlite";
import { ErrorApi } from "./api/errores.ts";
import { puertoSinPey, type PuertoCobros } from "./api/puertos.ts";
import { LIMITE_POR_OMISION, rutasApi } from "./api/rutas.ts";
import { crearServicio, type Servicio } from "./api/servicio.ts";
import { ErrorRegla } from "./reglas/pagos.ts";
import { rutasRestaurante, type EstadoPey } from "./restaurante/rutas.ts";
import { crearNotificadorPos, type ConfigWebhookPos, type DepsNotificador, type OpcionesEnvio } from "./restaurante/webhook.ts";
import type { LlaveMaestra } from "./seguridad/cifrado.ts";
import { cargarMarca, type Marca } from "./marca/marca.ts";
import { rellenarHtml, rutasMarca, type MarcaViva } from "./marca/rutas.ts";
import { marcaPublicada, rutasPersonalizacion } from "./marca/personalizacion.ts";
import { crearMeseros } from "./meseros/meseros.ts";
import type { OpcionesFavicon } from "./marca/favicon.ts";
import { registrarCabeceras, type OpcionesCabeceras } from "./seguridad/cabeceras.ts";
import { registrarLimites } from "./seguridad/limites.ts";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = (ruta: string) => readFileSync(join(raiz, ruta), "utf8");

declare module "fastify" {
  interface FastifyInstance {
    /** Lógica del API; el webhook de Pey usa `servicio.registrarPago`. */
    servicio: Servicio;
  }
}

export type OpcionesApp = {
  /** Procesador de cobros. Por omisión no llama a Pey (solo desarrollo y pruebas). */
  puerto?: PuertoCobros;
  /** Valor de PANEL_TOKEN. Sin él, las rutas del mesero responden 503. */
  panelToken?: string;
  /** Marca del restaurante (white label). Por omisión la que dicte `MESA_MARCA` o `marca/marca.json`. */
  marca?: Marca;
  reloj?: () => Date;
  plazoCobroMs?: number;
  /** Peticiones por minuto, por mesa + IP, para listo, desbloquear y cubrir (llaman a Pey). Por omisión 30. */
  limitePorMinuto?: number;
  /** Panel del restaurante (#36): `token` es RESTAURANTE_TOKEN (sin él, 503). `pey` solo lleva sí/no de los secretos. `webhookPos` activa el aviso saliente al cerrar mesas. */
  restaurante?: { token?: string; pey?: EstadoPey; webhookPos?: ConfigWebhookPos; llaveMaestra?: LlaveMaestra | null; envio?: OpcionesEnvio;
    /** Solo pruebas: permite que la descarga del favicon hable con un servidor falso local (ver marca/favicon.ts). */ favicon?: OpcionesFavicon };
  /** Endurecimiento para internet (docs/seguridad.md). Todo es opcional; los valores por omisión sirven detrás de un proxy TLS. */
  seguridad?: OpcionesCabeceras & {
    /** Saltos de proxy de confianza para leer la IP real de X-Forwarded-For (0 = ninguno: la cabecera se ignora y no se puede falsificar). */
    trustProxy?: number;
    /** Peticiones por minuto y por IP a /api y /webhooks. 1200 por omisión. */
    limiteApiPorMinuto?: number;
    /** 401 por IP en 5 minutos antes de bloquearla. 10 por omisión. */
    maxFallosAuth?: number;
    /** Conexiones SSE abiertas por IP. 40 por omisión. */
    maxSsePorIp?: number;
  };
  /** Rutas extra (p. ej. el webhook de Pey). Se registran encapsuladas, cada una con su propio parser. */
  extensiones?: ((app: FastifyInstance, servicio: Servicio) => void | Promise<void>)[];
};

export function crearApp(db: DatabaseSync, opciones: OpcionesApp = {}) {
  const seg = opciones.seguridad ?? {};
  // Límites explícitos: cuerpo de 1 MiB (el logo en base64 y el CSV caben), cabeceras y cuerpo completos en 30 s, parámetros de ruta cortos.
  const servidor: FastifyServerOptions = {
    logger: false, trustProxy: seg.trustProxy ? (_dir: string, salto: number) => salto < seg.trustProxy! : false, bodyLimit: 1024 * 1024, routerOptions: { maxParamLength: 100 },
    connectionTimeout: 60_000, requestTimeout: 30_000, keepAliveTimeout: 5_000,
  };
  const app = Fastify(servidor);
  const respaldo = opciones.marca ?? cargarMarca({});
  // La marca publicada desde el panel (Personalización) manda sobre el archivo; el archivo (MESA_MARCA o marca.json) es el respaldo.
  const viva: MarcaViva = { actual: marcaPublicada(db, respaldo.mostrarFuncionaConMesa) ?? respaldo };
  const ahoraMs = opciones.reloj ? () => opciones.reloj!().getTime() : Date.now;
  // Aviso al POS (#44): la configuración se lee de la base en cada cierre; `webhookPos` (entorno) es solo el respaldo.
  const depsPos: DepsNotificador = { maestra: opciones.restaurante?.llaveMaestra ?? null, entorno: opciones.restaurante?.webhookPos, opciones: opciones.restaurante?.envio, ahoraMs };
  const notificarPos = crearNotificadorPos(db, depsPos);
  const meseros = crearMeseros(db, ahoraMs);
  const servicio = crearServicio(db, {
    puerto: opciones.puerto ?? puertoSinPey, reloj: opciones.reloj, plazoCobroMs: opciones.plazoCobroMs,
    alCerrarMesa: (id) => void notificarPos(id),
  });
  app.decorate("servicio", servicio);
  registrarCabeceras(app, { hsts: seg.hsts });
  registrarLimites(app, { apiPorMinuto: seg.limiteApiPorMinuto, maxFallosAuth: seg.maxFallosAuth, ahora: ahoraMs });

  app.setErrorHandler((err, _req, res) => {
    if (err instanceof ErrorApi) return res.code(err.status).send({ ...err.extra, error: err.message, codigo: err.codigo });
    if (err instanceof ErrorRegla) return res.code(409).send({ error: err.message, codigo: err.codigo });
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status >= 400 && status < 500) return res.code(status).send({ error: "Petición inválida.", codigo: "peticion_invalida" });
    console.error(err);
    return res.code(500).send({ error: "Error interno.", codigo: "error_interno" });
  });
  app.setNotFoundHandler((_req, res) => res.code(404).send({ error: "No encontramos esto.", codigo: "no_encontrado" }));

  // La carpeta diseno/ se sirve tal cual, sin copiarla (AGENTS.md §5).
  app.register(fastifyStatic, { root: join(raiz, "diseno"), prefix: "/diseno/" });
  // JS y CSS propios de cada app, junto a su HTML.
  app.register(fastifyStatic, { root: join(raiz, "app"), prefix: "/app/", decorateReply: false });

  rutasMarca(app, viva);
  // La raíz lleva al panel del restaurante (302: se puede cambiar después sin que el navegador lo recuerde para siempre).
  app.get("/", async (_req, res) => res.redirect("/restaurante", 302));
  app.get("/m/:mesa", async (_req, res) => res.type("text/html").send(rellenarHtml(html("app/comensal/index.html"), viva.actual)));
  app.get("/panel", async (_req, res) => res.type("text/html").send(rellenarHtml(html("app/panel/index.html"), viva.actual)));
  // App instalable del mesero (#52): el manifest y el service worker salen de rutas propias para fijar su tipo y su alcance (/panel).
  app.get("/panel.webmanifest", async (_req, res) => res.type("application/manifest+json; charset=utf-8").header("Cache-Control", "no-cache").send(html("app/panel/manifest.webmanifest")));
  app.get("/panel-sw.js", async (_req, res) => res.type("text/javascript; charset=utf-8").header("Cache-Control", "no-cache").header("Service-Worker-Allowed", "/panel").send(html("app/panel/sw.js")));
  app.get("/restaurante", async (_req, res) => res.type("text/html").send(rellenarHtml(html("app/restaurante/index.html"), viva.actual)));
  // Vista previa de Personalización: el panel le manda el borrador por postMessage; no toca la base ni a Pey.
  app.get("/restaurante/vista-previa", async (_req, res) => res.type("text/html").send(html("app/restaurante/vista-previa.html")));
  app.get("/salud", async () => ({ ok: true }));

  app.register(async (api) => rutasApi(api, servicio, opciones.panelToken, { ...LIMITE_POR_OMISION, max: opciones.limitePorMinuto ?? LIMITE_POR_OMISION.max, ahora: opciones.reloj ? () => opciones.reloj!().getTime() : Date.now }, meseros, { maxSsePorIp: seg.maxSsePorIp }), { prefix: "/api" });
  app.register(async (api) => rutasRestaurante(api, db, {
    token: opciones.restaurante?.token, panelToken: opciones.panelToken, pey: opciones.restaurante?.pey,
    pos: depsPos, ahora: ahoraMs, meseros,
  }), { prefix: "/api" });
  app.register(async (api) => rutasPersonalizacion(api, db, { token: opciones.restaurante?.token, viva, respaldo, ahora: ahoraMs, favicon: opciones.restaurante?.favicon }), { prefix: "/api" });
  for (const ext of opciones.extensiones ?? []) app.register(async (inst) => ext(inst, servicio));

  return app;
}
