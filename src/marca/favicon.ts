// Logo desde el favicon de la página web del restaurante. El servidor descarga una URL que escribió una persona:
// es un riesgo de SSRF y cada paso lo cierra.
//   1. Solo `https:`, sin usuario ni contraseña y solo el puerto 443.
//   2. El nombre se resuelve aquí y se rechaza si ALGUNA de sus direcciones es privada, de loopback, link-local, de metadatos
//      (169.254.169.254), CGNAT/Tailscale (100.64.0.0/10), multicast, reservada o IPv6 equivalente (también IPv4 dentro de IPv6).
//   3. La conexión usa justo la IP ya validada (`lookup` fijo): un segundo DNS distinto no puede cambiarla (DNS rebinding).
//   4. Las redirecciones (máx. 3) repiten los pasos 1 a 3.
//   5. Tiempo límite por petición, tamaño máximo (HTML 1 MB, imagen 200 KB), sin compresión, y el icono debe llegar como `image/*`.
//   6. A quien llama solo salen mensajes fijos: nunca el contenido de la página ni el texto crudo de un error de red.
// shortcut: los .ico solo se convierten si traen un PNG dentro (casi todos los modernos); uno con mapa de bits antiguo (BMP) no se lee. Para eso haría falta un decodificador.

import { request as pedirHttp } from "node:http";
import { request as pedirHttps } from "node:https";
import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";
import { MAX_LOGO_BYTES, logoDeBytes, type Logo } from "./marca.ts";

export const MAX_HTML_BYTES = 1024 * 1024;
export const MAX_REDIRECCIONES = 3;

export type CodigoFavicon = "entrada" | "esquema" | "no_permitido" | "tiempo" | "red" | "sin_icono";
const MENSAJES: Record<CodigoFavicon, string> = {
  entrada: "Escribe la dirección de tu sitio, por ejemplo https://turestaurante.com.",
  esquema: "Solo aceptamos direcciones seguras que empiezan con https://.",
  no_permitido: "Esa dirección no está permitida. Usa la de tu sitio web público.",
  tiempo: "El sitio tardó demasiado en responder. Intenta otra vez o sube tu logo como archivo.",
  red: "No pudimos conectar con ese sitio. Revisa la dirección o sube tu logo como archivo.",
  sin_icono: "No encontramos un icono PNG o SVG en esa página. Sube tu logo como archivo.",
};
export class ErrorFavicon extends Error {
  codigo: CodigoFavicon;
  constructor(codigo: CodigoFavicon) {
    super(MENSAJES[codigo]);
    this.codigo = codigo;
  }
}

export type OpcionesFavicon = {
  /**
   * SOLO PARA PRUEBAS. Permite `http:`, cualquier puerto y direcciones de loopback para hablar con un servidor falso local.
   * Lo demás (privadas, metadatos, CGNAT…) sigue prohibido. Se ignora si NODE_ENV es "production".
   */
  permitirLocal?: boolean;
  /** Intentos por minuto de la ruta del panel. 10 por omisión. */
  limitePorMinuto?: number;
  /** Tiempo límite de cada petición. 5000 por omisión. */
  tiempoMs?: number;
  /** Para pruebas: cambia la resolución de DNS. */
  resolver?: (host: string) => Promise<{ address: string; family: number }[]>;
};

const local = (o: OpcionesFavicon) => o.permitirLocal === true && process.env.NODE_ENV !== "production";

// ---------- direcciones ----------

/** 4 bytes (IPv4) o 16 bytes (IPv6) de una dirección ya normalizada por `isIP`; null si no se entiende. */
export function bytesDeIp(ip: string): number[] | null {
  const tipo = isIP(ip);
  if (tipo === 4) return ip.split(".").map(Number);
  if (tipo !== 6 || ip.includes("%")) return null;
  let [cabeza = "", cola] = ip.split("::") as [string, string | undefined];
  const aGrupos = (t: string) => (t === "" ? [] : t.split(":"));
  const expandir = (g: string[]): number[] | null => {
    const out: number[] = [];
    for (const [i, x] of g.entries()) {
      if (x.includes(".")) {
        if (i !== g.length - 1 || isIP(x) !== 4) return null;
        out.push(...x.split(".").map(Number));
      } else {
        const v = parseInt(x, 16);
        if (Number.isNaN(v)) return null;
        out.push(v >> 8, v & 255);
      }
    }
    return out;
  };
  const a = expandir(aGrupos(cabeza));
  if (!a) return null;
  if (cola === undefined) return a.length === 16 ? a : null;
  const b = expandir(aGrupos(cola));
  if (!b || a.length + b.length > 15) return null;
  return [...a, ...new Array<number>(16 - a.length - b.length).fill(0), ...b];
}

