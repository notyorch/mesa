// Rutas del panel del restaurante (#36) bajo /api: /restaurante/* y /pos/v1/*. Contrato en docs/api.md (v1.9) y docs/restaurante.md.
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { ErrorApi, noEncontrado, peticionInvalida } from "../api/errores.ts";
import { mismoToken } from "../api/rutas.ts";
import { leerMesa } from "../db.ts";
import { platillos, resumen } from "./analiticas.ts";
import { estimacionDePlatillo } from "./estimacion.ts";
import { ErrorCsv } from "./csv.ts";
import {
  aplicarMenu, borrarPlatillo, crearPlatillo, editarPlatillo, filasDeCsv, listarMenu, MAX_FILAS_MENU, MAX_PRECIO_CENTAVOS, planearMenu, restaurarPlatillo, type ResultadoFila,
} from "./menu.ts";
import { MONEDAS, MONEDA_COBRABLE, esMoneda, type Moneda } from "./monedas.ts";
import { listarPos, mesaPos } from "./pos.ts";
import { ErrorRango, leerRango, parsearInstante } from "./rango.ts";
import { ErrorCifrado } from "../seguridad/cifrado.ts";
import { huella, importarPublica, mensajeEntrada, VENTANA_SEG, verificarMensaje } from "../seguridad/firmas.ts";
import { eventoDePrueba, VERSION_CONTRATO } from "./contrato.ts";
import { guardarConfigPos, leerConfigPos, llaveMesa, llavePublicaMesa, type CambiosPos } from "./posConfig.ts";
import { crearMeseros, MAX_TURNO_MINUTOS, MIN_TURNO_MINUTOS, PASO_MINUTOS, TURNO_POR_OMISION_MINUTOS, validarMesas, validarMinutos, validarNombre, type Meseros } from "../meseros/meseros.ts";
import { destinoPos, enviarEvento, GRUPOS_TLS, urlWebhookValida, type DepsNotificador } from "./webhook.ts";

const MENSAJE_SIN_LLAVE = "Falta configurar la llave maestra: corre npm run configurar.";

export type EstadoPey = { modo: "real" | "doble"; medio: "push_notification" | "link" | "qr"; apiKey: boolean; secretoWebhook: boolean; urlPublica: string | null };

