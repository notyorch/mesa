// Partes sin DOM de la pestaña Meseros (#52): se prueban en meseros.test.js.
import { claveMesa } from "../compartido/turno.js";

export const MAX_MESAS = 40;
export const MAX_NOMBRE_MESA = 30;
export const MAX_NOMBRE_MESERO = 40;
const PROHIBIDOS = /[\u0000-\u001f\u007f<>]/;

/** "1, 2, Terraza 3" → { mesas: ["1","2","Terraza 3"], error: null }. Separa por coma, punto y coma o salto de línea; quita repetidas ("Mesa 7" y "7" son la misma). */
export function parsearMesas(texto) {
  const vistas = new Set();
  const mesas = [];
  for (const crudo of String(texto).split(/[,;\n]/)) {
    const m = crudo.trim().replace(/\s+/g, " ");
    if (!m) continue;
    if (PROHIBIDOS.test(m)) return { mesas: [], error: "Las mesas no pueden llevar < ni >." };
    if (m.length > MAX_NOMBRE_MESA) return { mesas: [], error: `Cada mesa admite hasta ${MAX_NOMBRE_MESA} caracteres.` };
    const c = claveMesa(m);
    if (!c || vistas.has(c)) continue;
    vistas.add(c);
    mesas.push(m);
  }
  if (mesas.length === 0) return { mesas: [], error: "Escribe al menos una mesa, separadas por comas." };
  if (mesas.length > MAX_MESAS) return { mesas: [], error: `Máximo ${MAX_MESAS} mesas.` };
  return { mesas, error: null };
}

/** Error del nombre del mesero (1 a 40 caracteres, sin < ni >), o null. No lleva el filtro de Pey/CoDi: es una persona, no la marca. */
export function errorNombreMesero(valor) {
  const t = String(valor ?? "").trim();
  if (!t) return "Escribe el nombre del mesero.";
  if (t.length > MAX_NOMBRE_MESERO) return `Usa hasta ${MAX_NOMBRE_MESERO} caracteres.`;
  if (PROHIBIDOS.test(t)) return "No se pueden usar < ni >.";
  return null;
}

/** Link directo del mesero: la clave va en el fragmento (#t=), que el navegador no manda al servidor. */
export const linkMesero = (origen, clave) => `${origen}/panel#t=${clave}`;
