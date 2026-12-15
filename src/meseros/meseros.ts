// Meseros con acceso propio y turnos con reloj (#52). Contrato en docs/api.md (v1.15).
// Del token solo se guarda su hash SHA-256; el token en claro se devuelve una vez, al crearlo o regenerarlo.
// El reloj es el del servidor: el cliente solo lo muestra.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { ErrorApi, noEncontrado, peticionInvalida } from "../api/errores.ts";

// Los límites del turno y la comparación de mesas viven en un módulo compartido con el panel (app/compartido/turno.js).
import { claveMesa, MAX_MINUTOS, MIN_MINUTOS, PASO_MINUTOS, POR_OMISION_MINUTOS } from "../../app/compartido/turno.js";

export { claveMesa, PASO_MINUTOS };
export const MIN_TURNO_MINUTOS = MIN_MINUTOS;
export const MAX_TURNO_MINUTOS = MAX_MINUTOS;
export const TURNO_POR_OMISION_MINUTOS = POR_OMISION_MINUTOS;
export const MAX_MESAS = 40;
export const MAX_MESEROS = 100;
const MAX_NOMBRE = 40;
const MAX_MESA = 30;

export type Mesero = { id: string; nombre: string; mesas: string[]; tieneAcceso: boolean; creadoEn: string };
export type VistaTurno = { activo: boolean; inicio: string; fin: string; mesas: string[]; restanteSeg: number; servidorMs: number };
/** Quien entra con un token de mesero. */
export type SesionMesero = { id: string; nombre: string };

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const tokenNuevo = () => randomBytes(32).toString("base64url");

const SIN_CONTROL = /[\u0000-\u001f\u007f<>]/;

export function validarNombre(v: unknown): string {
  if (typeof v !== "string") throw peticionInvalida('"nombre" debe ser texto.');
  const t = v.trim();
  if (t.length < 1 || t.length > MAX_NOMBRE) throw peticionInvalida(`"nombre" debe tener de 1 a ${MAX_NOMBRE} caracteres.`);
  if (SIN_CONTROL.test(t)) throw peticionInvalida("El nombre no puede llevar < ni >.");
  return t;
}

/** Lista de mesas: de 1 a 40 textos de hasta 30 caracteres, sin repetir (se comparan sin mayúsculas ni "Mesa"). */
export function validarMesas(v: unknown, campo = "mesas"): string[] {
  if (!Array.isArray(v)) throw peticionInvalida(`"${campo}" debe ser una lista.`);
  if (v.length < 1 || v.length > MAX_MESAS) throw peticionInvalida(`"${campo}" debe tener de 1 a ${MAX_MESAS} mesas.`);
  const vistas = new Set<string>();
  const salida: string[] = [];
  for (const x of v) {
    if (typeof x !== "string") throw peticionInvalida(`Cada mesa de "${campo}" debe ser texto.`);
    const t = x.trim().replace(/\s+/g, " ");
    if (t.length < 1 || t.length > MAX_MESA) throw peticionInvalida(`Cada mesa debe tener de 1 a ${MAX_MESA} caracteres.`);
    if (SIN_CONTROL.test(t)) throw peticionInvalida("Las mesas no pueden llevar < ni >.");
    const c = claveMesa(t);
    if (!c) throw peticionInvalida("Escribe el número o el nombre de cada mesa.");
    if (vistas.has(c)) continue;
    vistas.add(c);
    salida.push(t);
  }
  return salida;
}

export function validarMinutos(v: unknown): number {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < MIN_TURNO_MINUTOS || v > MAX_TURNO_MINUTOS || v % PASO_MINUTOS !== 0) {
    throw peticionInvalida(`"minutos" debe ser múltiplo de ${PASO_MINUTOS} entre ${MIN_TURNO_MINUTOS} y ${MAX_TURNO_MINUTOS}.`);
  }
  return v;
}

