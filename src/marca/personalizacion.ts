// Menú "Personalización" del panel del restaurante: la marca se guarda en la base (tabla marca_guardada, migración v10)
// y manda sobre MESA_MARCA y marca.json, que quedan como respaldo. Publicar cambia la marca en uso sin reiniciar el servidor.
// Rutas con RESTAURANTE_TOKEN (bajo /api):
//   GET  /restaurante/marca                    estado: marca en uso, presets, combinaciones, paleta base
//   PUT  /restaurante/marca                    valida y publica (guarda la versión anterior)
//   POST /restaurante/marca/vista-previa       valida y devuelve el CSS y los contrastes SIN guardar
//   POST /restaurante/marca/logo               valida un PNG/SVG subido (base64) y lo devuelve normalizado
//   POST /restaurante/marca/logo-desde-sitio   busca el favicon de un sitio (ver favicon.ts) y lo devuelve
//   POST /restaurante/marca/deshacer           vuelve a la versión anterior (o al respaldo si no hay)

import type { DatabaseSync } from "node:sqlite";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { ErrorApi, peticionInvalida } from "../api/errores.ts";
import { mismoToken } from "../api/rutas.ts";
import { transaccion } from "../db.ts";
import { ALFA_FONDO, FONDOS, FORMAS, construirMarca, listarContrastes, logoDeBytes, paletasBase, revisarContraste, type Fondo, type Forma, type Logo, type Marca, type Paleta, type Tema } from "./marca.ts";
import { COMBINACIONES, FAMILIAS } from "./fuentes.ts";
import { ErrorFavicon, logoDesdeSitio, type OpcionesFavicon } from "./favicon.ts";
import { PRESETS, presetPorId } from "./presets.ts";
import { cssDeMarca, type MarcaViva } from "./rutas.ts";

export type Config = { preset: string | null; nombre: string; sucursal: string; combinacion: string; forma: Forma; fondo: Fondo; colores: Record<Tema, Paleta> };
type Fila = { config_json: string; logo: Uint8Array | null; logo_tipo: "svg" | "png" | null; publicada_en: string };

const MAX_BASE64 = Math.ceil((200 * 1024 * 4) / 3) + 8;
const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

// ---------- config <-> marca ----------

export const configDeMarca = (m: Marca, preset: string | null): Config =>
  ({ preset, nombre: m.nombre, sucursal: m.sucursal, combinacion: m.tipografia.combinacion ?? "mesa", forma: m.forma, fondo: m.fondo, colores: m.colores });

/** Valida lo que manda el panel y arma la marca. `errores` son motivos para rechazar (400); los avisos de contraste no lo son. */
export function marcaDeConfig(c: unknown, logo: Logo | null, mostrarFuncionaConMesa: boolean): { marca: Marca; preset: string | null; errores: string[] } {
  const vacia = construirMarca({}, "/", "personalizada");
  if (!esObjeto(c)) return { marca: vacia, preset: null, errores: ["El cuerpo debe ser un objeto con nombre, combinacion, forma, fondo y colores."] };
  const errores: string[] = [];
  const preset = c.preset === null || c.preset === undefined ? null : presetPorId(c.preset) ? presetPorId(c.preset)!.id : (errores.push("preset: no existe"), null);
  if (typeof c.nombre !== "string") errores.push("nombre: escribe el nombre del restaurante");
  if (c.sucursal !== undefined && c.sucursal !== null && typeof c.sucursal !== "string") errores.push("sucursal: debe ser texto");
  if (typeof c.combinacion !== "string" || !Object.hasOwn(COMBINACIONES, c.combinacion)) errores.push(`combinacion: usa una de ${Object.keys(COMBINACIONES).join(", ")}`);
  if (!esObjeto(c.colores) || !esObjeto(c.colores.dia) || !esObjeto(c.colores.noche)) errores.push("colores: faltan dia y noche");
  if (errores.length) return { marca: vacia, preset, errores };
  const col = c.colores as { dia: Record<string, unknown>; noche: Record<string, unknown> };
  const marca = construirMarca({
    nombre: c.nombre, sucursal: c.sucursal, mostrarFuncionaConMesa, forma: c.forma ?? "redondeada", fondo: c.fondo ?? "solido",
    colores: { dia: col.dia, noche: col.noche },
    ...(c.combinacion === "mesa" ? {} : { tipografia: { combinacion: c.combinacion } }),
  }, "/", "personalizada");
  marca.logo = logo;
  return { marca, preset, errores: marca.advertencias.filter((a) => !a.startsWith("Contraste bajo")) };
}

// ---------- base de datos ----------

const leerFila = (db: DatabaseSync, ranura: "actual" | "anterior") =>
  db.prepare("SELECT config_json, logo, logo_tipo, publicada_en FROM marca_guardada WHERE ranura = ?").get(ranura) as Fila | undefined;

