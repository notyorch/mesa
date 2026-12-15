// CSS, JSON, logo, fuentes y muestras de la marca, y el relleno de los HTML de las apps.

import type { FastifyInstance } from "fastify";
import { ALFA_FONDO, fuenteDelCatalogo, paletasBase, resolverToken, type Forma, type Fuente, type Marca, type Tema } from "./marca.ts";
import { contraste } from "./color.ts";
import { COMBINACIONES, FAMILIAS } from "./fuentes.ts";

const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Solo deja pasar lo que puede ir dentro de un valor CSS sin cerrar nada; los valores ya están validados, esto es el segundo seguro. */
const escCss = (s: string) => s.replace(/[^\p{L}\p{N}#%.,()\s/-]/gu, "");

const urlLogo = (m: Marca) => (m.logo ? `/marca/logo?v=${m.logo.hash}` : null);
const urlFuente = (id: string) => `/marca/fuentes/${id}`;

const pila = (f: Fuente) => `'${escCss(f.familia)}', ${f.respaldo === "serif" ? "Georgia, serif" : "system-ui, sans-serif"}`;
const fontFace = (f: Fuente) => f.archivos.map((a) =>
  `@font-face { font-family: "${escCss(f.familia)}"; src: url("${urlFuente(a.id)}") format("woff2"); font-weight: ${escCss(a.peso)}; font-style: normal; font-display: swap; }`);

/** Reglas fijas de la cabecera de marca. Solo `var(--token)`. El pie de pago "Con tecnologías de Mesa" vive en `diseno/marca.css`. */
const CSS_ESTRUCTURA = `.m-marca { display: flex; align-items: center; gap: var(--espacio-3); padding: var(--espacio-3) var(--espacio-4); box-sizing: border-box; max-width: var(--ancho-mesero); margin: 0 auto; color: var(--tinta); }
.m-marca__logo { display: block; height: 40px; width: auto; max-width: 160px; object-fit: contain; }
.m-marca__nombre { font-family: var(--font-display); font-size: 24px; line-height: 28px; font-weight: 800; letter-spacing: -0.02em; overflow-wrap: anywhere; }
.m-marca__texto { display: flex; flex-direction: column; min-width: 0; }
.m-marca__sucursal { font-family: var(--font-ui); font-size: 14px; line-height: 20px; font-weight: 500; color: var(--tinta-suave); overflow-wrap: anywhere; }
.panel__logo .m-marca__sucursal { font-size: 12px; line-height: 16px; }
.panel__logo .m-marca { padding: 0; margin: 0; max-width: none; }
.panel__logo .m-marca__logo { height: 32px; }
.panel__logo .m-marca__nombre { font-size: 20px; line-height: 24px; }
`;

/** Radios por forma (de `--radio-*` en diseno/tokens.css). `redondeada` es lo de hoy y no escribe nada. */
const RADIOS: Record<Forma, [string, string, string, string] | null> = {
  recta: ["0", "0", "0", "0"],
  suave: ["4px", "8px", "12px", "10px"],
  redondeada: null,
  amplia: ["16px", "24px", "32px", "999px"],
};

/** Widgets con fondo de superficie. Las exclusiones van en :where() para no subir la especificidad (el :active y los estados elegidos siguen mandando). */
const WIDGETS = [
  ".m-resumen", ".m-mesa", ".m-fila", ".m-campo__caja", ".tarjeta", ".cuenta", ".cifra", ".grafica", ".recibo__hoja",
  '.m-boton--secundario:where(:not(:disabled):not([aria-disabled="true"]))',
  '.m-chip:where(:not([aria-pressed="true"]):not([aria-checked="true"]):not(:disabled))',
  '.m-platillo:where(:not([aria-pressed="true"]):not(.m-platillo--todos))',
].join(",\n");

/**
 * Fondo de los widgets. Sólido es lo de hoy. Translúcido y cristal usan `color-mix` (sin él, el widget se queda sólido, que es AA).
 * Cristal añade `backdrop-filter` solo donde existe (si no, se queda translúcido) y un brillo suave; con `prefers-reduced-transparency: reduce` vuelve a sólido.
 * El contraste de cada estilo se calcula en `listarContrastes` con la misma opacidad.
 */
function cssFondo(fondo: Marca["fondo"]): string[] {
  const mezcla = (alfa: number) => `color-mix(in srgb, var(--superficie) ${Math.round(alfa * 100)}%, transparent)`;
  if (fondo === "solido") return [];
  if (fondo === "contorno") return [`${WIDGETS} { background: transparent; box-shadow: none; }`];
  const sup = "@supports (background: color-mix(in srgb, red 50%, transparent))";
  const reglas = [`${sup} { ${WIDGETS} { background: ${mezcla(ALFA_FONDO[fondo])}; } }`];
  if (fondo === "cristal") {
    reglas.push(`${sup} { ${WIDGETS} { background-image: linear-gradient(160deg, rgba(255, 255, 255, 0.22), rgba(255, 255, 255, 0) 45%); border-color: color-mix(in srgb, var(--linea-control) 35%, transparent); } }`);
    reglas.push(`@supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) { ${WIDGETS} { -webkit-backdrop-filter: blur(14px) saturate(1.4); backdrop-filter: blur(14px) saturate(1.4); } }`);
  }
  if (fondo === "cristal") {
    // Dos manchas de color detrás de los widgets, para que el desenfoque tenga algo que difuminar.
    reglas.push(`${sup} { body { background-image: radial-gradient(60rem 40rem at 8% -10%, color-mix(in srgb, var(--primario) 14%, transparent), transparent 65%), radial-gradient(50rem 36rem at 100% 12%, color-mix(in srgb, var(--rosa) 10%, transparent), transparent 65%); background-attachment: fixed; } }`);
  }
  reglas.push(`@media (prefers-reduced-transparency: reduce) { ${WIDGETS} { background: var(--superficie); background-image: none; border-color: var(--linea-control); -webkit-backdrop-filter: none; backdrop-filter: none; }${fondo === "cristal" ? " body { background-image: none; }" : ""} }`);
  return reglas;
}

/** Genera `/marca.css`: variables de color por tema, familias y @font-face (solo de las fuentes elegidas). Con la marca por omisión solo trae la estructura. */
export function cssDeMarca(m: Marca): string {
  const partes: string[] = [];
  const vistas = new Set<Fuente>();
  for (const f of [m.tipografia.titulos, m.tipografia.texto]) if (f && !vistas.has(f)) { vistas.add(f); partes.push(...fontFace(f)); }
  const raizVars: string[] = [];
  if (m.tipografia.titulos) raizVars.push(`--font-display: ${pila(m.tipografia.titulos)};`);
  if (m.tipografia.texto) raizVars.push(`--font-ui: ${pila(m.tipografia.texto)};`);
  if (raizVars.length) partes.push(`:root { ${raizVars.join(" ")} }`);
  const sel: Record<Tema, string> = { dia: ':root, [data-theme="dia"]', noche: '[data-theme="noche"]' };
  for (const tema of ["dia", "noche"] as Tema[]) {
    const base = paletasBase()[tema];
    const vars = Object.entries(m.colores[tema]).filter(([t]) => t in base).map(([t, v]) => `--${t}: ${escCss(v)};`);
    if (vars.length) partes.push(`${sel[tema]} { ${vars.join(" ")} }`);
  }
  partes.push(...cssLogoDelPie(m));
  const r = RADIOS[m.forma];
  if (r) partes.push(`:root { --radio-s: ${r[0]}; --radio-m: ${r[1]}; --radio-l: ${r[2]}; --radio-pildora: ${r[3]}; }`);
  partes.push(...cssFondo(m.fondo));
  return `/* Marca de ${escCss(m.nombre)}: se carga después de diseno/tokens.css, bundle.css y diseno/marca.css. */\n${partes.join("\n")}${partes.length ? "\n" : ""}${CSS_ESTRUCTURA}`;
}

/**
 * Color del logotipo de Mesa en el pie de pago (fondo --primario). `diseno/marca.css` ya lo resuelve para los
 * primarios de Mesa (Día blanco, Noche negro). Si la marca cambia el --primario de un tema, se calcula el contraste
 * WCAG de blanco y de negro contra ese primario y se muestra el de mayor razón.
 */
export function logoDelPie(m: Marca, tema: Tema): "blanco" | "negro" | null {
  if (!m.colores[tema].primario) return null;
  const p = resolverToken({ ...paletasBase()[tema], ...m.colores[tema] }, "primario");
  if (!p) return null;
  return contraste(p, { r: 255, g: 255, b: 255, a: 1 }) >= contraste(p, { r: 0, g: 0, b: 0, a: 1 }) ? "blanco" : "negro";
}
function cssLogoDelPie(m: Marca): string[] {
  const reglas: string[] = [];
  for (const tema of ["dia", "noche"] as Tema[]) {
    const c = logoDelPie(m, tema);
    if (!c) continue;
    const otro = c === "blanco" ? "negro" : "blanco";
    reglas.push(`html[data-theme="${tema}"] .pie-marca .marca-img--${c} { display: block; } html[data-theme="${tema}"] .pie-marca .marca-img--${otro} { display: none; }`);
  }
  return reglas;
}

/** Cabecera y pie de marca como HTML; el nombre se escapa y el logo va como <img>, nunca inline. */
export function cabeceraHtml(m: Marca): string {
  const logo = urlLogo(m);
  // Marca de Mesa sin logo: las apps se quedan como hoy, sin cabecera extra.
  if (!logo && m.nombre === "Mesa" && !m.sucursal) return "";
  const nombre = `<span class="m-marca__nombre">${escHtml(m.nombre)}</span>`;
  // La sucursal va debajo del nombre, en texto secundario; vacía no deja nada.
  const texto = m.sucursal ? `<span class="m-marca__texto">${nombre}<span class="m-marca__sucursal">${escHtml(m.sucursal)}</span></span>` : nombre;
  return `<header class="m-marca">${logo ? `<img class="m-marca__logo" src="${logo}" alt="" height="40">` : ""}${texto}</header>`;
}

/** Rellena los marcadores de los HTML de las apps. */
export function rellenarHtml(html: string, m: Marca): string {
  return html
    .replaceAll("{{marca:nombre}}", escHtml(m.nombre))
    .replaceAll("{{marca:pie}}", m.mostrarFuncionaConMesa ? "1" : "0")
    .replaceAll("<!--marca:cabecera-->", cabeceraHtml(m));
}

/** La marca en uso. `actual` se reemplaza al publicar desde Personalización, sin reiniciar el servidor. */
export type MarcaViva = { actual: Marca };

export function rutasMarca(app: FastifyInstance, viva: MarcaViva) {
  // El CSS y la página de muestras se recalculan solo cuando cambia el objeto de la marca.
  let de: Marca | null = null, css = "", muestras = "";
  const poner = () => { if (de !== viva.actual) { de = viva.actual; css = cssDeMarca(de); muestras = muestrasHtml(de, catalogo); } };
  app.get("/marca.css", async (_req, res) => { poner(); return res.type("text/css; charset=utf-8").header("Cache-Control", "no-cache").send(css); });
  app.get("/marca.json", async (_req, res) => { const m = viva.actual; return res.header("Cache-Control", "no-cache").send({ nombre: m.nombre, ...(m.sucursal ? { sucursal: m.sucursal } : {}), logo: urlLogo(m), mostrarFuncionaConMesa: m.mostrarFuncionaConMesa }); });
  app.get("/marca/logo", async (_req, res) => {
    const m = viva.actual;
    if (!m.logo) return res.code(404).send({ error: "No hay logo.", codigo: "no_encontrado" });
    // Se sirve solo como imagen: el CSP impide scripts y recursos aunque el SVG los trajera.
    return res.type(m.logo.tipo === "svg" ? "image/svg+xml" : "image/png")
      .header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox")
      .header("X-Content-Type-Options", "nosniff").header("Cache-Control", "public, max-age=300").send(m.logo.datos);
  });

  // Se sirven las fuentes de la marca y las del catálogo (las usa /marca/muestras); /marca.css solo nombra las elegidas.
  const catalogo: Fuente[] = [];
  for (const familia of Object.keys(FAMILIAS)) { try { catalogo.push(fuenteDelCatalogo(familia)); } catch { /* falta el archivo: no sale en muestras */ } }
  const fuentes = new Map<string, Buffer>();
  for (const f of catalogo) for (const a of f.archivos) fuentes.set(a.id, a.datos);
  app.get<{ Params: { id: string } }>("/marca/fuentes/:id", async (req, res) => {
    const m = viva.actual;
    let d = fuentes.get(req.params.id);
    // Fuentes propias de un archivo de marca (MESA_MARCA): no están en el catálogo.
    if (!d) for (const f of [m.tipografia.titulos, m.tipografia.texto]) for (const a of f?.archivos ?? []) if (a.id === req.params.id) d = a.datos;
    if (!d) return res.code(404).send({ error: "No encontramos esto.", codigo: "no_encontrado" });
    return res.type("font/woff2").header("X-Content-Type-Options", "nosniff").header("Cache-Control", "public, max-age=86400").send(d);
  });
  app.get("/marca/muestras", async (_req, res) => { poner(); return res.type("text/html; charset=utf-8").header("Cache-Control", "no-cache").send(muestras); });
}

/** Página para elegir combinación: cada una con un título, un monto y un botón, en los colores de la marca. */
export function muestrasHtml(m: Marca, catalogo: Fuente[]): string {
  const css = catalogo.flatMap(fontFace).join("\n");
  const tarjetas = Object.entries(COMBINACIONES).map(([clave, c]) => {
    const t = catalogo.find((f) => f.familia === c.titulos), x = catalogo.find((f) => f.familia === c.texto);
    if (!t || !x) return "";
    return `<section class="muestra" style="--font-display: ${pila(t)}; --font-ui: ${pila(x)};" aria-labelledby="m-${clave}">
  <p class="movil-etiqueta muestra__clave"><code>"combinacion": "${clave}"</code>${m.tipografia.combinacion === clave ? " · en uso" : ""}</p>
  <h2 class="movil-titulo" id="m-${clave}">${escHtml(c.nombre)}: ¿Qué pidió la mesa?</h2>
  <p class="movil-cuerpo">${escHtml(c.titulos)} en títulos y ${escHtml(c.texto)} en texto. ${escHtml(c.para)}. ¡Añade piña, jalapeño y ñame!</p>
  <p class="movil-monto-grande m-monto">$203.50</p>
  <button type="button" class="m-boton m-boton--primario">Pagar $203.50</button>
</section>`;
  }).join("\n");
  return `<!doctype html>
<html lang="es-MX" data-theme="dia">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(m.nombre)} · Muestras de tipografía</title>
<link rel="stylesheet" href="/diseno/tokens.css"><link rel="stylesheet" href="/diseno/bundle.css"><link rel="stylesheet" href="/diseno/marca.css"><link rel="stylesheet" href="/marca.css">
<style>
${css}
body { margin: 0; background: var(--fondo); color: var(--tinta); font-family: var(--font-ui); }
main { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr)); gap: var(--espacio-5); padding: var(--espacio-5); max-width: var(--ancho-mesero); margin: 0 auto; }
h1 { margin: var(--espacio-5) var(--espacio-5) 0; }
.muestra { background: var(--superficie); border: 2px solid var(--linea-control); box-shadow: var(--sombra-2); border-radius: var(--radio-l); padding: var(--espacio-5); display: grid; gap: var(--espacio-3); align-content: start; }
.muestra * { margin: 0; }
.muestra .m-boton { font-family: var(--font-ui); }
.muestra__clave { color: var(--tinta-suave); }
</style>
</head>
<body><h1 class="movil-titulo">Combinaciones de tipografía</h1><main>
${tarjetas}
</main></body></html>`;
}
