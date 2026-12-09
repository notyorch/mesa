// SQLite con node:sqlite (incluido en Node 24, sin dependencias). Sin ruta => en memoria.
import { DatabaseSync } from "node:sqlite";
import type { Articulo, Cobro, Comensal, Mesa, Reclamo } from "./tipos.ts";
import { articulosPrueba, cobrosPrueba, comensalesPrueba, mesaPrueba, reclamosPrueba } from "./datos/prueba.ts";

export function abrirDb(ruta = ":memory:"): DatabaseSync {
  const db = new DatabaseSync(ruta);
  db.exec(`
    CREATE TABLE IF NOT EXISTS mesas (id TEXT PRIMARY KEY, nombre TEXT NOT NULL, estado TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS articulos (id TEXT, mesa_id TEXT, nombre TEXT NOT NULL,
      monto_centavos INTEGER NOT NULL CHECK (monto_centavos >= 0), PRIMARY KEY (mesa_id, id));
    CREATE TABLE IF NOT EXISTS comensales (id TEXT, mesa_id TEXT, nombre TEXT NOT NULL, orden INTEGER NOT NULL,
      PRIMARY KEY (mesa_id, id));
    CREATE TABLE IF NOT EXISTS reclamos (n INTEGER PRIMARY KEY AUTOINCREMENT, mesa_id TEXT, comensal_id TEXT, articulo_id TEXT);
    CREATE TABLE IF NOT EXISTS cobros (id TEXT PRIMARY KEY, mesa_id TEXT, comensal_id TEXT,
      monto_centavos INTEGER NOT NULL, estado TEXT NOT NULL);
  `);
  return db;
}

export function sembrarPrueba(db: DatabaseSync): void {
  const m = mesaPrueba.id;
  if (db.prepare("SELECT 1 FROM mesas WHERE id = ?").get(m)) return;
  db.prepare("INSERT INTO mesas VALUES (?, ?, ?)").run(m, mesaPrueba.nombre, mesaPrueba.estado);
  for (const a of articulosPrueba) db.prepare("INSERT INTO articulos VALUES (?, ?, ?, ?)").run(a.id, m, a.nombre, a.montoCentavos);
  for (const c of comensalesPrueba) db.prepare("INSERT INTO comensales VALUES (?, ?, ?, ?)").run(c.id, m, c.nombre, c.orden);
  for (const r of reclamosPrueba) db.prepare("INSERT INTO reclamos (mesa_id, comensal_id, articulo_id) VALUES (?, ?, ?)").run(m, r.comensalId, r.articuloId);
  for (const c of cobrosPrueba) db.prepare("INSERT INTO cobros VALUES (?, ?, ?, ?, ?)").run(c.id, m, c.comensalId, c.montoCentavos, c.estado);
}

export type MesaCompleta = {
  mesa: Mesa;
  articulos: Articulo[];
  comensales: Comensal[];
  reclamos: Reclamo[];
  cobros: Cobro[];
};

export function leerMesa(db: DatabaseSync, id: string): MesaCompleta | null {
  const mesa = db.prepare("SELECT id, nombre, estado FROM mesas WHERE id = ?").get(id) as Mesa | undefined;
  if (!mesa) return null;
  const todo = (sql: string) => db.prepare(sql).all(id);
  return {
    mesa,
    articulos: todo("SELECT id, nombre, monto_centavos AS montoCentavos FROM articulos WHERE mesa_id = ?") as Articulo[],
    comensales: todo("SELECT id, nombre, orden FROM comensales WHERE mesa_id = ? ORDER BY orden") as Comensal[],
    reclamos: todo("SELECT comensal_id AS comensalId, articulo_id AS articuloId FROM reclamos WHERE mesa_id = ? ORDER BY n") as Reclamo[],
    cobros: todo("SELECT id, comensal_id AS comensalId, monto_centavos AS montoCentavos, estado FROM cobros WHERE mesa_id = ?") as Cobro[],
  };
}
