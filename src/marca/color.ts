// Colores CSS permitidos en la marca y contraste WCAG 2. Lista cerrada a propósito: lo que no
// coincide con estas formas no se escribe nunca en el CSS (así un valor no puede cerrar la regla).

const NUM = String.raw`-?\d{1,3}(?:\.\d{1,4})?`;
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FUNC = new RegExp(String.raw`^(rgb|hsl)a?\(\s*${NUM}(?:deg)?%?\s*[,\s]\s*${NUM}%?\s*[,\s]\s*${NUM}%?\s*(?:[,/]\s*\d?\.?\d{1,4}%?\s*)?\)$`, "i");
const VAR = /^var\(--[a-z0-9-]{1,40}\)$/;

export type Rgb = { r: number; g: number; b: number; a: number };

/** `#rgb`, `#rrggbb[aa]`, `rgb()/rgba()/hsl()/hsla()` con números, o `var(--token)`. */
export function esColorValido(v: unknown): v is string {
  return typeof v === "string" && v.length <= 60 && (HEX.test(v) || FUNC.test(v) || VAR.test(v));
}

const num = (s: string) => (s.endsWith("%") ? parseFloat(s) / 100 : parseFloat(s));

/** Convierte un color (sin `var()`) a RGB 0-255 y alfa 0-1; null si no lo entiende. */
export function leerColor(v: string): Rgb | null {
  if (HEX.test(v)) {
    let h = v.slice(1);
    if (h.length <= 4) h = [...h].map((c) => c + c).join("");
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  }
  const m = /^(rgb|hsl)a?\((.*)\)$/i.exec(v);
  if (!m || !FUNC.test(v)) return null;
  const p = m[2]!.trim().split(/[\s,/]+/).filter(Boolean);
  if (p.length < 3) return null;
  const a = p[3] === undefined ? 1 : Math.min(1, Math.max(0, num(p[3])));
  if (m[1]!.toLowerCase() === "rgb") {
    const c = p.slice(0, 3).map((x) => Math.min(255, Math.max(0, x.endsWith("%") ? (parseFloat(x) / 100) * 255 : parseFloat(x))));
    return { r: c[0]!, g: c[1]!, b: c[2]!, a };
  }
  const h = (((parseFloat(p[0]!) % 360) + 360) % 360) / 360;
  const s = Math.min(1, Math.max(0, num(p[1]!)));
  const l = Math.min(1, Math.max(0, num(p[2]!)));
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const k = 2 * l - q;
  const f = (t: number) => {
    t = (t + 1) % 1;
    const x = t < 1 / 6 ? k + (q - k) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? k + (q - k) * (2 / 3 - t) * 6 : k;
    return Math.round(x * 255);
  };
  return { r: f(h + 1 / 3), g: f(h), b: f(h - 1 / 3), a };
}

const lin = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const luminancia = (c: Rgb) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);

/** Razón de contraste WCAG 2 entre dos colores opacos. */
export function contraste(a: Rgb, b: Rgb): number {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

/** Color `a` con opacidad `alfa` (0-1) puesto sobre `b`: lo que se ve de un widget translúcido sobre su fondo. */
export const mezclar = (a: Rgb, b: Rgb, alfa: number): Rgb => ({ r: a.r * alfa + b.r * (1 - alfa), g: a.g * alfa + b.g * (1 - alfa), b: a.b * alfa + b.b * (1 - alfa), a: 1 });

/** Sombra dura de la marca (`3px 3px 0 <color>`): lo único que no es un color pero lleva uno. */
export function esSombraDura(v: unknown): v is string {
  const m = typeof v === "string" ? /^(\d{1,2})px (\d{1,2})px 0 (.+)$/.exec(v) : null;
  return !!m && esColorValido(m[3]) && !m[3]!.startsWith("var(");
}
/** Valida el valor según el token: `sombra-1` y `sombra-2` son sombras duras; el resto, colores. */
export const esValorDeToken = (token: string, v: unknown): v is string => (/^sombra-[12]$/.test(token) ? esSombraDura(v) : esColorValido(v));
