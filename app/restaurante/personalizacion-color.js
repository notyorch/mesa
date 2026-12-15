// Funciones puras de color del menú Personalización (sin DOM, para probarlas con node:test).
// El servidor vuelve a validar todo; esto solo ayuda a editar: normalizar un hex y recalcular los tonos derivados.

/** "#abc", "#aabbcc" o sin "#" → "#aabbcc" en minúsculas; null si no es un hex de 3 o 6 dígitos. */
export function normalizarHex(texto) {
  const t = String(texto ?? "").trim().replace(/^#?/, "#").toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(t)) return `#${[...t.slice(1)].map((c) => c + c).join("")}`;
  return /^#[0-9a-f]{6}$/.test(t) ? t : null;
}

const aRgb = (hex) => { const h = normalizarHex(hex); return h ? [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) : null; };
const aHex = (rgb) => `#${rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;

/** `a` con proporción `t` (0 a 1) de `b`. Si algún color no es hex devuelve `a`. */
export function mezcla(a, b, t) {
  const x = aRgb(a), y = aRgb(b);
  return x && y ? aHex(x.map((v, i) => v * (1 - t) + y[i] * t)) : a;
}

/** Paleta completa de un tema = la base de Mesa con los cambios encima. */
export const fusionar = (base, cambios) => ({ ...base, ...cambios });

/**
 * Tonos que dependen de los colores principales. Al editar fondo, tinta o primario se recalculan para que el tema siga entero:
 * el tono hundido y la línea salen del fondo y la tinta; el primario presionado y el suave, del primario. Las sombras duras
 * (`3px 3px 0 <color>`) siguen a la tinta (Día) o al primario (Noche) solo si todavía llevaban el color anterior.
 * `antes` es la paleta antes del cambio; devuelve solo los tokens derivados que cambian.
 */
export function derivados(tema, antes, despues) {
  const dia = tema === "dia";
  const { fondo, tinta, primario } = despues;
  const salida = {
    "superficie-hundida": dia ? mezcla(fondo, tinta, 0.06) : mezcla(fondo, "#000000", 0.4),
    "linea": mezcla(fondo, tinta, dia ? 0.14 : 0.18),
    "primario-presionado": dia ? mezcla(primario, "#000000", 0.22) : mezcla(primario, "#ffffff", 0.25),
    "primario-suave": mezcla(fondo, primario, dia ? 0.16 : 0.24),
  };
  const color = (p) => (dia ? p.tinta : p.primario);
  for (const t of ["sombra-1", "sombra-2"]) {
    const v = despues[t];
    if (typeof v === "string" && color(antes) && v.endsWith(` ${color(antes)}`)) salida[t] = `${v.slice(0, v.length - color(antes).length)}${color(despues)}`;
  }
  return salida;
}
