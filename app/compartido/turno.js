// Reglas del selector de duración del turno (#52) y del reloj del turno. Un solo módulo para el panel del restaurante (selector)
// y el panel del mesero (reloj); el servidor valida lo mismo en src/meseros/meseros.ts (hay una prueba que compara los límites).

export const PASO_MINUTOS = 30;
export const MIN_MINUTOS = 30;
export const MAX_MINUTOS = 16 * 60;
export const POR_OMISION_MINUTOS = 8 * 60;

const acotar = (m) => Math.min(MAX_MINUTOS, Math.max(MIN_MINUTOS, m));

/** Mueve el total `delta` minutos (±60 para el contador de horas, ±30 para el de minutos) sin salirse de 0:30–16:00. */
export function ajustarMinutos(total, delta) {
  return acotar(Math.round((total + delta) / PASO_MINUTOS) * PASO_MINUTOS);
}

export const partesDeMinutos = (total) => ({ horas: Math.floor(total / 60), minutos: total % 60 });

/** "8:00", "0:30", "16:00". */
export function formatoHHMM(total) {
  const { horas, minutos } = partesDeMinutos(total);
  return `${horas}:${String(minutos).padStart(2, "0")}`;
}

/** Tiempo que queda según el reloj del servidor: `desfaseMs` = hora del servidor − hora de este dispositivo, medido al sincronizar. */
export function restanteSeg(finIso, desfaseMs, ahoraLocalMs) {
  return Math.max(0, Math.ceil((Date.parse(finIso) - (ahoraLocalMs + desfaseMs)) / 1000));
}

/** Horas y minutos para los dos contadores del reloj ("5 h" grande y "23 min" al lado). */
export function contadores(seg) {
  const s = Math.max(0, Math.floor(seg));
  return { horas: Math.floor(s / 3600), minutos: Math.floor((s % 3600) / 60), segundos: s % 60, menosDeUnMinuto: s < 60 };
}

/** Clave para comparar mesas: "Mesa 7", "mesa  7" y "7" son la misma. El servidor y el panel usan esta misma función. */
export function claveMesa(nombre) {
  return String(nombre).normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ").replace(/^mesa(?= |\d|$)\s*/, "");
}
