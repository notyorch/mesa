// Rutas del panel del restaurante (#36) bajo /api: /restaurante/* y /pos/v1/*. Contrato en docs/api.md (v1.9) y docs/restaurante.md.
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { DatabaseSync } from "node:sqlite";
import { ErrorApi, noEncontrado, peticionInvalida } from "../api/errores.ts";
import { mismoToken } from "../api/rutas.ts";
import { leerMesa } from "../db.ts";
import { platillos, resumen } from "./analiticas.ts";
import { ErrorCsv } from "./csv.ts";
import {
  aplicarMenu, borrarPlatillo, crearPlatillo, editarPlatillo, filasDeCsv, listarMenu, MAX_FILAS_MENU, MAX_PRECIO_CENTAVOS, planearMenu, type ResultadoFila,
} from "./menu.ts";
import { MONEDAS, MONEDA_COBRABLE, esMoneda, type Moneda } from "./monedas.ts";
import { listarPos, mesaPos } from "./pos.ts";
import { ErrorRango, leerRango, parsearInstante } from "./rango.ts";

export type EstadoPey = { modo: "real" | "doble"; medio: "pn" | "link" | "qr"; apiKey: boolean; secretoWebhook: boolean; urlPublica: string | null };

export type OpcionesRestaurante = {
  /** Valor de RESTAURANTE_TOKEN. Sin él, todas las rutas del restaurante y del POS responden 503. */
  token?: string;
  /** Valor de PANEL_TOKEN, solo para que el mesero lea el menú activo (GET /api/menu). */
  panelToken?: string;
  pey?: EstadoPey;
  /** true si hay webhook saliente configurado; se muestra el host, nunca la URL completa ni el secreto. */
  webhookPos?: { host: string } | null;
  ahora: () => number;
};

type Q = Record<string, string | undefined>;
const q = (req: FastifyRequest) => req.query as Q;
const cuerpo = (req: FastifyRequest): Record<string, unknown> => {
  const b = req.body ?? {};
  if (typeof b !== "object" || Array.isArray(b)) throw peticionInvalida("El cuerpo debe ser un objeto JSON.");
  return b as Record<string, unknown>;
};

function texto(v: unknown, campo: string, max: number, vacioOk = false): string {
  if (typeof v !== "string") throw peticionInvalida(`"${campo}" debe ser texto.`);
  const t = v.trim();
  if ((t.length === 0 && !vacioOk) || t.length > max) throw peticionInvalida(`"${campo}" debe tener de ${vacioOk ? 0 : 1} a ${max} caracteres.`);
  return t;
}
function precio(v: unknown): number {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0 || v > MAX_PRECIO_CENTAVOS) throw peticionInvalida(`"precioCentavos" debe ser un entero entre 0 y ${MAX_PRECIO_CENTAVOS}.`);
  return v;
}
function monedaDe(v: unknown): Moneda {
  if (!esMoneda(v)) throw peticionInvalida(`"moneda" debe ser una de: ${MONEDAS.join(", ")}.`);
  return v;
}
function booleano(v: unknown, campo: string): boolean {
  if (typeof v !== "boolean") throw peticionInvalida(`"${campo}" debe ser true o false.`);
  return v;
}
function entero(v: string | undefined, campo: string, por: number, min: number, max: number): number {
  if (v === undefined) return por;
  if (!/^\d+$/.test(v) || Number(v) < min || Number(v) > max) throw peticionInvalida(`"${campo}" debe ser un entero entre ${min} y ${max}.`);
  return Number(v);
}
const conRango = <T>(f: () => T): T => {
  try {
    return f();
  } catch (e) {
    if (e instanceof ErrorRango) throw peticionInvalida(e.message);
    throw e;
  }
};

function respuestaPlan(plan: ResultadoFila[], guardado: { creados: number; actualizados: number } | null) {
  const errores = plan.filter((r) => r.error !== null).length;
  return { filas: plan, validas: plan.length - errores, errores, guardado: guardado !== null, creados: guardado?.creados ?? 0, actualizados: guardado?.actualizados ?? 0 };
}