export type OpcionesRestaurante = {
  /** Valor de RESTAURANTE_TOKEN. Sin él, todas las rutas del restaurante y del POS responden 503. */
  token?: string;
  /** Valor de PANEL_TOKEN, solo para que el mesero lea el menú activo (GET /api/menu). */
  panelToken?: string;
  pey?: EstadoPey;
  /** Aviso saliente al POS (#44): llave maestra, respaldo por entorno y opciones de envío. La configuración vive en la base. */
  pos?: DepsNotificador;
  /** Meseros y turnos (#52). Por omisión se crea uno sobre `db`. */
  meseros?: Meseros;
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

function respuestaPlan(plan: ResultadoFila[], guardado: { creados: number; actualizados: number; restaurados: number } | null) {
  const errores = plan.filter((r) => r.error !== null).length;
  return { filas: plan, validas: plan.length - errores, errores, guardado: guardado !== null, creados: guardado?.creados ?? 0, actualizados: guardado?.actualizados ?? 0, restaurados: guardado?.restaurados ?? 0 };
}

export async function rutasRestaurante(app: FastifyInstance, db: DatabaseSync, o: OpcionesRestaurante): Promise<void> {
  const exigirRestaurante = async (req: FastifyRequest) => {
    if (!o.token) throw new ErrorApi(503, "restaurante_sin_configurar", "El panel del restaurante no está configurado en el servidor.");
    const auth = req.headers.authorization;
    const recibido = req.headers["x-restaurante-token"] ?? (typeof auth === "string" && auth.startsWith("Bearer ") ? auth.slice(7) : undefined);
    if (!mismoToken(o.token, recibido)) throw new ErrorApi(401, "token_invalido", "Falta el token del restaurante o es incorrecto.");
  };
  const rest = { preHandler: exigirRestaurante };
  const meseros = o.meseros ?? crearMeseros(db, o.ahora);
  const ahora = () => new Date(o.ahora()).toISOString();
  const pos: DepsNotificador = o.pos ?? { maestra: null, ahoraMs: o.ahora };
  /** Solo el host, nunca la URL completa ni secretos. */
  const avisoPos = () => {
    const v = destinoPos(db, pos);
    return v ? { configurado: true, host: v.destino.url.host } : { configurado: false, host: null };
  };

  // El cuerpo JSON crudo se guarda para verificar la firma ML-DSA-65 del POS; el análisis es el mismo de Fastify.
  const jsonDeFastify = app.getDefaultJsonParser("error", "error");
  app.addContentTypeParser("application/json", { parseAs: "string" }, (req, body, done) => {
    (req as FastifyRequest & { cuerpoCrudo?: string }).cuerpoCrudo = body as string;
    jsonDeFastify(req, body as string, done);
  });
  const vistos = new Map<string, number>(); // firmas ya usadas dentro de la ventana (rechazo de repetidos)
  /** El POS entra con RESTAURANTE_TOKEN o, si registró su llave pública ML-DSA-65 en el panel, con una firma. */
  const exigirPos = async (req: FastifyRequest) => {
    const firma = req.headers["pos-firma"];
    if (firma === undefined) return exigirRestaurante(req);
    const clave = importarPublicaPos();
    const marca = String(req.headers["pos-timestamp"] ?? "");
    const ahoraS = Math.floor(o.ahora() / 1000);
    const invalida = () => new ErrorApi(401, "firma_invalida", "La firma del POS no es válida o está fuera de la ventana de 5 minutos.");
    if (!clave || typeof firma !== "string" || !/^\d{1,12}$/.test(marca) || Math.abs(ahoraS - Number(marca)) > VENTANA_SEG) throw invalida();
    const llave = req.headers["pos-llave"];
    if (llave !== undefined && llave !== huella(clave)) throw invalida();
    const cuerpoCrudo = (req as FastifyRequest & { cuerpoCrudo?: string }).cuerpoCrudo ?? "";
    const mensaje = mensajeEntrada(marca, req.method, req.url, cuerpoCrudo);
    if (!verificarMensaje(clave, mensaje, firma)) throw invalida();
    // ML-DSA firma con aleatoriedad: dos firmas del mismo mensaje difieren, así que lo repetido se detecta por el mensaje firmado, no por la firma.
    const id = createHash("sha256").update(mensaje).digest("hex");
    for (const [k, hasta] of vistos) if (hasta < ahoraS) vistos.delete(k);
    if (vistos.has(id)) throw invalida();
    vistos.set(id, Number(marca) + VENTANA_SEG);
  };
  const importarPublicaPos = () => {
    const pem = leerConfigPos(db)?.llavePosPublica;
    return pem ? importarPublica(pem) : null;
  };
  const posAuth = { preHandler: exigirPos };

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
  /** Historial de 28 días y estimación de 7 días de un platillo (método en `metodo`; sin proyección si hay pocos pedidos). Se recalcula en cada petición. */
  app.get("/restaurante/platillos/:id/estimacion", rest, async (req) => estimacionDePlatillo(db, (req.params as Q).id!, o.ahora()));

  // ----- menú -----
  app.get("/restaurante/menu", rest, async () => {
    const platillos = listarMenu(db, "vigentes");
    const porMoneda: Record<string, number> = {};
    for (const p of platillos) porMoneda[p.moneda] = (porMoneda[p.moneda] ?? 0) + 1; // se cuenta por moneda; no se suman precios de monedas distintas
    return { platillos, archivados: listarMenu(db, "archivados"), monedas: MONEDAS, porMoneda };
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
  app.delete("/restaurante/menu/:id", rest, async (req) => borrarPlatillo(db, (req.params as Q).id!, ahora()));
  app.post("/restaurante/menu/:id/restaurar", rest, async (req) => ({ platillo: restaurarPlatillo(db, (req.params as Q).id!) }));

  /** Importación por CSV: `confirmar: false` (por omisión) solo valida y muestra la vista previa; `true` guarda si no hay errores. */
  app.post("/restaurante/menu/importar", rest, async (req, res) => {
    const b = cuerpo(req);
    if (typeof b.csv !== "string") throw peticionInvalida('"csv" debe ser el texto del archivo.');
    const plan = planearMenu(db, (() => { try { return filasDeCsv(b.csv as string); } catch (e) { if (e instanceof ErrorCsv) throw peticionInvalida(e.message); throw e; } })());
    if (b.confirmar !== true) return respuestaPlan(plan, null);
    if (plan.some((r) => r.error !== null)) return res.code(422).send({ error: "Corrige las filas con error antes de guardar.", codigo: "csv_con_errores", ...respuestaPlan(plan, null) });
    return respuestaPlan(plan, aplicarMenu(db, plan, ahora()));
  });

  // ----- meseros y turnos (#52): alta, acceso propio (clave aleatoria; en la base solo su hash) y reloj de turno -----
  const idMesero = (req: FastifyRequest) => (req.params as Q).id!;
  app.get("/restaurante/meseros", rest, async () => ({
    meseros: meseros.listar(),
    turno: { pasoMinutos: PASO_MINUTOS, minimoMinutos: MIN_TURNO_MINUTOS, maximoMinutos: MAX_TURNO_MINUTOS, porOmisionMinutos: TURNO_POR_OMISION_MINUTOS },
    servidorMs: o.ahora(),
  }));
  /** Devuelve la clave de acceso en claro una sola vez; en la base solo queda su hash SHA-256. */
  app.post("/restaurante/meseros", rest, async (req, res) => {
    const b = cuerpo(req);
    return res.code(201).send(meseros.crear(validarNombre(b.nombre), validarMesas(b.mesas)));
  });
  app.patch("/restaurante/meseros/:id", rest, async (req) => {
    const b = cuerpo(req);
    if (b.nombre === undefined && b.mesas === undefined) throw peticionInvalida("Indica nombre o mesas.");
    return { mesero: meseros.editar(idMesero(req), { ...(b.nombre !== undefined && { nombre: validarNombre(b.nombre) }), ...(b.mesas !== undefined && { mesas: validarMesas(b.mesas) }) }) };
  });
  app.delete("/restaurante/meseros/:id", rest, async (req) => meseros.baja(idMesero(req)));
  app.post("/restaurante/meseros/:id/token", rest, async (req) => meseros.regenerarToken(idMesero(req)));
  app.delete("/restaurante/meseros/:id/token", rest, async (req) => meseros.revocarToken(idMesero(req)));
  app.post("/restaurante/meseros/:id/turno", rest, async (req, res) => {
    const b = cuerpo(req);
    const m = meseros.listar().find((x) => x.id === idMesero(req));
    if (!m) throw noEncontrado("este mesero");
    const minutos = validarMinutos(b.minutos === undefined ? TURNO_POR_OMISION_MINUTOS : b.minutos);
    return res.code(201).send({ turno: meseros.activarTurno(m.id, minutos, b.mesas === undefined ? m.mesas : validarMesas(b.mesas)) });
  });
  app.post("/restaurante/meseros/:id/turno/extender", rest, async (req) => ({ turno: meseros.extenderTurno(idMesero(req), validarMinutos(cuerpo(req).minutos)) }));
  app.delete("/restaurante/meseros/:id/turno", rest, async (req) => ({ turno: meseros.terminarTurno(idMesero(req)) }));

  // ----- estado de Pey (solo sí/no; los secretos viven en el entorno del servidor) -----
  app.get("/restaurante/pey", rest, async () => {
    const p = o.pey;
    return {
      configurado: p !== undefined && p.apiKey && p.secretoWebhook,
      modo: p?.modo ?? null, medio: p?.medio ?? null, apiKey: p?.apiKey ?? false, secretoWebhook: p?.secretoWebhook ?? false,
      urlWebhook: p?.urlPublica ? `${p.urlPublica.replace(/\/+$/, "")}/webhooks/pey` : null,
      webhookPos: avisoPos(),
      comoConfigurar: "npm run configurar",
    };
  });

  // ----- conexión con el POS (#44): aviso al cerrar mesas, configurable desde el panel -----
  const vistaPos = () => {
    const c = leerConfigPos(db);
    const llave = pos.maestra ? llaveMesa(db, pos.maestra, ahora()) : null;
    const publica = llave ?? llavePublicaMesa(db);
    const posKey = c?.llavePosPublica ? importarPublica(c.llavePosPublica) : null;
    const entorno = c === null && destinoPos(db, pos) !== null;
    return {
      version: VERSION_CONTRATO,
      origen: c ? "panel" : entorno ? "entorno" : "ninguno",
      activo: c?.activo ?? entorno, url: c?.url ?? "",
      host: avisoPos().host,
      apiKey: { configurada: c?.apiKeyConfigurada ?? false, ultimos4: c?.apiKeyUltimos4 ?? null },
      hmac: { configurado: c?.hmacConfigurado ?? entorno },
      identificadorMesa: c?.identificadorMesa ?? "numero", incluirPropinas: c?.incluirPropinas ?? true, incluirNombres: c?.incluirNombres ?? false, restauranteNombre: c?.restauranteNombre ?? "",
      llavePos: { publicaPem: c?.llavePosPublica ?? null, huella: posKey ? huella(posKey) : null },
      llaveMesa: publica ? { algoritmo: "ML-DSA-65", huella: publica.id, publicaPem: publica.publicaPem } : null,
      secretos: pos.maestra
        ? { puedeGuardar: true, motivo: null }
        : { puedeGuardar: false, motivo: MENSAJE_SIN_LLAVE },
      transito: { grupos: GRUPOS_TLS.split(":"), tlsMinimo: "1.3" },
    };
  };
  app.get("/restaurante/pos", rest, async () => vistaPos());
  app.put("/restaurante/pos", rest, async (req) => {
    const b = cuerpo(req);
    const c: CambiosPos = {};
    if (b.activo !== undefined) c.activo = booleano(b.activo, "activo");
    if (b.incluirPropinas !== undefined) c.incluirPropinas = booleano(b.incluirPropinas, "incluirPropinas");
    if (b.incluirNombres !== undefined) c.incluirNombres = booleano(b.incluirNombres, "incluirNombres");
    if (b.identificadorMesa !== undefined) {
      if (b.identificadorMesa !== "numero" && b.identificadorMesa !== "nombre") throw peticionInvalida('"identificadorMesa" debe ser "numero" o "nombre".');
      c.identificadorMesa = b.identificadorMesa;
    }
    if (b.restauranteNombre !== undefined) c.restauranteNombre = texto(b.restauranteNombre, "restauranteNombre", 80, true);
    if (b.url !== undefined) {
      c.url = texto(b.url, "url", 500, true);
      if (c.url !== "" && !urlWebhookValida(c.url, pos.opciones?.permitirHttpLocal)) throw peticionInvalida("La URL debe ser https, sin usuario ni contraseña, y no puede apuntar a una dirección interna.");
    }
    for (const campo of ["apiKey", "hmacSecreto"] as const) {
      const v = b[campo];
      if (v === undefined) continue;
      if (v === null) { c[campo] = null; continue; }
      if (typeof v !== "string" || v.length < 8 || v.length > 512 || !/^[\x21-\x7e]+$/.test(v)) throw peticionInvalida(`"${campo}" debe tener de 8 a 512 caracteres visibles, sin espacios.`);
      c[campo] = v;
    }
    if (b.llavePosPublica !== undefined) {
      if (b.llavePosPublica === null || b.llavePosPublica === "") c.llavePosPublica = null;
      else {
        if (typeof b.llavePosPublica !== "string" || b.llavePosPublica.length > 8000 || !importarPublica(b.llavePosPublica)) throw peticionInvalida("La llave pública del POS debe ser un PEM ML-DSA-65 (SPKI).");
        c.llavePosPublica = b.llavePosPublica.trim() + "\n";
      }
    }
    const previa = leerConfigPos(db);
    if ((c.activo ?? previa?.activo ?? false) && !(c.url ?? previa?.url)) throw peticionInvalida("Para activar el aviso escribe primero la URL https de tu POS.");
    if ((c.activo ?? false) && !pos.maestra) throw new ErrorApi(409, "sin_llave_maestra", MENSAJE_SIN_LLAVE); // sin llave maestra Mesa no puede firmar el aviso
    try {
      guardarConfigPos(db, pos.maestra, c, ahora());
    } catch (e) {
      if (e instanceof ErrorCifrado) throw new ErrorApi(409, e.codigo, MENSAJE_SIN_LLAVE);
      throw e;
    }
    return vistaPos();
  });
  /** Un solo intento con un evento de ejemplo (`prueba: true`); no se reintenta ni se guarda. */
  app.post("/restaurante/pos/prueba", rest, async () => {
    const v = destinoPos(db, pos, true);
    if (!v && !pos.maestra && leerConfigPos(db)?.url) throw new ErrorApi(409, "sin_llave_maestra", MENSAJE_SIN_LLAVE);
    if (!v) throw peticionInvalida("Guarda primero una URL https válida para tu POS.");
    const e = eventoDePrueba(v.contrato, new Date(o.ahora()), String(o.ahora()));
    const r = await enviarEvento(v.destino, e, o.ahora());
    return { eventoId: e.id, ...r, host: v.destino.url.host, firmaMesa: v.destino.llave !== null };
  });

  // ----- API de salida para un POS (genérica, versionada) -----
  app.get("/pos/v1/mesas", posAuth, async (req) => {
    const { desde, hasta, estado, limite, pagina } = q(req);
    if (estado !== undefined && !["abierta", "pagando", "cerrada"].includes(estado)) throw peticionInvalida('"estado" debe ser abierta, pagando o cerrada.');
    return conRango(() => listarPos(db, {
      desdeMs: desde === undefined ? null : parsearInstante(desde, "desde", false),
      hastaMs: hasta === undefined ? null : parsearInstante(hasta, "hasta", true),
      estado: estado ?? null, limite: entero(limite, "limite", 50, 1, 100), pagina: entero(pagina, "pagina", 1, 1, 1_000_000),
    }));
  });
  app.get("/pos/v1/mesas/:id", posAuth, async (req) => {
    const d = leerMesa(db, (req.params as Q).id!);
    if (!d) throw noEncontrado("esta mesa");
    return { version: "v1", mesa: mesaPos(db, d) };
  });
  /** El POS (o un adaptador) manda su menú: mismo esquema que el CSV más `idExterno`. Sincroniza sin duplicar. */
  app.post("/pos/v1/menu", posAuth, async (req, res) => {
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
    const recibido = req.headers["x-panel-token"];
    if (meseros.porToken(recibido)) return; // el mesero con acceso propio también lee el menú
    if (!o.panelToken) throw new ErrorApi(503, "panel_sin_configurar", "El panel del mesero no está configurado en el servidor.");
    if (!mismoToken(o.panelToken, recibido)) throw new ErrorApi(401, "token_invalido", "Falta el token del mesero o es incorrecto.");
  } }, async () => {
    // Solo se cobra en pesos (CoDi cobra en MXN): los platillos en otra moneda no se ofrecen aquí; `omitidos` dice cuántos quedaron fuera.
    const activos = listarMenu(db, "activos");
    const cobrables = activos.filter((p) => p.moneda === MONEDA_COBRABLE);
    return { platillos: cobrables.map(({ id, nombre, precioCentavos, categoria }) => ({ id, nombre, precioCentavos, categoria })), omitidos: activos.length - cobrables.length };
  });
}
