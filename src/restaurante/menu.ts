// Menú predefinido del restaurante (#36): platillo, precio en centavos, categoría y si está activo.
// Tres formas de alimentarlo: a mano (CRUD), CSV y POST /api/pos/v1/menu (que también usa el adaptador de Odoo).
import { randomBytes } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { ErrorApi, noEncontrado, peticionInvalida } from "../api/errores.ts";
import { transaccion } from "../db.ts";
import { ErrorCsv, MAX_CSV_BYTES, parsearCsv } from "./csv.ts";
import { MONEDAS, errorDePrecio, esMoneda, type Moneda } from "./monedas.ts";

export type Platillo = { id: string; nombre: string; precioCentavos: number; moneda: Moneda; categoria: string; activo: boolean; idExterno: string | null; creadoEn: string;
  /** Cuántos artículos de mesas lo usan. Con usos > 0, "borrar" lo archiva. */ usos: number;
  /** Cuándo se archivó (ISO 8601); null = vigente. Un archivado no se ofrece en ningún menú pero conserva historial, ranking y gráficas. */ archivadoEn: string | null };

export const MAX_FILAS_MENU = 1000;
export const MAX_PRECIO_CENTAVOS = 10_000_000;

const COLUMNAS = "id, nombre, precio_centavos AS precioCentavos, moneda, categoria, activo, id_externo AS idExterno, creado_en AS creadoEn, archivado_en AS archivadoEn, (SELECT COUNT(*) FROM articulos WHERE menu_id = menu.id) AS usos";
const aPlatillo = (f: Omit<Platillo, "activo"> & { activo: number }): Platillo => ({ ...f, activo: f.activo === 1 });
const nuevoId = () => randomBytes(6).toString("base64url");

const FILTROS = { activos: "WHERE activo = 1 AND archivado_en IS NULL", vigentes: "WHERE archivado_en IS NULL", archivados: "WHERE archivado_en IS NOT NULL" };
/** `activos` es lo que se ofrece para cobrar; `vigentes` también trae los inactivos (la hoja del menú); `archivados` es la sección de archivados. */
export function listarMenu(db: DatabaseSync, filtro: keyof typeof FILTROS): Platillo[] {
  const filas = db.prepare(`SELECT ${COLUMNAS} FROM menu ${FILTROS[filtro]} ORDER BY categoria COLLATE NOCASE, nombre COLLATE NOCASE, id`).all();
  return (filas as Parameters<typeof aPlatillo>[0][]).map(aPlatillo);
}

function leer(db: DatabaseSync, id: string): Platillo {
  const f = db.prepare(`SELECT ${COLUMNAS} FROM menu WHERE id = ?`).get(id) as Parameters<typeof aPlatillo>[0] | undefined;
  if (!f) throw noEncontrado("este platillo");
  return aPlatillo(f);
}

/** Un nombre ya usado (sin distinguir mayúsculas) por otro platillo: 409, para que la hoja de cálculo avise en la fila. */
function exigirNombreLibre(db: DatabaseSync, nombre: string, salvoId: string | null): void {
  const otro = db.prepare("SELECT archivado_en AS archivadoEn FROM menu WHERE lower(nombre) = ? AND id IS NOT ?").get(nombre.toLowerCase(), salvoId) as { archivadoEn: string | null } | undefined;
  if (otro?.archivadoEn) throw new ErrorApi(409, "platillo_archivado", "Hay un platillo archivado con ese nombre. Restáuralo desde Archivados.");
  if (otro) throw new ErrorApi(409, "platillo_duplicado", "Ya hay un platillo con ese nombre.");
}
function exigirPrecioValido(moneda: Moneda, precioCentavos: number): void {
  if (precioCentavos <= 0) throw peticionInvalida('"precioCentavos" debe ser mayor que 0.');
  const e = errorDePrecio(moneda, precioCentavos);
  if (e) throw peticionInvalida(e);
}

