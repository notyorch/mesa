// CSS, JSON, logo, fuentes y muestras de la marca, y el relleno de los HTML de las apps.

import type { FastifyInstance } from "fastify";
import { fuenteDelCatalogo, paletasBase, type Fuente, type Marca, type Tema } from "./marca.ts";
import { COMBINACIONES, FAMILIAS } from "./fuentes.ts";

const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Solo deja pasar lo que puede ir dentro de un valor CSS sin cerrar nada; los valores ya están validados, esto es el segundo seguro. */
const escCss = (s: string) => s.replace(/[^\p{L}\p{N}#%.,()\s/-]/gu, "");

const urlLogo = (m: Marca) => (m.logo ? `/marca/logo?v=${m.logo.hash}` : null);
const urlFuente = (id: string) => `/marca/fuentes/${id}`;

const pila = (f: Fuente) => `'${escCss(f.familia)}', ${f.respaldo === "serif" ? "Georgia, serif" : "system-ui, sans-serif"}`;
const fontFace = (f: Fuente) => f.archivos.map((a) =>
  `@font-face { font-family: "${escCss(f.familia)}"; src: url("${urlFuente(a.id)}") format("woff2"); font-weight: ${escCss(a.peso)}; font-style: normal; font-display: swap; }`);

/** Reglas fijas de la cabecera y el pie de marca. Solo `var(--token)`. */
const CSS_ESTRUCTURA = `.m-marca { display: flex; align-items: center; gap: var(--espacio-3); padding: var(--espacio-3) var(--espacio-4); box-sizing: border-box; max-width: var(--ancho-mesero); margin: 0 auto; color: var(--tinta); }
.m-marca__logo { display: block; height: 40px; width: auto; max-width: 160px; object-fit: contain; }
.m-marca__nombre { font-family: var(--font-display); font-size: 24px; line-height: 28px; font-weight: 800; letter-spacing: -0.02em; overflow-wrap: anywhere; }
.m-marca-pie { margin: 0; padding: var(--espacio-4) var(--espacio-4) var(--espacio-5); text-align: center; font-family: var(--font-ui); font-size: 14px; line-height: 20px; font-weight: 500; color: var(--tinta-suave); }
`;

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
  return `/* Marca de ${escCss(m.nombre)}: se carga después de diseno/tokens.css y bundle.css. */\n${partes.join("\n")}${partes.length ? "\n" : ""}${CSS_ESTRUCTURA}`;
}

/** Cabecera y pie de marca como HTML; el nombre se escapa y el logo va como <img>, nunca inline. */
export function cabeceraHtml(m: Marca): string {
  const logo = urlLogo(m);
  // Marca de Mesa sin logo: las apps se quedan como hoy, sin cabecera extra.
  if (!logo && m.nombre === "Mesa") return "";
  return `<header class="m-marca">${logo ? `<img class="m-marca__logo" src="${logo}" alt="" height="40">` : ""}<span class="m-marca__nombre">${escHtml(m.nombre)}</span></header>`;
}
export function pieHtml(m: Marca): string {
  // Con la marca de Mesa el pie sobra: el nombre ya es "Mesa".
  return m.mostrarFuncionaConMesa && m.nombre !== "Mesa" ? `<footer class="m-marca-pie">Funciona con Mesa</footer>` : "";
}

/** Rellena los marcadores de los HTML de las apps. */
export function rellenarHtml(html: string, m: Marca): string {
  return html
    .replaceAll("{{marca:nombre}}", escHtml(m.nombre))
    .replaceAll("<!--marca:cabecera-->", cabeceraHtml(m))
    .replaceAll("<!--marca:pie-->", pieHtml(m));
}

export function rutasMarca(app: FastifyInstance, m: Marca) {
  const css = cssDeMarca(m);
  app.get("/marca.css", async (_req, res) => res.type("text/css; charset=utf-8").header("Cache-Control", "no-cache").send(css));
  app.get("/marca.json", async (_req, res) => res.header("Cache-Control", "no-cache").send({ nombre: m.nombre, logo: urlLogo(m), mostrarFuncionaConMesa: m.mostrarFuncionaConMesa }));
  app.get("/marca/logo", async (_req, res) => {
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
  for (const f of [m.tipografia.titulos, m.tipografia.texto, ...catalogo]) for (const a of f?.archivos ?? []) fuentes.set(a.id, a.datos);
  app.get<{ Params: { id: string } }>("/marca/fuentes/:id", async (req, res) => {
    const d = fuentes.get(req.params.id);
    if (!d) return res.code(404).send({ error: "No encontramos esto.", codigo: "no_encontrado" });
    return res.type("font/woff2").header("X-Content-Type-Options", "nosniff").header("Cache-Control", "public, max-age=86400").send(d);
  });
  const muestras = muestrasHtml(m, catalogo);
  app.get("/marca/muestras", async (_req, res) => res.type("text/html; charset=utf-8").header("Cache-Control", "no-cache").send(muestras));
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
<link rel="stylesheet" href="/diseno/tokens.css"><link rel="stylesheet" href="/diseno/bundle.css"><link rel="stylesheet" href="/marca.css">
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
