// Marca configurable (white label): nombre, colores, tipografía y logo de cada restaurante.
// Todo se valida al arrancar. Un valor malo se ignora con una advertencia; un archivo roto deja la
// marca de Mesa por omisión. Nunca lanza: el servidor no puede caerse por una marca.

import { createHash } from "node:crypto";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { COMBINACIONES, FAMILIAS } from "./fuentes.ts";
import { errorTextoMarca } from "./nombres.ts";
import { contraste, esValorDeToken, leerColor, mezclar, type Rgb } from "./color.ts";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

export const MAX_LOGO_BYTES = 200 * 1024;
export const MAX_FUENTE_BYTES = 1024 * 1024;

export type Tema = "dia" | "noche";
export type Paleta = Record<string, string>;
/** `peso` es un número ("700") o un rango de fuente variable ("100 900"); `id` es el nombre con el que se sirve. */
export type ArchivoFuente = { peso: string; datos: Buffer; id: string };
export type Fuente = { familia: string; archivos: ArchivoFuente[]; respaldo: "serif" | "sans-serif" };
export type Logo = { tipo: "svg" | "png"; datos: Buffer; hash: string };

/** Esquinas de tarjetas, botones y campos (de `--radio-s/m/l/pildora`); `redondeada` es como hoy. */
export const FORMAS = ["recta", "suave", "redondeada", "amplia"] as const;
export type Forma = (typeof FORMAS)[number];
/** Fondo de los widgets: sólido (como hoy), translúcido, desenfoque ("liquid glass") o solo contorno. */
export const FONDOS = ["solido", "translucido", "cristal", "contorno"] as const;
export type Fondo = (typeof FONDOS)[number];
/** Opacidad de la superficie de un widget por estilo; el contraste se calcula con ella sobre `--fondo`. */
export const ALFA_FONDO: Record<Fondo, number> = { solido: 1, translucido: 0.72, cristal: 0.55, contorno: 0 };

export type Marca = {
  nombre: string;
  /** Sucursal (opcional, "" = ninguna): se muestra debajo del nombre. */
  sucursal: string;
  mostrarFuncionaConMesa: boolean;
  /** Solo los tokens que difieren de `diseno/tokens.css`. */
  colores: Record<Tema, Paleta>;
  /** `combinacion` es la clave elegida de `COMBINACIONES`, si hubo. */
  tipografia: { combinacion?: string; titulos?: Fuente; texto?: Fuente };
  logo: Logo | null;
  forma: Forma;
  fondo: Fondo;
  /** Qué se cargó: ruta del archivo o "por omisión". */
  origen: string;
  advertencias: string[];
};


// ---------- tokens de color de diseno/tokens.css ----------