export function crearPlatillo(db: DatabaseSync, p: { nombre: string; precioCentavos: number; moneda?: Moneda; categoria: string; activo: boolean }, ahora: string): Platillo {
  const id = nuevoId();
  const moneda = p.moneda ?? "MXN";
  exigirPrecioValido(moneda, p.precioCentavos);
  exigirNombreLibre(db, p.nombre, null);
  db.prepare("INSERT INTO menu (id, nombre, precio_centavos, moneda, categoria, activo, creado_en) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, p.nombre, p.precioCentavos, moneda, p.categoria, p.activo ? 1 : 0, ahora);
  return leer(db, id);
}

/** Cambia un platillo. Los artículos ya capturados conservan el nombre y el precio con que se agregaron. */
export function editarPlatillo(db: DatabaseSync, id: string, c: Partial<Pick<Platillo, "nombre" | "precioCentavos" | "moneda" | "categoria" | "activo">>): Platillo {
  const n = { ...leer(db, id), ...c };
  if (n.archivadoEn) throw new ErrorApi(409, "platillo_archivado", "Este platillo está archivado. Restáuralo para editarlo.");
  exigirPrecioValido(n.moneda, n.precioCentavos);
  exigirNombreLibre(db, n.nombre, id);
  db.prepare("UPDATE menu SET nombre = ?, precio_centavos = ?, moneda = ?, categoria = ?, activo = ? WHERE id = ?").run(n.nombre, n.precioCentavos, n.moneda, n.categoria, n.activo ? 1 : 0, id);
  return leer(db, id);
}

/**
 * Si el platillo nunca se usó en una mesa, se borra de verdad. Si ya hay artículos que lo referencian, se archiva (`archivado_en`, y queda inactivo):
 * deja de ofrecerse, pero el historial, el ranking y las gráficas lo conservan. Se puede restaurar.
 */
export function borrarPlatillo(db: DatabaseSync, id: string, ahora: string): { ok: true; archivado: boolean } {
  leer(db, id);
  if (db.prepare("SELECT 1 FROM articulos WHERE menu_id = ? LIMIT 1").get(id)) {
    db.prepare("UPDATE menu SET activo = 0, archivado_en = COALESCE(archivado_en, ?) WHERE id = ?").run(ahora, id);
    return { ok: true, archivado: true };
  }
  db.prepare("DELETE FROM menu WHERE id = ?").run(id);
  return { ok: true, archivado: false };
}

/** Saca un platillo de Archivados. Vuelve activo, para que reaparezca en el menú del mesero. */
export function restaurarPlatillo(db: DatabaseSync, id: string): Platillo {
  const p = leer(db, id);
  if (!p.archivadoEn) throw new ErrorApi(409, "platillo_no_archivado", "Este platillo no está archivado.");
  db.prepare("UPDATE menu SET archivado_en = NULL, activo = 1 WHERE id = ?").run(id);
  return leer(db, id);
}

// ---------- importación (CSV y POS) ----------

export type FilaMenu = { nombre: string; precioCentavos: number; moneda: Moneda; categoria: string; activo: boolean; idExterno: string | null };
export type ResultadoFila = { fila: number; accion: "crear" | "actualizar" | "restaurar" | null; platillo: FilaMenu | null; error: string | null };

const SI = new Set(["1", "si", "sí", "true", "verdadero", "activo", "yes"]);
const NO = new Set(["0", "no", "false", "falso", "inactivo"]);

/** Precio en pesos con punto decimal y a lo más dos decimales ("85", "85.5", "85.50"). Va por texto para no arrastrar errores de punto flotante. */
export function pesosACentavos(v: unknown): number | null {
  const t = typeof v === "number" ? (Number.isFinite(v) ? String(v) : "") : typeof v === "string" ? v.trim() : "";
  const m = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(t);
  if (!m) return null;
  const c = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0") || 0);
  return c <= MAX_PRECIO_CENTAVOS ? c : null;
}

/** Valida una fila cruda (de CSV o de JSON). */
export function validarFilaMenu(o: Record<string, unknown>): { fila: FilaMenu } | { error: string } {
  const texto = (v: unknown) => (typeof v === "string" ? v.trim() : v === undefined || v === null ? "" : typeof v === "number" ? String(v) : null);
  const nombre = texto(o.nombre);
  if (!nombre || nombre.length > 80) return { error: 'El "nombre" es obligatorio y de hasta 80 caracteres.' };
  const precioCentavos = pesosACentavos(o.precio);
  if (precioCentavos === null) return { error: 'El "precio" debe ser un número en pesos con punto decimal y hasta 2 decimales, por ejemplo 85.50.' };
  const codigo = texto(o.moneda);
  const moneda = codigo === null || codigo === "" ? "MXN" : codigo.toUpperCase();
  if (!esMoneda(moneda)) return { error: `La "moneda" debe ser una de: ${MONEDAS.join(", ")}.` };
  if (precioCentavos <= 0) return { error: 'El "precio" debe ser mayor que 0.' };
  const errorPrecio = errorDePrecio(moneda, precioCentavos);
  if (errorPrecio) return { error: errorPrecio };
  const categoria = texto(o.categoria) ?? "";
  if (categoria.length > 40) return { error: 'La "categoria" admite hasta 40 caracteres.' };
  let activo = true;
  if (o.activo !== undefined && o.activo !== null && o.activo !== "") {
    const a = typeof o.activo === "boolean" ? (o.activo ? "true" : "false") : String(o.activo).trim().toLowerCase();
    if (SI.has(a)) activo = true;
    else if (NO.has(a)) activo = false;
    else return { error: '"activo" debe ser sí/no, 1/0 o true/false.' };
  }
  const idExterno = texto(o.idExterno) || null;
  if (idExterno !== null && idExterno.length > 80) return { error: 'El "idExterno" admite hasta 80 caracteres.' };
  return { fila: { nombre, precioCentavos, moneda, categoria, activo, idExterno } };
}

const COLUMNAS_CSV = ["nombre", "precio", "categoria", "activo", "idexterno", "moneda"];

/** Filas crudas de un CSV con columnas `nombre,precio,categoria,activo` (con o sin encabezado; el encabezado puede reordenarlas y traer `idExterno` y `moneda`). */
export function filasDeCsv(texto: string): { fila: number; datos: Record<string, unknown> }[] {
  if (Buffer.byteLength(texto) > MAX_CSV_BYTES) throw new ErrorCsv(`El archivo pesa más de ${MAX_CSV_BYTES / 1024} KB.`);
  const filas = parsearCsv(texto);
  if (filas.length === 0) throw new ErrorCsv("El archivo está vacío.");
  const primera = filas[0]!.map((c) => c.trim().toLowerCase());
  const conEncabezado = primera.includes("nombre") && primera.includes("precio");
  const orden = conEncabezado ? primera : COLUMNAS_CSV.slice(0, 4);
  const cuerpo = conEncabezado ? filas.slice(1) : filas;
  if (cuerpo.length > MAX_FILAS_MENU) throw new ErrorCsv(`El archivo trae más de ${MAX_FILAS_MENU} filas.`);
  return cuerpo.map((celdas, i) => {
    const datos: Record<string, unknown> = {};
    orden.forEach((col, j) => { if (col === "idexterno") datos.idExterno = celdas[j]; else if (COLUMNAS_CSV.includes(col)) datos[col] = celdas[j]; });
    if (celdas.length > orden.length) datos.__sobran = true;
    return { fila: i + 1 + (conEncabezado ? 1 : 0), datos };
  });
}

/** Valida y planea: qué crearía y qué actualizaría, sin tocar la base. Los nombres repetidos dentro del mismo lote actualizan a la fila anterior. */
export function planearMenu(db: DatabaseSync, crudas: { fila: number; datos: Record<string, unknown> }[]): ResultadoFila[] {
  if (crudas.length > MAX_FILAS_MENU) throw new ErrorCsv(`Máximo ${MAX_FILAS_MENU} filas por envío.`);
  const nombres = new Set((db.prepare("SELECT lower(nombre) AS n FROM menu").all() as { n: string }[]).map((x) => x.n));
  const externos = new Set((db.prepare("SELECT id_externo AS e FROM menu WHERE id_externo IS NOT NULL").all() as { e: string }[]).map((x) => x.e));
  // Un platillo archivado con el mismo nombre (o idExterno) se restaura en vez de duplicarse; las filas siguientes del mismo lote ya lo encuentran vigente.
  const nombresArchivados = new Set((db.prepare("SELECT lower(nombre) AS n FROM menu WHERE archivado_en IS NOT NULL").all() as { n: string }[]).map((x) => x.n));
  const externosArchivados = new Set((db.prepare("SELECT id_externo AS e FROM menu WHERE archivado_en IS NOT NULL AND id_externo IS NOT NULL").all() as { e: string }[]).map((x) => x.e));
  return crudas.map(({ fila, datos }) => {
    const v = datos.__sobran ? { error: "La fila trae más columnas de las esperadas. Si el nombre lleva comas, enciérralo entre comillas." } : validarFilaMenu(datos);
    if ("error" in v) return { fila, accion: null, platillo: null, error: v.error };
    const f = v.fila;
    const nombre = f.nombre.toLowerCase();
    const existe = (f.idExterno !== null && externos.has(f.idExterno)) || nombres.has(nombre);
    const archivado = (f.idExterno !== null && externosArchivados.has(f.idExterno)) || (!(f.idExterno !== null && externos.has(f.idExterno)) && nombresArchivados.has(nombre));
    nombres.add(nombre);
    if (f.idExterno !== null) externos.add(f.idExterno);
    if (archivado) { nombresArchivados.delete(nombre); if (f.idExterno !== null) externosArchivados.delete(f.idExterno); }
    return { fila, accion: archivado ? "restaurar" : existe ? "actualizar" : "crear", platillo: f, error: null };
  });
}

/** Guarda un plan sin errores. Empareja por `idExterno` y, si no, por nombre (sin distinguir mayúsculas); no duplica. Un platillo archivado que coincide se restaura. */
export function aplicarMenu(db: DatabaseSync, plan: ResultadoFila[], ahora: string): { creados: number; actualizados: number; restaurados: number } {
  let creados = 0, actualizados = 0, restaurados = 0;
  transaccion(db, () => {
    for (const r of plan) {
      const f = r.platillo!;
      const fila = (f.idExterno !== null ? db.prepare("SELECT id, archivado_en AS archivadoEn FROM menu WHERE id_externo = ?").get(f.idExterno) : undefined)
        ?? db.prepare("SELECT id, archivado_en AS archivadoEn FROM menu WHERE lower(nombre) = ? ORDER BY id LIMIT 1").get(f.nombre.toLowerCase());
      if (fila) {
        const { id, archivadoEn } = fila as { id: string; archivadoEn: string | null };
        db.prepare("UPDATE menu SET nombre = ?, precio_centavos = ?, moneda = ?, categoria = ?, activo = ?, id_externo = COALESCE(id_externo, ?), archivado_en = NULL WHERE id = ?")
          .run(f.nombre, f.precioCentavos, f.moneda, f.categoria, f.activo ? 1 : 0, f.idExterno, id);
        if (archivadoEn) restaurados++; else actualizados++;
      } else {
        db.prepare("INSERT INTO menu (id, nombre, precio_centavos, moneda, categoria, activo, id_externo, creado_en) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
          .run(nuevoId(), f.nombre, f.precioCentavos, f.moneda, f.categoria, f.activo ? 1 : 0, f.idExterno, ahora);
        creados++;
      }
    }
  });
  return { creados, actualizados, restaurados };
}