function v4Bloqueada([a, b, c]: number[], o: OpcionesFavicon): boolean {
  if (a === 127) return !local(o);
  return a === 0 || a === 10 || (a === 100 && b! >= 64 && b! <= 127) || (a === 169 && b === 254) || (a === 172 && b! >= 16 && b! <= 31)
    || (a === 192 && b === 0 && (c === 0 || c === 2)) || (a === 192 && b === 88 && c === 99) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19))
    || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113) || a! >= 224;
}

/** true si la dirección NO debe usarse (privada, loopback, link-local, metadatos, CGNAT, multicast, reservada o IPv6 equivalente). */
export function ipBloqueada(ip: string, o: OpcionesFavicon = {}): boolean {
  const x = bytesDeIp(ip);
  if (!x) return true;
  if (x.length === 4) return v4Bloqueada(x, o);
  const ceros = (n: number) => x.slice(0, n).every((v) => v === 0);
  if (ceros(15) && (x[15] === 1)) return !local(o); // ::1
  if (ceros(10) && x[10] === 255 && x[11] === 255) return v4Bloqueada(x.slice(12), o); // ::ffff:a.b.c.d
  if (ceros(12)) return true; // :: y ::a.b.c.d
  if (x[0] === 0 && x[1] === 0x64 && x[2] === 0xff && x[3] === 0x9b) return x.slice(4, 12).every((v) => v === 0) ? v4Bloqueada(x.slice(12), o) : true; // NAT64 64:ff9b::/96
  if (x[0] === 0x20 && x[1] === 0x02) return true; // 6to4: no hay razón para fiarse
  if (x[0] === 0x20 && x[1] === 0x01 && (x[2] === 0 || (x[2] === 0x0d && x[3] === 0xb8))) return true; // Teredo y documentación
  if (x[0] === 0x01 && x[1] === 0 && x.slice(2, 8).every((v) => v === 0)) return true; // 100::/64
  if ((x[0]! & 0xfe) === 0xfc) return true; // fc00::/7 (únicas locales)
  if (x[0] === 0xfe && (x[1]! & 0xc0) >= 0x80) return true; // fe80::/10 y fec0::/10
  if (x[0] === 0xff) return true; // multicast
  return false;
}

// ---------- URL ----------

export function normalizarUrl(entrada: unknown, o: OpcionesFavicon = {}): URL {
  if (typeof entrada !== "string") throw new ErrorFavicon("entrada");
  let t = entrada.trim();
  if (!t || t.length > 300 || /[\s\u0000-\u001f]/.test(t)) throw new ErrorFavicon("entrada");
  if (!t.includes("://")) t = `https://${t}`;
  let u: URL;
  try { u = new URL(t); } catch { throw new ErrorFavicon("entrada"); }
  return validarUrl(u, o);
}
function validarUrl(u: URL, o: OpcionesFavicon): URL {
  if (u.protocol !== "https:" && !(local(o) && u.protocol === "http:")) throw new ErrorFavicon("esquema");
  if (u.username || u.password || !u.hostname) throw new ErrorFavicon("no_permitido");
  if (u.port && !local(o) && u.port !== "443") throw new ErrorFavicon("no_permitido");
  return u;
}

const hostSinCorchetes = (u: URL) => u.hostname.replace(/^\[|\]$/g, "");

async function direccionSegura(u: URL, o: OpcionesFavicon): Promise<{ address: string; family: number }> {
  const host = hostSinCorchetes(u);
  let direcciones: { address: string; family: number }[];
  if (isIP(host)) direcciones = [{ address: host, family: isIP(host) }];
  else {
    try { direcciones = await (o.resolver ?? ((h) => dnsLookup(h, { all: true })))(host); } catch { throw new ErrorFavicon("red"); }
  }
  if (!direcciones.length) throw new ErrorFavicon("red");
  // Si una sola es prohibida se rechaza todo el nombre: no se escoge "la buena" entre varias.
  if (direcciones.some((d) => ipBloqueada(d.address, o))) throw new ErrorFavicon("no_permitido");
  return direcciones[0]!;
}