type FilaMesero = { id: string; nombre: string; mesas_json: string; token_hash: string | null; creado_en: string };
type FilaTurno = { id: string; mesas_json: string; inicio: string; fin: string; terminado_en: string | null };

export function crearMeseros(db: DatabaseSync, ahoraMs: () => number) {
  const ahoraIso = () => new Date(ahoraMs()).toISOString();
  const aMesero = (f: FilaMesero): Mesero => ({ id: f.id, nombre: f.nombre, mesas: JSON.parse(f.mesas_json) as string[], tieneAcceso: f.token_hash !== null, creadoEn: f.creado_en });
  const fila = (id: string) => {
    const f = db.prepare("SELECT id, nombre, mesas_json, token_hash, creado_en FROM meseros WHERE id = ? AND baja_en IS NULL").get(id) as FilaMesero | undefined;
    if (!f) throw noEncontrado("este mesero");
    return f;
  };

  /** Turno que corre ahora (no terminado y dentro de su ventana), o null. */
  function turnoVigente(meseroId: string): VistaTurno | null {
    const t = db.prepare("SELECT id, mesas_json, inicio, fin, terminado_en FROM turnos WHERE mesero_id = ? AND terminado_en IS NULL ORDER BY inicio DESC LIMIT 1").get(meseroId) as FilaTurno | undefined;
    if (!t) return null;
    const ahora = ahoraMs();
    const fin = Date.parse(t.fin);
    if (Date.parse(t.inicio) > ahora || fin <= ahora) return null;
    return { activo: true, inicio: t.inicio, fin: t.fin, mesas: JSON.parse(t.mesas_json) as string[], restanteSeg: Math.ceil((fin - ahora) / 1000), servidorMs: ahora };
  }
  const sinTurno = (): VistaTurno => ({ activo: false, inicio: "", fin: "", mesas: [], restanteSeg: 0, servidorMs: ahoraMs() });
  const vistaTurno = (meseroId: string): VistaTurno => turnoVigente(meseroId) ?? sinTurno();

  return {
    listar() {
      const filas = db.prepare("SELECT id, nombre, mesas_json, token_hash, creado_en FROM meseros WHERE baja_en IS NULL ORDER BY creado_en, rowid").all() as FilaMesero[];
      return filas.map((f) => ({ ...aMesero(f), turno: turnoVigente(f.id) }));
    },

    crear(nombre: string, mesas: string[]) {
      const { n } = db.prepare("SELECT COUNT(*) AS n FROM meseros WHERE baja_en IS NULL").get() as { n: number };
      if (n >= MAX_MESEROS) throw new ErrorApi(409, "limite_alcanzado", `Máximo ${MAX_MESEROS} meseros.`);
      const id = randomUUID();
      const token = tokenNuevo();
      const t = ahoraIso();
      db.prepare("INSERT INTO meseros (id, nombre, mesas_json, token_hash, token_creado_en, creado_en) VALUES (?, ?, ?, ?, ?, ?)").run(id, nombre, JSON.stringify(mesas), hash(token), t, t);
      return { mesero: aMesero(fila(id)), token };
    },

    editar(id: string, cambios: { nombre?: string; mesas?: string[] }) {
      const f = fila(id);
      db.prepare("UPDATE meseros SET nombre = ?, mesas_json = ? WHERE id = ?").run(cambios.nombre ?? f.nombre, JSON.stringify(cambios.mesas ?? JSON.parse(f.mesas_json)), id);
      return aMesero(fila(id));
    },

    /** Baja lógica: se borra el acceso y se termina su turno. */
    baja(id: string) {
      fila(id);
      db.prepare("UPDATE meseros SET baja_en = ?, token_hash = NULL WHERE id = ?").run(ahoraIso(), id);
      db.prepare("UPDATE turnos SET terminado_en = ? WHERE mesero_id = ? AND terminado_en IS NULL").run(ahoraIso(), id);
      return { ok: true };
    },

    /** Genera un token nuevo; el anterior deja de valer. */
    regenerarToken(id: string) {
      fila(id);
      const token = tokenNuevo();
      db.prepare("UPDATE meseros SET token_hash = ?, token_creado_en = ? WHERE id = ?").run(hash(token), ahoraIso(), id);
      return { token };
    },

    revocarToken(id: string) {
      fila(id);
      db.prepare("UPDATE meseros SET token_hash = NULL WHERE id = ?").run(id);
      return { ok: true };
    },

    /** Mesero dueño de este token, o null. Compara hashes de 256 bits por igualdad indexada. */
    porToken(token: unknown): SesionMesero | null {
      if (typeof token !== "string" || token.length < 20 || token.length > 100) return null;
      return (db.prepare("SELECT id, nombre FROM meseros WHERE token_hash = ? AND baja_en IS NULL").get(hash(token)) as SesionMesero | undefined) ?? null;
    },

    vistaTurno,

    activarTurno(id: string, minutos: number, mesas: string[]) {
      const f = fila(id);
      if (turnoVigente(id)) throw new ErrorApi(409, "turno_activo", `${f.nombre} ya tiene un turno activo. Termínalo o extiéndelo.`);
      const inicio = ahoraMs();
      db.prepare("UPDATE turnos SET terminado_en = ? WHERE mesero_id = ? AND terminado_en IS NULL").run(ahoraIso(), id); // limpia turnos vencidos sin cerrar
      db.prepare("INSERT INTO turnos (id, mesero_id, mesas_json, inicio, fin) VALUES (?, ?, ?, ?, ?)")
        .run(randomUUID(), id, JSON.stringify(mesas), new Date(inicio).toISOString(), new Date(inicio + minutos * 60_000).toISOString());
      return vistaTurno(id);
    },

    /** Suma minutos al fin del turno vigente (el máximo total sigue siendo 16 h desde el inicio). */
    extenderTurno(id: string, minutos: number) {
      fila(id);
      const t = turnoVigente(id);
      if (!t) throw new ErrorApi(409, "turno_inactivo", "No hay un turno activo que extender.");
      const nuevoFin = Date.parse(t.fin) + minutos * 60_000;
      if (nuevoFin - Date.parse(t.inicio) > MAX_TURNO_MINUTOS * 60_000) throw peticionInvalida(`Un turno no puede pasar de ${MAX_TURNO_MINUTOS / 60} horas.`);
      db.prepare("UPDATE turnos SET fin = ? WHERE mesero_id = ? AND terminado_en IS NULL AND inicio = ?").run(new Date(nuevoFin).toISOString(), id, t.inicio);
      return vistaTurno(id);
    },

    terminarTurno(id: string) {
      fila(id);
      db.prepare("UPDATE turnos SET terminado_en = ? WHERE mesero_id = ? AND terminado_en IS NULL").run(ahoraIso(), id);
      return vistaTurno(id);
    },

    /**
     * Bloqueo del servidor: 403 `turno_inactivo` si el mesero no tiene turno vigente o la mesa no es de su turno.
     * Sin `nombreMesa` (listar, sesión) solo se pide turno vigente. Los cobros ya creados no pasan por aquí.
     */
    exigirTurno(m: SesionMesero, nombreMesa?: string): VistaTurno {
      const t = turnoVigente(m.id);
      if (!t) throw new ErrorApi(403, "turno_inactivo", "Tu turno no está activo. Pídelo al encargado.");
      if (nombreMesa !== undefined) {
        const clave = claveMesa(nombreMesa);
        if (!t.mesas.some((x) => claveMesa(x) === clave)) throw new ErrorApi(403, "turno_inactivo", "Esta mesa no está en tu turno. Pídele al encargado que la agregue.");
      }
      return t;
    },

    nombreDeMesa(mesaId: string): string | null {
      return (db.prepare("SELECT nombre FROM mesas WHERE id = ?").get(mesaId) as { nombre: string } | undefined)?.nombre ?? null;
    },
  };
}

export type Meseros = ReturnType<typeof crearMeseros>;
