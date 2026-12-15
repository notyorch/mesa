// Reglas del nombre y la sucursal de la marca. Un solo módulo para el servidor (src/marca/nombres.ts lo reexporta) y para
// el panel del restaurante (se sirve en /app/compartido/nombres.js): así el panel y el servidor nunca discrepan.
// Reglamento del hackatón: el nombre no puede sugerir que Mesa es un producto oficial de Pey, CoDi o Banxico (AGENTS.md §2.3).

export const MAX_TEXTO_MARCA = 40;
export const MENSAJE_PROHIBIDO = "No puede parecer Pey, CoDi o Banxico.";
export const MENSAJE_ANGULARES = "No se pueden usar < ni >.";

// Homóglifos de otros alfabetos que se ven como una letra latina (minúsculas; las mayúsculas se resuelven con toLowerCase).
const HOMOGLIFOS = {
  "а": "a", "в": "b", "с": "c", "е": "e", "н": "h", "і": "i", "ј": "j", "к": "k", "м": "m", "о": "o", "р": "p", "ѕ": "s", "т": "t", "у": "y", "х": "x", "ԁ": "d", "ɡ": "g", "ӏ": "i",
  "α": "a", "β": "b", "ε": "e", "η": "n", "ι": "i", "κ": "k", "μ": "u", "ν": "v", "ο": "o", "ρ": "p", "τ": "t", "υ": "u", "χ": "x", "γ": "y", "ϲ": "c", "ϳ": "j",
};
const LEET = { "0": "o", "1": "i", "!": "i", "|": "i", "3": "e", "4": "a", "@": "a", "5": "s", "$": "s", "7": "t", "8": "b" };

/**
 * Forma comparable de un texto: NFKD (también ancho completo) sin diacríticos, homóglifos y leetspeak a letras latinas,
 * minúsculas, caracteres invisibles fuera y todo lo que no sea a-z convertido en un espacio simple.
 * Antes de pasar a minúsculas se separa "CoDi"/"PeyBar" por mayúsculas internas (CamelCase) para poder buscar por palabra.
 */
export function normalizar(texto) {
  let s = String(texto).normalize("NFKD").replace(/\p{M}/gu, "").replace(/[\p{Cf}\p{Cc}]/gu, "");
  s = Array.from(s, (c) => {
    const m = HOMOGLIFOS[c.toLowerCase()];
    return m ? (c === c.toLowerCase() ? m : m.toUpperCase()) : c;
  }).join("");
  s = s.replace(/([a-z])(?=[A-Z])/g, "$1 ").toLowerCase();
  s = Array.from(s, (c) => LEET[c] ?? c).join("");
  return s.replace(/[^a-z]+/g, " ").trim();
}

// Regla: "pey" y "codi" cuentan como palabra (límite de palabra sobre el texto normalizado, con separadores opcionales
// entre sus letras: "p e y", "c-o-d-i", "Co-Di"). Así "Peyote Bar", "Taco di Roma" o "Codicia" no se bloquean.
// "banxico" y "bancodemexico" no son parte de palabras reales: se buscan como subcadena sin separadores.
const PALABRAS = [/(?<![a-z])p *e *y(?![a-z])/, /(?<![a-z])c *o *d *i(?![a-z])/];
const SUBCADENAS = ["banxico", "bancodemexico"];

/** true si el texto sugiere ser Pey, CoDi, Banxico o Banco de México (con variantes). */
export function pareceOficial(texto) {
  const n = normalizar(texto);
  if (PALABRAS.some((r) => r.test(n))) return true;
  const junto = n.replaceAll(" ", "");
  return SUBCADENAS.some((x) => junto.includes(x));
}

/** Quita < y >. Devuelve el texto limpio, cuántos quitó y dónde queda el cursor (los quitados antes del cursor lo recorren). */
export function quitarAngulares(valor, cursor = valor.length) {
  const antes = valor.slice(0, cursor);
  const limpio = valor.replace(/[<>]/g, "");
  return { valor: limpio, quitados: valor.length - limpio.length, cursor: antes.replace(/[<>]/g, "").length };
}

/**
 * Error de un nombre o sucursal ya recortado, o null. `obligatorio` es true para el nombre y false para la sucursal.
 * `etiqueta` va en los mensajes ("el nombre", "la sucursal").
 */
export function errorTextoMarca(valor, { obligatorio, etiqueta }) {
  const t = String(valor ?? "").trim();
  if (!t) return obligatorio ? `Escribe ${etiqueta} de tu restaurante.` : null;
  if (t.length > MAX_TEXTO_MARCA) return `Usa hasta ${MAX_TEXTO_MARCA} caracteres.`;
  if (/[\u0000-\u001f\u007f<>]/.test(t)) return MENSAJE_ANGULARES;
  if (pareceOficial(t)) return MENSAJE_PROHIBIDO;
  return null;
}