let tokens: Record<Tema, Paleta> | null = null;
/** Paletas Día y Noche tal como las define `diseno/tokens.css` (colores y las sombras duras; sin medidas). */
export function paletasBase(): Record<Tema, Paleta> {
  if (tokens) return tokens;
  const css = readFileSync(join(raiz, "diseno", "tokens.css"), "utf8");
  const bloque = (cabecera: RegExp) => {
    const m = cabecera.exec(css);
    const fin = m ? css.indexOf("}", m.index) : -1;
    const p: Paleta = {};
    if (m && fin > 0) for (const d of css.slice(m.index + m[0].length, fin).matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) {
      if ((!d[1]!.startsWith("sombra") || /^sombra-[12]$/.test(d[1]!)) && esValorDeToken(d[1]!, d[2]!.trim())) p[d[1]!] = d[2]!.trim();
    }
    return p;
  };
  tokens = { dia: bloque(/:root, \[data-theme="dia"\] \{/), noche: bloque(/\[data-theme="noche"\] \{/) };
  return tokens;
}

// ---------- carga ----------

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Marca de Mesa tal cual hoy: nada que sobrescribir. */
export function marcaPorOmision(advertencias: string[] = [], origen = "por omisión"): Marca {
  return { nombre: "Mesa", sucursal: "", mostrarFuncionaConMesa: true, colores: { dia: {}, noche: {} }, tipografia: {}, logo: null, forma: "redondeada", fondo: "solido", origen, advertencias };
}

/** Nombres que sugerirían un producto oficial de Pey o Banxico (AGENTS.md §2.3). */

function dentroDe(dir: string, rel: unknown, campo: string): string {
  if (typeof rel !== "string" || !rel || rel.includes("\0") || isAbsolute(rel)) throw new Error(`${campo}: usa una ruta relativa a la carpeta de la marca`);
  const real = realpathSync(resolve(dir, rel)); // lanza si no existe
  const r = relative(realpathSync(dir), real);
  if (r.startsWith("..") || isAbsolute(r)) throw new Error(`${campo}: el archivo debe estar dentro de la carpeta de la marca`);
  return real;
}

function leerArchivo(real: string, max: number, campo: string): Buffer {
  const st = statSync(real);
  if (!st.isFile()) throw new Error(`${campo}: no es un archivo`);
  if (st.size > max) throw new Error(`${campo}: pesa ${Math.ceil(st.size / 1024)} KB y el máximo es ${Math.floor(max / 1024)} KB`);
  return readFileSync(real);
}

const hash = (b: Buffer) => createHash("sha256").update(b).digest("hex").slice(0, 10);

/** Motivo por el que un SVG no se acepta, o null. Defensa en profundidad: además se sirve con CSP y solo como imagen. */
export function motivoSvgInseguro(texto: string): string | null {
  const reglas: [RegExp, string][] = [
    [/<\s*script/i, "trae <script>"],
    [/\bon[a-z]+\s*=/i, "trae atributos on*="],
    [/javascript\s*:/i, "trae javascript:"],
    [/<\s*(foreignObject|iframe|embed|object|audio|video)\b/i, "trae elementos activos"],
    [/<!ENTITY/i, "trae entidades"],
    [/href\s*=\s*["']?\s*[^#"'\s]/i, "enlaza recursos externos"],
    [/url\(\s*["']?\s*[^#"'\s)]/i, "enlaza recursos externos"],
    [/@import/i, "trae @import"],
    [/&#x?[0-9a-f]+;/i, "trae referencias numéricas (&#…;) que pueden esconder javascript:"],
    [/<!DOCTYPE[^>]*\[/i, "trae un DOCTYPE con definiciones"],
    [/<\s*(?:set|animate|animateTransform|animateMotion)\b/i, "trae animaciones que pueden cambiar atributos"],
  ];
  for (const [re, motivo] of reglas) if (re.test(texto)) return motivo;
  return null;
}

const FIRMA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * Logo a partir de bytes (subida o descarga): el tipo se decide por la FIRMA del PNG o por el contenido del SVG, nunca por la extensión.
 * Lanza con un mensaje en español si pesa más de 200 KB, no es PNG ni SVG, o el SVG trae algo activo.
 */
export function logoDeBytes(datos: Buffer): Logo {
  if (datos.length === 0) throw new Error("logo: el archivo está vacío");
  if (datos.length > MAX_LOGO_BYTES) throw new Error(`logo: pesa ${Math.ceil(datos.length / 1024)} KB y el máximo es ${Math.floor(MAX_LOGO_BYTES / 1024)} KB`);
  if (datos.subarray(0, 8).equals(FIRMA_PNG)) return { tipo: "png", datos, hash: hash(datos) };
  const t = datos.toString("utf8").replace(/^\uFEFF/, "");
  if (t.includes("\0") || !/<svg[\s>]/i.test(t)) throw new Error("logo: solo se aceptan imágenes PNG o SVG de verdad");
  const mal = motivoSvgInseguro(t);
  if (mal) throw new Error(`logo: el SVG se rechazó porque ${mal}`);
  return { tipo: "svg", datos, hash: hash(datos) };
}

function leerLogo(dir: string, valor: unknown): Logo {
  const real = dentroDe(dir, valor, "logo");
  const ext = /\.(svg|png)$/i.exec(real)?.[1]?.toLowerCase() as "svg" | "png" | undefined;
  if (!ext) throw new Error("logo: solo se aceptan .svg o .png");
  const datos = leerArchivo(real, MAX_LOGO_BYTES, "logo");
  if (ext === "png") {
    if (!datos.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) throw new Error("logo: el archivo no es un PNG válido");
  } else {
    const t = datos.toString("utf8");
    if (!/<svg[\s>]/i.test(t)) throw new Error("logo: el archivo no es un SVG válido");
    const mal = motivoSvgInseguro(t);
    if (mal) throw new Error(`logo: el SVG se rechazó porque ${mal}`);
  }
  return { tipo: ext, datos, hash: hash(datos) };
}

function leerFuente(dir: string, v: unknown, campo: string): Fuente {
  if (!esObjeto(v)) throw new Error(`${campo}: debe ser un objeto con "familia"`);
  const familia = v.familia;
  if (typeof familia !== "string" || !/^[\p{L}\p{N}][\p{L}\p{N} -]{0,59}$/u.test(familia)) throw new Error(`${campo}.familia: usa solo letras, números, espacios y guiones (máx. 60)`);
  const archivos: ArchivoFuente[] = [];
  if (v.archivos !== undefined) {
    if (!Array.isArray(v.archivos) || v.archivos.length > 6) throw new Error(`${campo}.archivos: lista de hasta 6 archivos { archivo, peso }`);
    for (const [i, a] of v.archivos.entries()) {
      const c = `${campo}.archivos[${i}]`;
      try {
        if (!esObjeto(a)) throw new Error(`${c}: debe ser { archivo, peso }`);
        if (typeof a.archivo !== "string" || !/\.woff2$/i.test(a.archivo)) throw new Error(`${c}.archivo: solo .woff2`);
        const peso = a.peso === undefined ? 400 : a.peso;
        if (typeof peso !== "number" || !Number.isInteger(peso) || peso < 100 || peso > 900) throw new Error(`${c}.peso: entero entre 100 y 900`);
        const datos = leerArchivo(dentroDe(dir, a.archivo, `${c}.archivo`), MAX_FUENTE_BYTES, `${c}.archivo`);
        if (datos.subarray(0, 4).toString("latin1") !== "wOF2") throw new Error(`${c}.archivo: no es un WOFF2 válido`);
        archivos.push({ peso: String(peso), datos, id: `${hash(datos)}.woff2` });
      } catch (e) {
        (v as { _avisos?: string[] })._avisos = [...((v as { _avisos?: string[] })._avisos ?? []), (e as Error).message];
      }
    }
  }
  return { familia, archivos, respaldo: "sans-serif" };
}

const DIR_FUENTES = join(raiz, "marca", "fuentes");
const cacheCatalogo = new Map<string, Fuente>();
/** Una familia del catálogo con sus .woff2 de `marca/fuentes/`. Lanza si falta el archivo. */
export function fuenteDelCatalogo(familia: string): Fuente {
  const enCache = cacheCatalogo.get(familia);
  if (enCache) return enCache;
  const c = FAMILIAS[familia];
  if (!c) throw new Error(`familia "${familia}" fuera del catálogo`);
  const f: Fuente = { familia, respaldo: c.respaldo, archivos: c.archivos.map((a) => ({ peso: a.pesos, id: a.archivo, datos: readFileSync(a.ruta ? join(raiz, a.ruta) : join(DIR_FUENTES, a.archivo)) })) };
  cacheCatalogo.set(familia, f);
  return f;
}

type Avisos = string[];

function leerColores(v: unknown, avisos: Avisos): Record<Tema, Paleta> {
  const base = paletasBase();
  const fuera: Record<Tema, Paleta> = { dia: {}, noche: {} };
  if (v === undefined) return fuera;
  if (!esObjeto(v)) { avisos.push('colores: debe ser un objeto con "todos", "dia" y/o "noche"; se ignoró'); return fuera; }
  const efectivo: Record<Tema, Paleta> = { dia: { ...base.dia }, noche: { ...base.noche } };
  for (const grupo of Object.keys(v)) {
    if (!["todos", "dia", "noche"].includes(grupo)) { avisos.push(`colores.${grupo}: grupo desconocido; usa "todos", "dia" o "noche"`); continue; }
    const g = v[grupo];
    if (!esObjeto(g)) { avisos.push(`colores.${grupo}: debe ser un objeto; se ignoró`); continue; }
    const temas: Tema[] = grupo === "todos" ? ["dia", "noche"] : [grupo as Tema];
    for (const [token, valor] of Object.entries(g)) {
      const t = token.replace(/^--/, "");
      if (!Object.hasOwn(base.dia, t)) { avisos.push(`colores.${grupo}.${token}: token desconocido; se ignoró`); continue; }
      if (typeof valor !== "string" || !esValorDeToken(t, valor)) { avisos.push(`colores.${grupo}.${token}: no es un valor válido para ese token (color CSS, o "3px 3px 0 <color>" en las sombras); se ignoró`); continue; }
      for (const tema of temas) efectivo[tema][t] = valor;
    }
  }
  for (const tema of ["dia", "noche"] as Tema[]) for (const [t, valor] of Object.entries(efectivo[tema])) if (valor !== base[tema][t]) fuera[tema][t] = valor;
  return fuera;
}

/** Valor final de un token en un tema, resolviendo `var(--otro)`. */
export function resolverToken(paleta: Paleta, token: string): Rgb | null {
  let v = paleta[token];
  for (let i = 0; i < 5 && v; i++) {
    const m = /^var\(--([a-z0-9-]+)\)$/.exec(v);
    if (!m) break;
    v = paleta[m[1]!];
  }
  return v ? leerColor(v) : null;
}

const PARES: [string, string][] = [
  ["tinta", "fondo"], ["tinta", "superficie"], ["tinta", "superficie-hundida"], ["tinta", "primario-suave"],
  ["tinta-suave", "fondo"], ["tinta-suave", "superficie"], ["tinta-suave", "superficie-hundida"],
  ["primario", "fondo"], ["primario", "superficie"], ["sobre-primario", "primario"], ["sobre-primario", "primario-presionado"],
  ["sobre-acento", "rosa"], ["sobre-acento", "mango"], ["sobre-acento", "alberca"], ["sobre-acento", "limon"],
  ["pendiente", "pendiente-fondo"], ["pagado", "pagado-fondo"], ["faltante", "faltante-fondo"], ["cancelado", "cancelado-fondo"], ["error", "error-fondo"],
];

export type Contraste = { tema: Tema; texto: string; fondo: string; razon: number; ok: boolean };

/**
 * Contraste WCAG de cada par texto/fondo en los dos temas. Con un fondo de widget translúcido, de cristal o de solo contorno,
 * `superficie` y `superficie-hundida` se evalúan como se ven: mezclados con `--fondo` (o, sin fondo, iguales a él).
 * Con el desenfoque se supone que lo que queda detrás es el `--fondo` liso, que es lo que hay en las apps.
 */
export function listarContrastes(colores: Record<Tema, Paleta>, fondo: Fondo = "solido"): Contraste[] {
  const base = paletasBase();
  const salida: Contraste[] = [];
  for (const tema of ["dia", "noche"] as Tema[]) {
    const p = { ...base[tema], ...colores[tema] };
    let detras = resolverToken(p, "fondo");
    // Con cristal el CSS pone dos manchas de color (primario 14 % y rosa 10 %) detrás de los widgets; se evalúa con ambas encima.
    const prim = resolverToken(p, "primario"), rosa = resolverToken(p, "rosa");
    if (fondo === "cristal" && detras && prim && rosa) detras = mezclar(rosa, mezclar(prim, detras, 0.14), 0.1);
    const color = (t: string): Rgb | null => {
      const c = resolverToken(p, t);
      if (c && detras && (t === "superficie" || t === "superficie-hundida") && fondo !== "solido") return mezclar(c, detras, ALFA_FONDO[fondo]);
      return c;
    };
    for (const [a, b] of PARES) {
      const ca = color(a), cb = color(b);
      if (!ca || !cb || ca.a < 1 || cb.a < 1) continue;
      const razon = contraste(ca, cb);
      salida.push({ tema, texto: a, fondo: b, razon, ok: razon >= 4.5 });
    }
  }
  return salida;
}

/** Pares texto/fondo que no llegan a 4.5:1 (WCAG AA, texto normal) con la marca aplicada. */
export function revisarContraste(colores: Record<Tema, Paleta>, fondo: Fondo = "solido"): string[] {
  return listarContrastes(colores, fondo).filter((c) => !c.ok)
    .map((c) => `Contraste bajo en tema ${c.tema}: --${c.texto} sobre --${c.fondo} da ${c.razon.toFixed(2)}:1 y WCAG AA pide 4.5:1.`);
}

/** Valida el contenido de un archivo de marca. `dir` es la carpeta de la que salen logo y fuentes. */
export function construirMarca(crudo: unknown, dir: string, origen: string): Marca {
  const m = marcaPorOmision([], origen);
  const avisos = m.advertencias;
  if (!esObjeto(crudo)) { avisos.push("La marca debe ser un objeto JSON; se usó la marca por omisión."); return m; }
  const conocidos = ["nombre", "sucursal", "mostrarFuncionaConMesa", "colores", "tipografia", "logo", "forma", "fondo", "$comentario"];
  for (const k of Object.keys(crudo)) if (!conocidos.includes(k)) avisos.push(`${k}: campo desconocido; se ignoró`);

  if (crudo.nombre !== undefined) {
    const n = typeof crudo.nombre === "string" ? crudo.nombre.trim() : "";
    const e = errorTextoMarca(n, { obligatorio: true, etiqueta: "el nombre" });
    if (e) avisos.push(`nombre: ${e}`);
    else m.nombre = n;
  }
  if (crudo.sucursal !== undefined && crudo.sucursal !== null) {
    const t = typeof crudo.sucursal === "string" ? crudo.sucursal.trim() : null;
    const e = t === null ? "Debe ser texto." : errorTextoMarca(t, { obligatorio: false, etiqueta: "la sucursal" });
    if (e) avisos.push(`sucursal: ${e}`);
    else m.sucursal = t!;
  }
  if (crudo.mostrarFuncionaConMesa !== undefined) {
    if (typeof crudo.mostrarFuncionaConMesa === "boolean") m.mostrarFuncionaConMesa = crudo.mostrarFuncionaConMesa;
    else avisos.push("mostrarFuncionaConMesa: debe ser true o false; se usó true");
  }
  m.colores = leerColores(crudo.colores, avisos);
  if (crudo.forma !== undefined) {
    if ((FORMAS as readonly unknown[]).includes(crudo.forma)) m.forma = crudo.forma as Forma;
    else avisos.push(`forma: usa una de ${FORMAS.join(", ")}; se usó "redondeada"`);
  }
  if (crudo.fondo !== undefined) {
    if ((FONDOS as readonly unknown[]).includes(crudo.fondo)) m.fondo = crudo.fondo as Fondo;
    else avisos.push(`fondo: usa uno de ${FONDOS.join(", ")}; se usó "solido"`);
  }

  if (crudo.tipografia !== undefined) {
    const t = crudo.tipografia;
    if (!esObjeto(t)) avisos.push("tipografia: debe ser un objeto con combinacion, titulos y/o texto; se ignoró");
    else {
      for (const k of Object.keys(t)) if (!["combinacion", "titulos", "texto"].includes(k)) avisos.push(`tipografia.${k}: campo desconocido; usa "combinacion", "titulos" o "texto"`);
      if (t.combinacion !== undefined) {
        const c = typeof t.combinacion === "string" && Object.hasOwn(COMBINACIONES, t.combinacion) ? COMBINACIONES[t.combinacion] : undefined;
        if (!c) avisos.push(`tipografia.combinacion: "${String(t.combinacion).slice(0, 40)}" no existe; usa una de ${Object.keys(COMBINACIONES).join(", ")}`);
        else {
          try {
            m.tipografia = { combinacion: t.combinacion as string, titulos: fuenteDelCatalogo(c.titulos), texto: fuenteDelCatalogo(c.texto) };
          } catch (e) { avisos.push(`tipografia.combinacion: ${(e as Error).message}; corre "node scripts/copiar-fuentes.ts"`); }
        }
      }
      // Avanzado: titulos/texto reemplazan esa parte. Una familia del catálogo se toma de marca/fuentes/;
      // una propia necesita sus .woff2 en la carpeta de la marca (o queda como fuente del sistema).
      for (const k of ["titulos", "texto"] as const) {
        if (t[k] === undefined) continue;
        const crudoF = t[k];
        try {
          const f = esObjeto(crudoF) && typeof crudoF.familia === "string" && Object.hasOwn(FAMILIAS, crudoF.familia) && crudoF.archivos === undefined
            ? fuenteDelCatalogo(crudoF.familia)
            : leerFuente(dir, crudoF, `tipografia.${k}`);
          for (const a of (crudoF as { _avisos?: string[] })._avisos ?? []) avisos.push(a);
          m.tipografia[k] = f;
        } catch (e) { avisos.push(`${(e as Error).message}; se usó la fuente por omisión`); }
      }
    }
  }
  if (crudo.logo !== undefined && crudo.logo !== null) {
    try { m.logo = leerLogo(dir, crudo.logo); } catch (e) { avisos.push(`${(e as Error).message}; se muestra el nombre sin logo`); }
  }
  avisos.push(...revisarContraste(m.colores, m.fondo));
  return m;
}

/**
 * Carga la marca: el archivo de `MESA_MARCA` si está definida, si no `marca/marca.json` del repo.
 * Cualquier fallo devuelve la marca por omisión con la advertencia; no lanza.
 */
export function cargarMarca(env: Record<string, string | undefined> = process.env): Marca {
  const ruta = env.MESA_MARCA ? resolve(env.MESA_MARCA) : join(raiz, "marca", "marca.json");
  try {
    const crudo: unknown = JSON.parse(readFileSync(ruta, "utf8"));
    return construirMarca(crudo, dirname(ruta), ruta);
  } catch (e) {
    return marcaPorOmision([`No pude cargar la marca de ${ruta} (${(e as Error).message}). Arranca con la marca de Mesa por omisión.`]);
  }
}