function marcaDeFila(f: Fila, mostrar: boolean): { marca: Marca; preset: string | null } | null {
  try {
    const logo = f.logo && f.logo_tipo ? logoDeBytes(Buffer.from(f.logo)) : null;
    const r = marcaDeConfig(JSON.parse(f.config_json), logo, mostrar);
    return r.errores.length ? null : { marca: r.marca, preset: r.preset };
  } catch {
    return null;
  }
}

/** La marca publicada desde el panel, o null si no hay (o si lo guardado ya no es válido: entonces manda el respaldo). Nunca lanza. */
export function marcaPublicada(db: DatabaseSync, mostrar = true): Marca | null {
  const f = leerFila(db, "actual");
  const r = f ? marcaDeFila(f, mostrar) : null;
  if (f && !r) console.warn("Marca: la marca guardada en la base no es válida; se usa la del archivo.");
  return r?.marca ?? null;
}

function guardar(db: DatabaseSync, m: Marca, preset: string | null, ahora: string): void {
  transaccion(db, () => {
    db.exec("DELETE FROM marca_guardada WHERE ranura = 'anterior'");
    db.exec("INSERT INTO marca_guardada (ranura, config_json, logo, logo_tipo, publicada_en) SELECT 'anterior', config_json, logo, logo_tipo, publicada_en FROM marca_guardada WHERE ranura = 'actual'");
    db.prepare("INSERT OR REPLACE INTO marca_guardada (ranura, config_json, logo, logo_tipo, publicada_en) VALUES ('actual', ?, ?, ?, ?)")
      .run(JSON.stringify(configDeMarca(m, preset)), m.logo ? m.logo.datos : null, m.logo?.tipo ?? null, ahora);
  });
}

/** Vuelve a la versión anterior; sin anterior, quita la publicada y queda el respaldo. false si no había nada publicado. */
function deshacerUltima(db: DatabaseSync): boolean {
  return transaccion(db, () => {
    if (!leerFila(db, "actual")) return false;
    db.exec("DELETE FROM marca_guardada WHERE ranura = 'actual'");
    db.exec("UPDATE marca_guardada SET ranura = 'actual' WHERE ranura = 'anterior'");
    return true;
  });
}

// ---------- rutas ----------

export type OpcionesPersonalizacion = {
  token?: string;
  viva: MarcaViva;
  /** La marca de respaldo (MESA_MARCA o marca.json). */
  respaldo: Marca;
  ahora: () => number;
  favicon?: OpcionesFavicon;
};

const quitarBase64 = (s: unknown): Buffer => {
  if (typeof s !== "string" || s.length === 0 || s.length > MAX_BASE64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) throw peticionInvalida('"datos" debe ser la imagen en base64 (máx. 200 KB).');
  return Buffer.from(s, "base64");
};
const aBase64 = (l: Logo) => ({ tipo: l.tipo, hash: l.hash, datos: l.datos.toString("base64") });
const errorLogo = (e: unknown) => { throw e instanceof ErrorFavicon ? new ErrorApi(["entrada", "esquema", "no_permitido"].includes(e.codigo) ? 400 : 422, `logo_${e.codigo}`, e.message) : e; };

/** Peor contraste de un preset en cada tema, con el fondo de widgets que propone. */
const contrasteMinimo = (p: (typeof PRESETS)[number]) => {
  const todos = listarContrastes(p.colores, p.fondo);
  const min = (t: Tema) => Math.min(...todos.filter((c) => c.tema === t).map((c) => c.razon));
  return { dia: min("dia"), noche: min("noche") };
};
/** Familia y archivos del catálogo, para que el panel cargue las fuentes de las muestras desde /marca/fuentes/. */
const fuenteWeb = (familia: string) => ({ familia, archivos: (FAMILIAS[familia]?.archivos ?? []).map((a) => ({ id: a.archivo, pesos: a.pesos })) });