export async function rutasRestaurante(app: FastifyInstance, db: DatabaseSync, o: OpcionesRestaurante): Promise<void> {
  const exigirRestaurante = async (req: FastifyRequest) => {
    if (!o.token) throw new ErrorApi(503, "restaurante_sin_configurar", "El panel del restaurante no está configurado en el servidor.");
    const auth = req.headers.authorization;
    const recibido = req.headers["x-restaurante-token"] ?? (typeof auth === "string" && auth.startsWith("Bearer ") ? auth.slice(7) : undefined);
    if (!mismoToken(o.token, recibido)) throw new ErrorApi(401, "token_invalido", "Falta el token del restaurante o es incorrecto.");
  };
  const rest = { preHandler: exigirRestaurante };
  const ahora = () => new Date(o.ahora()).toISOString();

  app.get("/restaurante/sesion", rest, async () => ({ ok: true }));

  // ----- analíticas -----
  app.get("/restaurante/resumen", rest, async (req) => {
    const { desde, hasta } = q(req);
    return resumen(db, conRango(() => leerRango(desde, hasta, o.ahora())));
  });
  app.get("/restaurante/platillos", rest, async (req) => {
    const { desde, hasta } = q(req);
    return platillos(db, conRango(() => leerRango(desde, hasta, o.ahora())));
  });

  // ----- menú -----
  app.get("/restaurante/menu", rest, async () => {
    const platillos = listarMenu(db, false);
    const porMoneda: Record<string, number> = {};
    for (const p of platillos) porMoneda[p.moneda] = (porMoneda[p.moneda] ?? 0) + 1; // se cuenta por moneda; no se suman precios de monedas distintas
    return { platillos, monedas: MONEDAS, porMoneda };
  });
  app.post("/restaurante/menu", rest, async (req, res) => {
    const b = cuerpo(req);
    const p = crearPlatillo(db, {
      nombre: texto(b.nombre, "nombre", 80), precioCentavos: precio(b.precioCentavos), ...(b.moneda !== undefined && { moneda: monedaDe(b.moneda) }),
      categoria: b.categoria === undefined ? "" : texto(b.categoria, "categoria", 40, true), activo: b.activo === undefined ? true : booleano(b.activo, "activo"),
    }, ahora());
    return res.code(201).send({ platillo: p });
  });
  app.patch("/restaurante/menu/:id", rest, async (req) => {
    const b = cuerpo(req);
    const cambios = {
      ...(b.nombre !== undefined && { nombre: texto(b.nombre, "nombre", 80) }),
      ...(b.precioCentavos !== undefined && { precioCentavos: precio(b.precioCentavos) }),
      ...(b.moneda !== undefined && { moneda: monedaDe(b.moneda) }),
      ...(b.categoria !== undefined && { categoria: texto(b.categoria, "categoria", 40, true) }),
      ...(b.activo !== undefined && { activo: booleano(b.activo, "activo") }),
    };
    if (Object.keys(cambios).length === 0) throw peticionInvalida("Indica al menos un campo para cambiar.");
    return { platillo: editarPlatillo(db, (req.params as Q).id!, cambios) };
  });
  app.delete("/restaurante/menu/:id", rest, async (req) => borrarPlatillo(db, (req.params as Q).id!));

  /** Importación por CSV: `confirmar: false` (por omisión) solo valida y muestra la vista previa; `true` guarda si no hay errores. */
  app.post("/restaurante/menu/importar", rest, async (req, res) => {
    const b = cuerpo(req);
    if (typeof b.csv !== "string") throw peticionInvalida('"csv" debe ser el texto del archivo.');
    const plan = planearMenu(db, (() => { try { return filasDeCsv(b.csv as string); } catch (e) { if (e instanceof ErrorCsv) throw peticionInvalida(e.message); throw e; } })());
    if (b.confirmar !== true) return respuestaPlan(plan, null);
    if (plan.some((r) => r.error !== null)) return res.code(422).send({ error: "Corrige las filas con error antes de guardar.", codigo: "csv_con_errores", ...respuestaPlan(plan, null) });
    return respuestaPlan(plan, aplicarMenu(db, plan, ahora()));
  });

  // ----- estado de Pey (solo sí/no; los secretos viven en el entorno del servidor) -----
  app.get("/restaurante/pey", rest, async () => {
    const p = o.pey;
    return {
      configurado: p !== undefined && p.apiKey && p.secretoWebhook,
      modo: p?.modo ?? null, medio: p?.medio ?? null, apiKey: p?.apiKey ?? false, secretoWebhook: p?.secretoWebhook ?? false,
      urlWebhook: p?.urlPublica ? `${p.urlPublica.replace(/\/+$/, "")}/webhooks/pey` : null,
      webhookPos: o.webhookPos ? { configurado: true, host: o.webhookPos.host } : { configurado: false, host: null },
      comoConfigurar: "npm run configurar",
    };
  });

  // ----- API de salida para un POS (genérica, versionada) -----
  app.get("/pos/v1/mesas", rest, async (req) => {
    const { desde, hasta, estado, limite, pagina } = q(req);
    if (estado !== undefined && !["abierta", "pagando", "cerrada"].includes(estado)) throw peticionInvalida('"estado" debe ser abierta, pagando o cerrada.');
    return conRango(() => listarPos(db, {
      desdeMs: desde === undefined ? null : parsearInstante(desde, "desde", false),
      hastaMs: hasta === undefined ? null : parsearInstante(hasta, "hasta", true),
      estado: estado ?? null, limite: entero(limite, "limite", 50, 1, 100), pagina: entero(pagina, "pagina", 1, 1, 1_000_000),
    }));
  });
  app.get("/pos/v1/mesas/:id", rest, async (req) => {
    const d = leerMesa(db, (req.params as Q).id!);
    if (!d) throw noEncontrado("esta mesa");
    return { version: "v1", mesa: mesaPos(db, d) };
  });
  /** El POS (o un adaptador) manda su menú: mismo esquema que el CSV más `idExterno`. Sincroniza sin duplicar. */
  app.post("/pos/v1/menu", rest, async (req, res) => {
    const b = cuerpo(req);
    if (!Array.isArray(b.platillos)) throw peticionInvalida('"platillos" debe ser una lista.');
    if (b.platillos.length > MAX_FILAS_MENU) throw peticionInvalida(`Máximo ${MAX_FILAS_MENU} platillos por envío.`);
    const plan = planearMenu(db, b.platillos.map((x: unknown, i: number) => ({
      fila: i + 1, datos: x !== null && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : { nombre: "" },
    })));
    if (plan.some((r) => r.error !== null)) return res.code(422).send({ error: "Hay platillos con error; no se guardó nada.", codigo: "menu_con_errores", ...respuestaPlan(plan, null) });
    return { version: "v1", ...respuestaPlan(plan, aplicarMenu(db, plan, ahora())) };
  });

  // ----- menú activo para el panel del mesero (token del mesero) -----
  app.get("/menu", { preHandler: async (req: FastifyRequest) => {
    if (!o.panelToken) throw new ErrorApi(503, "panel_sin_configurar", "El panel del mesero no está configurado en el servidor.");
    if (!mismoToken(o.panelToken, req.headers["x-panel-token"])) throw new ErrorApi(401, "token_invalido", "Falta el token del mesero o es incorrecto.");
  } }, async () => {
    // Solo se cobra en pesos (CoDi cobra en MXN): los platillos en otra moneda no se ofrecen aquí; `omitidos` dice cuántos quedaron fuera.
    const activos = listarMenu(db, true);
    const cobrables = activos.filter((p) => p.moneda === MONEDA_COBRABLE);
    return { platillos: cobrables.map(({ id, nombre, precioCentavos, categoria }) => ({ id, nombre, precioCentavos, categoria })), omitidos: activos.length - cobrables.length };
  });
}