// ---------- petición ----------

type Respuesta = { status: number; location: string | null; cuerpo: Buffer };

function pedir(u: URL, ip: { address: string; family: number }, o: OpcionesFavicon, max: number, tipoOk: (ct: string) => boolean): Promise<Respuesta> {
  return new Promise((resolver, rechazar) => {
    const https = u.protocol === "https:";
    const fin = (e: unknown) => { clearTimeout(reloj); rechazar(e); };
    const req = (https ? pedirHttps : pedirHttp)({
      hostname: hostSinCorchetes(u), port: u.port || (https ? 443 : 80), path: `${u.pathname}${u.search}`, method: "GET", agent: false,
      headers: { "User-Agent": "Mesa/1 (logo desde favicon)", "Accept": "text/html,image/*;q=0.9", "Accept-Encoding": "identity" },
      // La conexión va a la IP ya validada; el nombre sigue siendo el de la URL para el certificado, SNI y Host.
      lookup: (_h: string, opciones: { all?: boolean }, cb: (...a: unknown[]) => void) => (opciones?.all ? cb(null, [{ address: ip.address, family: ip.family }]) : cb(null, ip.address, ip.family)),
    } as never, (res) => {
      const status = res.statusCode ?? 0;
      const location = typeof res.headers.location === "string" ? res.headers.location : null;
      if (status >= 300 && status < 400) { res.destroy(); clearTimeout(reloj); return resolver({ status, location, cuerpo: Buffer.alloc(0) }); }
      if (status !== 200) { res.destroy(); return fin(new ErrorFavicon("sin_icono")); }
      if (!tipoOk(String(res.headers["content-type"] ?? "").toLowerCase())) { res.destroy(); return fin(new ErrorFavicon("sin_icono")); }
      const largo = Number(res.headers["content-length"]);
      if (Number.isFinite(largo) && largo > max) { res.destroy(); return fin(new ErrorFavicon("sin_icono")); }
      const trozos: Buffer[] = [];
      let n = 0;
      res.on("data", (t: Buffer) => {
        n += t.length;
        if (n > max) { res.destroy(); return fin(new ErrorFavicon("sin_icono")); }
        trozos.push(t);
      });
      res.on("end", () => { clearTimeout(reloj); resolver({ status, location: null, cuerpo: Buffer.concat(trozos) }); });
      res.on("error", () => fin(new ErrorFavicon("red")));
    });
    const reloj = setTimeout(() => { req.destroy(); rechazar(new ErrorFavicon("tiempo")); }, o.tiempoMs ?? 5000);
    req.on("error", () => fin(new ErrorFavicon("red")));
    req.end();
  });
}

/** Descarga `u` siguiendo hasta 3 redirecciones; cada salto repite todas las validaciones. */
async function descargar(u: URL, o: OpcionesFavicon, max: number, tipoOk: (ct: string) => boolean): Promise<{ url: URL; cuerpo: Buffer }> {
  let actual = validarUrl(u, o);
  for (let salto = 0; salto <= MAX_REDIRECCIONES; salto++) {
    const ip = await direccionSegura(actual, o);
    const r = await pedir(actual, ip, o, max, tipoOk);
    if (r.status < 300 || r.status >= 400) return { url: actual, cuerpo: r.cuerpo };
    if (!r.location || salto === MAX_REDIRECCIONES) throw new ErrorFavicon("red");
    try { actual = validarUrl(new URL(r.location, actual), o); } catch (e) { throw e instanceof ErrorFavicon ? e : new ErrorFavicon("red"); }
  }
  throw new ErrorFavicon("red");
}

// ---------- buscar el icono ----------

type Candidato = { url: URL; tam: number };