export async function rutasPersonalizacion(app: FastifyInstance, db: DatabaseSync, o: OpcionesPersonalizacion): Promise<void> {
  const exigir = async (req: FastifyRequest) => {
    if (!o.token) throw new ErrorApi(503, "restaurante_sin_configurar", "El panel del restaurante no está configurado en el servidor.");
    const auth = req.headers.authorization;
    const recibido = req.headers["x-restaurante-token"] ?? (typeof auth === "string" && auth.startsWith("Bearer ") ? auth.slice(7) : undefined);
    if (!mismoToken(o.token, recibido)) throw new ErrorApi(401, "token_invalido", "Falta el token del restaurante o es incorrecto.");
  };
  const rest = { preHandler: exigir };
  const mostrar = o.respaldo.mostrarFuncionaConMesa;
  const body = (req: FastifyRequest): Record<string, unknown> => {
    if (!esObjeto(req.body)) throw peticionInvalida("El cuerpo debe ser un objeto JSON.");
    return req.body;
  };

  /** Marca del borrador. `logo` ausente = el que está en uso; null = sin logo; { datos } = uno nuevo (se valida otra vez aquí). */
  const borrador = (b: Record<string, unknown>) => {
    let logo: Logo | null = o.viva.actual.logo;
    if (b.logo === null) logo = null;
    else if (b.logo !== undefined) {
      if (!esObjeto(b.logo)) throw peticionInvalida('"logo" debe ser null o { datos }.');
      try { logo = logoDeBytes(quitarBase64(b.logo.datos)); } catch (e) { throw e instanceof ErrorApi ? e : peticionInvalida((e as Error).message); }
    }
    const r = marcaDeConfig(b, logo, mostrar);
    if (r.errores.length) throw peticionInvalida(r.errores.join(" "));
    return r;
  };

  const estado = () => {
    const m = o.viva.actual;
    const publicada = leerFila(db, "actual");
    const preset = publicada ? (marcaDeFila(publicada, mostrar)?.preset ?? null) : null;
    return {
      origen: publicada ? "personalizada" : "respaldo",
      publicadaEn: publicada?.publicada_en ?? null,
      puedeDeshacer: Boolean(publicada),
      config: configDeMarca(m, preset),
      logo: m.logo ? { tipo: m.logo.tipo, hash: m.logo.hash, url: `/marca/logo?v=${m.logo.hash}` } : null,
      avisos: revisarContraste(m.colores, m.fondo),
      base: paletasBase(),
      presets: PRESETS.map((p) => ({ ...p, contraste: contrasteMinimo(p) })),
      combinaciones: Object.entries(COMBINACIONES).map(([clave, c]) => ({ clave, ...c, fuentes: { titulos: fuenteWeb(c.titulos), texto: fuenteWeb(c.texto) } })),
      formas: FORMAS,
      fondos: FONDOS,
      alfaFondo: ALFA_FONDO,
    };
  };

  app.get("/restaurante/marca", rest, async (_req, res) => res.header("Cache-Control", "no-store").send(estado()));

  app.put("/restaurante/marca", rest, async (req, res) => {
    const { marca, preset } = borrador(body(req));
    guardar(db, marca, preset, new Date(o.ahora()).toISOString());
    o.viva.actual = marca; // aplica a toda la app sin reiniciar
    return res.header("Cache-Control", "no-store").send(estado());
  });

  app.post("/restaurante/marca/vista-previa", rest, async (req, res) => {
    const { marca } = borrador(body(req));
    const logo = marca.logo ? (marca.logo === o.viva.actual.logo ? `/marca/logo?v=${marca.logo.hash}` : `data:${marca.logo.tipo === "svg" ? "image/svg+xml" : "image/png"};base64,${marca.logo.datos.toString("base64")}`) : null;
    return res.header("Cache-Control", "no-store").send({
      css: cssDeMarca(marca), nombre: marca.nombre, sucursal: marca.sucursal, logo, mostrarPie: marca.mostrarFuncionaConMesa,
      contrastes: listarContrastes(marca.colores, marca.fondo), avisos: revisarContraste(marca.colores, marca.fondo),
    });
  });

  app.post("/restaurante/marca/logo", rest, async (req, res) => {
    let logo: Logo;
    try { logo = logoDeBytes(quitarBase64(body(req).datos)); } catch (e) { throw e instanceof ErrorApi ? e : peticionInvalida((e as Error).message); }
    return res.send({ logo: aBase64(logo) });
  });

  // Cada llamada puede abrir una conexión a un sitio externo: tope de 10 por minuto.
  let ventana: number[] = [];
  app.post("/restaurante/marca/logo-desde-sitio", rest, async (req, res) => {
    const t = o.ahora();
    ventana = ventana.filter((x) => t - x < 60_000);
    if (ventana.length >= (o.favicon?.limitePorMinuto ?? 10)) throw new ErrorApi(429, "demasiadas_peticiones", "Hiciste muchos intentos seguidos. Espera un minuto.");
    ventana.push(t);
    try {
      const r = await logoDesdeSitio(body(req).url, o.favicon);
      return res.send({ logo: aBase64(r.logo), desde: r.host });
    } catch (e) { return errorLogo(e); }
  });

  app.post("/restaurante/marca/deshacer", rest, async (_req, res) => {
    if (!deshacerUltima(db)) throw new ErrorApi(409, "nada_que_deshacer", "Todavía no has publicado ninguna personalización.");
    o.viva.actual = marcaPublicada(db, mostrar) ?? o.respaldo;
    return res.header("Cache-Control", "no-store").send(estado());
  });
}