const atributos = (etiqueta: string) => {
  const a: Record<string, string> = {};
  for (const m of etiqueta.matchAll(/([a-z][a-z0-9:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi)) a[m[1]!.toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  return a;
};

/** `<link rel="icon" | "shortcut icon" | "apple-touch-icon">` del HTML, ordenados por tamaño (el mayor primero). Exportado para probarlo. */
export function iconosDelHtml(html: string, base: URL): Candidato[] {
  const salida: Candidato[] = [];
  for (const m of [...html.matchAll(/<link\b[^>]*>/gi)].slice(0, 200)) {
    const a = atributos(m[0]);
    const rel = (a.rel ?? "").toLowerCase().split(/\s+/);
    if (!rel.some((r) => r === "icon" || r === "apple-touch-icon" || r === "apple-touch-icon-precomposed") || !a.href) continue;
    let url: URL;
    try { url = new URL(a.href.trim(), base); } catch { continue; }
    const esSvg = /svg/i.test(a.type ?? "") || /\.svg(\?|$)/i.test(url.pathname);
    const medidas = [...(a.sizes ?? "").matchAll(/(\d{1,4})x(\d{1,4})/gi)].map((s) => Math.min(Number(s[1]), Number(s[2])));
    const tam = esSvg ? 1024 : medidas.length ? Math.max(...medidas) : rel.some((r) => r.startsWith("apple-touch-icon")) ? 180 : 1;
    salida.push({ url, tam });
  }
  return salida;
}

/** Dentro de un .ico, el PNG más grande (los .ico modernos guardan PNG). null si no trae ninguno. */
export function pngDeIco(d: Buffer): Buffer | null {
  if (d.length < 22 || d.readUInt16LE(0) !== 0 || d.readUInt16LE(2) !== 1) return null;
  const n = Math.min(d.readUInt16LE(4), 32);
  let mejor: { ancho: number; datos: Buffer } | null = null;
  for (let i = 0; i < n; i++) {
    const e = 6 + i * 16;
    if (e + 16 > d.length) break;
    const largo = d.readUInt32LE(e + 8), desde = d.readUInt32LE(e + 12);
    if (desde + largo > d.length || largo < 8) continue;
    const datos = d.subarray(desde, desde + largo);
    if (datos.subarray(0, 4).toString("latin1") !== "\x89PNG") continue;
    const ancho = d[e]! || 256;
    if (!mejor || ancho > mejor.ancho) mejor = { ancho, datos };
  }
  return mejor ? Buffer.from(mejor.datos) : null;
}

/** Convierte lo descargado en un logo válido (PNG, SVG sano o PNG dentro de un .ico) o null. */
function aLogo(d: Buffer): Logo | null {
  const ico = pngDeIco(d);
  try { return logoDeBytes(ico ?? d); } catch { return null; }
}

/**
 * Busca el icono de `entrada`, elige el de mayor tamaño y lo devuelve ya validado como logo.
 * Lanza solo `ErrorFavicon`, con mensajes fijos.
 */
export async function logoDesdeSitio(entrada: unknown, o: OpcionesFavicon = {}): Promise<{ logo: Logo; host: string }> {
  const inicio = normalizarUrl(entrada, o);
  const esImagen = (ct: string) => ct.startsWith("image/");
  let base = inicio;
  let candidatos: Candidato[] = [];
  try {
    const p = await descargar(inicio, o, MAX_HTML_BYTES, (ct) => ct.startsWith("text/html") || ct.startsWith("application/xhtml"));
    base = p.url;
    candidatos = iconosDelHtml(p.cuerpo.toString("utf8"), p.url);
  } catch (e) {
    // Si la página responde pero no sirve (no es HTML, es muy grande, 404) se prueba /favicon.*; seguridad, red y tiempo cortan aquí.
    if (!(e instanceof ErrorFavicon) || e.codigo !== "sin_icono") throw e instanceof ErrorFavicon ? e : new ErrorFavicon("red");
  }
  candidatos.sort((a, b) => b.tam - a.tam);
  for (const f of ["/favicon.png", "/favicon.svg", "/favicon.ico"]) candidatos.push({ url: new URL(f, base), tam: 0 });
  const vistos = new Set<string>();
  const lista = candidatos.filter((c) => !vistos.has(c.url.href) && vistos.add(c.url.href)).slice(0, 8);
  for (const c of lista) {
    try {
      const { cuerpo } = await descargar(c.url, o, MAX_LOGO_BYTES, esImagen);
      const logo = aLogo(cuerpo);
      if (logo) return { logo, host: base.host };
    } catch (e) {
      if (e instanceof ErrorFavicon && e.codigo === "no_permitido") continue; // un icono en otro servidor prohibido: se prueba el siguiente
    }
  }
  throw new ErrorFavicon("sin_icono");
}
