// SQLite con node:sqlite (incluido en Node 24, sin dependencias). Dinero en centavos enteros.
// Migraciones por user_version (1 = esquema inicial, 2 = reembolsado_en y propina_fija_centavos, 3 = alertas_pago, 4 = medio, codi_id, celular_final y comision_centavos, 5 = datos del pago para el recibo, 6 = menu y articulos.menu_id, 7 = menu.moneda, 8 = pos_config y llaves_mesa, 9 = medio 'pn' pasa a 'push_notification', 10 = marca_guardada, 11 = meseros, turnos y mesero_id, 12 = token por comensal, 13 = menu.archivado_en). Este archivo es el único dueño del esquema: quien necesite
// otra columna u otra tabla la pide en el issue #6 en vez de crear su propia migración.
import { DatabaseSync } from "node:sqlite";
import type { AlertaPago, Articulo, CobroPropio, ComensalApi, Mesa, Reclamo } from "./tipos.ts";
import type { CoberturaRegla } from "./reglas/pagos.ts";
import { calcularCuenta } from "./reglas/cuenta.ts";
import { articulosPrueba, comensalesPrueba, mesaPrueba, reclamosPrueba } from "./datos/prueba.ts";

const VERSION = 13;

/**
 * v8 → v9 (aditiva): el medio `pn` se llama `push_notification`. SQLite no cambia un CHECK con ALTER; se reescribe su texto en el esquema
 * (procedimiento de https://www.sqlite.org/lang_altertable.html, sección "Making Other Kinds Of Table Schema Changes", que solo afloja o renombra una restricción)
 * y después se convierten las filas. No pierde datos. Las bases que ya traen el CHECK nuevo (creadas en la v9) no cambian.
 */
function migracion9(db: DatabaseSync): void {
  const { schema_version: sv } = db.prepare("PRAGMA schema_version").get() as { schema_version: number };
  db.enableDefensive(false); // node:sqlite lo trae activo y bloquea writable_schema; solo se apaga para este UPDATE
  try {
    db.exec("PRAGMA writable_schema = ON");
    db.prepare("UPDATE sqlite_schema SET sql = replace(sql, '''qr'',''pn''', '''qr'',''push_notification''') WHERE type = 'table' AND name = 'cobros'").run();
    db.exec(`PRAGMA schema_version = ${sv + 1}`);
    db.exec("PRAGMA writable_schema = OFF");
  } finally {
    db.enableDefensive(true);
  }
  db.exec("UPDATE cobros SET medio = 'push_notification' WHERE medio = 'pn'");
  const r = db.prepare("PRAGMA integrity_check").get() as { integrity_check: string };
  if (r.integrity_check !== "ok") throw new Error(`Migración v9: integrity_check falló (${r.integrity_check}).`);
}

/** v1 → v2 (aditiva): bases creadas con el esquema inicial. Las nuevas ya traen estas columnas en ESQUEMA. */
const MIGRACION_2 = `
  ALTER TABLE cobros ADD COLUMN reembolsado_en TEXT;
  ALTER TABLE comensales ADD COLUMN propina_fija_centavos INTEGER CHECK (propina_fija_centavos >= 0);
`;

/** v3 → v4 (aditiva): medio de cobro (null = bases viejas: se deduce de `enlace`), folio CoDi del push, últimos 4 dígitos del celular y comisión que Pey sumó al pagador. */
const MIGRACION_4 = `
  ALTER TABLE cobros ADD COLUMN medio TEXT CHECK (medio IN ('link','qr','pn')); -- nombre histórico; la v9 lo cambia a push_notification
  ALTER TABLE cobros ADD COLUMN codi_id TEXT;
  ALTER TABLE cobros ADD COLUMN celular_final TEXT;
  ALTER TABLE cobros ADD COLUMN comision_centavos INTEGER;
`;

/** v4 → v5 (aditiva): datos del pago que Pey reporta, para el recibo simbólico. Lo que Pey no manda queda null. Sin CLABE ni datos personales. */
const MIGRACION_5 = `
  ALTER TABLE cobros ADD COLUMN rastreo TEXT;
  ALTER TABLE cobros ADD COLUMN banco_pagador TEXT;
  ALTER TABLE cobros ADD COLUMN pey_transaccion_id TEXT;
  ALTER TABLE cobros ADD COLUMN metodo_pago TEXT;
  ALTER TABLE cobros ADD COLUMN pagado_pey_en TEXT;
`;

/** v2 → v3 (aditiva): alertas de pago duplicado o de monto distinto (v1.4). Las bases nuevas ya la traen en ESQUEMA. */
const MIGRACION_3 = `
  CREATE TABLE alertas_pago (
    evento_id TEXT PRIMARY KEY,
    mesa_id TEXT NOT NULL REFERENCES mesas(id),
    cobro_id TEXT NOT NULL REFERENCES cobros(id),
    comensal_id TEXT NOT NULL REFERENCES comensales(id),
    tipo TEXT NOT NULL CHECK (tipo IN ('duplicado','monto_distinto')),
    monto_centavos INTEGER NOT NULL,
    esperado_centavos INTEGER NOT NULL,
    recibido_en TEXT NOT NULL,
    resuelta_en TEXT
  );
  CREATE INDEX alertas_pago_mesa ON alertas_pago(mesa_id);
`;

/** v5 → v6 (aditiva): menú predefinido del restaurante (#36) y referencia opcional del artículo a su platillo. Las bases nuevas ya la traen en ESQUEMA. */
const MIGRACION_6 = `
  CREATE TABLE menu (
    id TEXT PRIMARY KEY,
    nombre TEXT NOT NULL,
    precio_centavos INTEGER NOT NULL CHECK (precio_centavos >= 0),
    categoria TEXT NOT NULL DEFAULT '',
    activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
    id_externo TEXT,                      -- id del platillo en el POS de origen, para sincronizar sin duplicar
    creado_en TEXT NOT NULL
  );
  CREATE UNIQUE INDEX menu_id_externo ON menu(id_externo) WHERE id_externo IS NOT NULL;
  ALTER TABLE articulos ADD COLUMN menu_id TEXT REFERENCES menu(id);
`;

const MIGRACION_7 = `
  ALTER TABLE menu ADD COLUMN moneda TEXT NOT NULL DEFAULT 'MXN';  -- código ISO 4217; los platillos existentes quedan en MXN
`;

/** v7 → v8 (aditiva): conexión con el POS configurable desde el panel (#44) y la llave ML-DSA-65 de Mesa. Los secretos van cifrados (AES-256-GCM), nunca en claro. */
const TABLAS_POS = `
  CREATE TABLE pos_config (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    activo INTEGER NOT NULL DEFAULT 0 CHECK (activo IN (0,1)),
    url TEXT NOT NULL DEFAULT '',
    api_key_cifrada TEXT,
    api_key_ultimos4 TEXT,
    hmac_cifrado TEXT,                      -- compatibilidad opcional: HMAC-SHA256 para un POS sin ML-DSA
    identificador_mesa TEXT NOT NULL DEFAULT 'numero' CHECK (identificador_mesa IN ('numero','nombre')),
    incluir_propinas INTEGER NOT NULL DEFAULT 1 CHECK (incluir_propinas IN (0,1)),
    incluir_nombres INTEGER NOT NULL DEFAULT 0 CHECK (incluir_nombres IN (0,1)),
    restaurante_nombre TEXT NOT NULL DEFAULT '',
    llave_pos_publica TEXT,                 -- PEM ML-DSA-65 pública del POS, para verificar sus peticiones a Mesa
    actualizado_en TEXT NOT NULL
  );
  CREATE TABLE llaves_mesa (
    id TEXT PRIMARY KEY,                    -- huella SHA-256 de la llave pública
    publica_pem TEXT NOT NULL,
    privada_cifrada TEXT NOT NULL,
    creada_en TEXT NOT NULL
  );
`;

/**
 * v9 → v10 (aditiva): marca personalizada desde el panel (menú Personalización). Dos ranuras: la publicada y la anterior (para "Deshacer última publicación").
 * Manda sobre MESA_MARCA y marca.json, que quedan como respaldo inicial. El logo vive aquí como dato; nunca se sirve desde un archivo del usuario.
 */
const MARCA_GUARDADA = `
  CREATE TABLE marca_guardada (
    ranura TEXT PRIMARY KEY CHECK (ranura IN ('actual','anterior')),
    config_json TEXT NOT NULL,            -- nombre, preset, tipografía, forma, fondo y colores (solo lo que difiere de Mesa)
    logo BLOB,
    logo_tipo TEXT CHECK (logo_tipo IN ('svg','png')),
    publicada_en TEXT NOT NULL
  );
`;

/**
 * v10 → v11 (aditiva): meseros con acceso propio, turnos con reloj y registro de qué mesero abrió cada mesa y cada cobro.
 * Del token del mesero solo se guarda su hash SHA-256. La baja es lógica (`baja_en`) para no romper `mesero_id`.
 */
const MESEROS = `
  CREATE TABLE meseros (
    id TEXT PRIMARY KEY,
    nombre TEXT NOT NULL,
    mesas_json TEXT NOT NULL DEFAULT '[]',   -- mesas que atiende (texto libre: "7", "Terraza 2")
    token_hash TEXT,                         -- SHA-256 (hex) del token; null = sin acceso (revocado o aún no generado)
    token_creado_en TEXT,
    creado_en TEXT NOT NULL,
    baja_en TEXT
  );
  CREATE UNIQUE INDEX meseros_token ON meseros(token_hash) WHERE token_hash IS NOT NULL;
  CREATE TABLE turnos (
    id TEXT PRIMARY KEY,
    mesero_id TEXT NOT NULL REFERENCES meseros(id),
    mesas_json TEXT NOT NULL,                -- mesas que cubre en este turno
    inicio TEXT NOT NULL,                    -- reloj del servidor, ISO 8601
    fin TEXT NOT NULL,
    terminado_en TEXT                        -- "Terminar turno ahora"; null = corre hasta fin
  );
  CREATE INDEX turnos_mesero ON turnos(mesero_id, inicio);
`;
function migracion11(db: DatabaseSync): void {
  // Tolerante a repetirse: las pruebas arman "bases viejas" quitando solo algunas piezas del esquema nuevo.
  db.exec(MESEROS.replace(/CREATE TABLE /g, "CREATE TABLE IF NOT EXISTS ").replace(/CREATE (UNIQUE )?INDEX /g, "CREATE $1INDEX IF NOT EXISTS "));
  for (const tabla of ["mesas", "cobros"]) {
    const columnas = db.prepare(`PRAGMA table_info(${tabla})`).all() as { name: string }[];
    if (!columnas.some((c) => c.name === "mesero_id")) db.exec(`ALTER TABLE ${tabla} ADD COLUMN mesero_id TEXT REFERENCES meseros(id)`);
  }
}

/** v11 → v12 (aditiva): token por comensal (#55). Solo se guarda su hash; los comensales ya creados quedan con null (sin token). Tolerante a repetirse. */
function migracion12(db: DatabaseSync): void {
  const columnas = db.prepare("PRAGMA table_info(comensales)").all() as { name: string }[];
  if (!columnas.some((c) => c.name === "token_hash")) db.exec("ALTER TABLE comensales ADD COLUMN token_hash TEXT");
}

/** v12 → v13 (aditiva): un platillo ya usado en mesas no se borra, se archiva (`archivado_en`); conserva el historial, el ranking y las gráficas. Tolerante a repetirse. */
function migracion13(db: DatabaseSync): void {
  const columnas = db.prepare("PRAGMA table_info(menu)").all() as { name: string }[];
  if (!columnas.some((c) => c.name === "archivado_en")) db.exec("ALTER TABLE menu ADD COLUMN archivado_en TEXT");
}

const ESQUEMA = `
  CREATE TABLE menu (                     -- menú predefinido del restaurante (#36)
    id TEXT PRIMARY KEY,
    nombre TEXT NOT NULL,
    precio_centavos INTEGER NOT NULL CHECK (precio_centavos >= 0),
    categoria TEXT NOT NULL DEFAULT '',
    activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
    id_externo TEXT,                      -- id del platillo en el POS de origen, para sincronizar sin duplicar
    creado_en TEXT NOT NULL,
    moneda TEXT NOT NULL DEFAULT 'MXN',   -- ISO 4217 (v7)
    archivado_en TEXT                     -- ISO 8601; null = vigente. Un platillo usado en mesas se archiva en vez de borrarse (v13)
  );
  CREATE UNIQUE INDEX menu_id_externo ON menu(id_externo) WHERE id_externo IS NOT NULL;
  CREATE TABLE mesas (
    id TEXT PRIMARY KEY,
    nombre TEXT NOT NULL,
    estado TEXT NOT NULL CHECK (estado IN ('abierta','pagando','cerrada')),
    comensales_esperados INTEGER CHECK (comensales_esperados >= 1), -- la mesa no cierra sola con menos comensales unidos
    creada_en TEXT NOT NULL,
    cerrada_en TEXT,
    mesero_id TEXT REFERENCES meseros(id)  -- mesero que la abrió con su token (v11); null = abierta con PANEL_TOKEN
  );
  CREATE TABLE articulos (
    id TEXT PRIMARY KEY,
    mesa_id TEXT NOT NULL REFERENCES mesas(id),
    nombre TEXT NOT NULL,
    monto_centavos INTEGER NOT NULL CHECK (monto_centavos >= 0),
    para_toda_la_mesa INTEGER NOT NULL DEFAULT 0 CHECK (para_toda_la_mesa IN (0,1)), -- R2
    orden INTEGER NOT NULL,
    menu_id TEXT REFERENCES menu(id) -- platillo del menú del restaurante del que salió (null = captura libre)
  );
  CREATE INDEX articulos_mesa ON articulos(mesa_id, orden);
  CREATE TABLE comensales (
    id TEXT PRIMARY KEY,
    mesa_id TEXT NOT NULL REFERENCES mesas(id),
    nombre TEXT NOT NULL,
    orden INTEGER NOT NULL,
    propina_bps INTEGER NOT NULL DEFAULT 1000 CHECK (propina_bps BETWEEN 0 AND 10000), -- R4
    propina_fija_centavos INTEGER CHECK (propina_fija_centavos >= 0), -- R4: monto exacto; si no es null manda sobre propina_bps
    listo INTEGER NOT NULL DEFAULT 0 CHECK (listo IN (0,1)),                            -- R9
    snapshot_total_centavos INTEGER,   -- total al tocar "Listo" (null si no está Listo)
    snapshot_consumo_centavos INTEGER,
    snapshot_propina_centavos INTEGER,
    creado_en TEXT NOT NULL,
    token_hash TEXT,                   -- SHA-256 del token del comensal (#55); null = comensal anterior a la v12, sin token
    UNIQUE (mesa_id, orden)
  );
  CREATE TABLE reclamos (
    n INTEGER PRIMARY KEY AUTOINCREMENT,  -- orden de reclamo (R8)
    mesa_id TEXT NOT NULL REFERENCES mesas(id),
    comensal_id TEXT NOT NULL REFERENCES comensales(id),
    articulo_id TEXT NOT NULL REFERENCES articulos(id) ON DELETE CASCADE,
    UNIQUE (comensal_id, articulo_id)
  );
  CREATE INDEX reclamos_mesa ON reclamos(mesa_id, n);
  CREATE TABLE cobros (
    id TEXT PRIMARY KEY,                  -- referencia de Mesa; es la que se manda a Pey
    mesa_id TEXT NOT NULL REFERENCES mesas(id),
    comensal_id TEXT NOT NULL REFERENCES comensales(id),
    monto_centavos INTEGER NOT NULL CHECK (monto_centavos > 0),
    consumo_centavos INTEGER NOT NULL,    -- snapshot R9
    propina_centavos INTEGER NOT NULL,
    partes_json TEXT NOT NULL,            -- snapshot de las partes del comensal al generar el cobro
    estado TEXT NOT NULL CHECK (estado IN ('pendiente','pagado','expirado','cancelado','error')),
    cubre_cobro_id TEXT REFERENCES cobros(id), -- R7: cobro expirado que este cobro cubre
    requiere_reembolso INTEGER NOT NULL DEFAULT 0 CHECK (requiere_reembolso IN (0,1)),
    reembolsado_en TEXT,                  -- el mesero devolvió el pago tardío
    pey_id TEXT,                          -- id del cobro en Pey
    enlace TEXT,
    qr TEXT,
    medio TEXT CHECK (medio IN ('link','qr','push_notification')), -- null = cobro anterior a la v4: link si hay enlace, si no qr
    codi_id TEXT,                         -- folio CoDi (20 dígitos) del push
    celular_final TEXT,                   -- SOLO los últimos 4 dígitos del celular; el número completo nunca se guarda
    comision_centavos INTEGER,            -- comisión que Pey sumó al pagador en el link (amountBreakdown.fee)
    rastreo TEXT,                         -- clave de rastreo (metadata.trackingKey) del pago CoDi; null si Pey no la manda
    banco_pagador TEXT,                   -- bankCode del banco del pagador
    pey_transaccion_id TEXT,              -- transactionId de Pey
    metodo_pago TEXT,                     -- paymentMethod de Pey (CODI, CARD…)
    pagado_pey_en TEXT,                   -- datePaid de Pey (ISO); pagado_en es cuando Mesa lo registró
    expira_en TEXT,                       -- plazo de Mesa (R7); null = sin plazo
    error_detalle TEXT,
    creado_en TEXT NOT NULL,
    pagado_en TEXT,
    mesero_id TEXT REFERENCES meseros(id) -- mesero de la mesa al crear el cobro (v11)
  );
  CREATE INDEX cobros_mesa ON cobros(mesa_id);
  CREATE INDEX cobros_vencen ON cobros(estado, expira_en);
  CREATE UNIQUE INDEX cobros_pey ON cobros(pey_id) WHERE pey_id IS NOT NULL;
  CREATE TABLE coberturas (               -- R7: quién cubre un faltante y cómo
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mesa_id TEXT NOT NULL REFERENCES mesas(id),
    cobro_origen_id TEXT NOT NULL REFERENCES cobros(id),
    tipo TEXT NOT NULL CHECK (tipo IN ('comensal','tradicional')),
    cobro_id TEXT REFERENCES cobros(id),  -- cobro de cobertura (tipo comensal)
    comensal_id TEXT REFERENCES comensales(id),
    metodo TEXT CHECK (metodo IN ('efectivo','tarjeta')), -- cobro tradicional del mesero
    activa INTEGER NOT NULL DEFAULT 1 CHECK (activa IN (0,1)),
    creada_en TEXT NOT NULL
  );
  CREATE UNIQUE INDEX coberturas_activa ON coberturas(cobro_origen_id) WHERE activa = 1;
  CREATE TABLE alertas_pago (             -- pagos que Mesa no aplicó sola; el mesero decide (v1.4)
    evento_id TEXT PRIMARY KEY,           -- webhook-id de Pey
    mesa_id TEXT NOT NULL REFERENCES mesas(id),
    cobro_id TEXT NOT NULL REFERENCES cobros(id),
    comensal_id TEXT NOT NULL REFERENCES comensales(id),
    tipo TEXT NOT NULL CHECK (tipo IN ('duplicado','monto_distinto')),
    monto_centavos INTEGER NOT NULL,      -- lo que Pey dice que se cobró
    esperado_centavos INTEGER NOT NULL,   -- el monto del cobro
    recibido_en TEXT NOT NULL,
    resuelta_en TEXT
  );
  CREATE INDEX alertas_pago_mesa ON alertas_pago(mesa_id);
  CREATE TABLE eventos_webhook (          -- idempotencia: un evento de Pey se aplica una sola vez
    evento_id TEXT PRIMARY KEY,
    cobro_id TEXT,
    tipo TEXT NOT NULL,
    resultado TEXT NOT NULL,
    recibido_en TEXT NOT NULL
  );
  ${TABLAS_POS}
  ${MARCA_GUARDADA}
  ${MESEROS}
`;

/** `ruta` es obligatoria: el archivo sale de `DB_PATH`; ":memory:" solo en pruebas. */
export function abrirDb(ruta: string): DatabaseSync {
  const db = new DatabaseSync(ruta);
  db.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  if (ruta !== ":memory:") db.exec("PRAGMA journal_mode = WAL;");
  const { user_version: actual } = db.prepare("PRAGMA user_version").get() as { user_version: number };
  if (actual > VERSION) throw new Error(`La base es de una versión más nueva (${actual}) que este código (${VERSION}).`);
  if (actual < VERSION) {
    db.exec("BEGIN");
    try {
      if (actual === 0) db.exec(ESQUEMA);
      else {
        if (actual <= 1) db.exec(MIGRACION_2);
        if (actual <= 2) db.exec(MIGRACION_3);
        if (actual <= 3) db.exec(MIGRACION_4);
        if (actual <= 4) db.exec(MIGRACION_5);
        if (actual <= 5) db.exec(MIGRACION_6);
        if (actual <= 6) db.exec(MIGRACION_7);
        if (actual <= 7) db.exec(TABLAS_POS);
        if (actual <= 8) migracion9(db);
        if (actual <= 9) db.exec(MARCA_GUARDADA);
        if (actual <= 10) migracion11(db);
        if (actual <= 11) migracion12(db);
        if (actual <= 12) migracion13(db);
      }
      db.exec(`PRAGMA user_version = ${VERSION}`);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  return db;
}

/** Transacción síncrona: deshace todo si `f` lanza. No uses `await` dentro. */
export function transaccion<T>(db: DatabaseSync, f: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const r = f();
    db.exec("COMMIT");
    return r;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export type DatosPagoPey = { rastreo: string | null; bancoPagador: string | null; peyTransaccionId: string | null; metodoPago: string | null; pagadoPeyEn: string | null };
export type CobroFila = CobroPropio & DatosPagoPey & { mesaId: string; peyId: string | null; errorDetalle: string | null };
export type ComensalFila = ComensalApi & { snapshotCentavos: number | null };

export type MesaCompleta = {
  mesa: Mesa;
  articulos: Articulo[];
  comensales: ComensalFila[];
  reclamos: Reclamo[];
  /** En orden cronológico de creación. */
  cobros: CobroFila[];
  coberturas: CoberturaRegla[];
  alertas: AlertaPago[];
};

export function leerMesa(db: DatabaseSync, id: string): MesaCompleta | null {
  const m = db.prepare("SELECT id, nombre, estado, comensales_esperados AS comensalesEsperados, creada_en AS creadaEn, cerrada_en AS cerradaEn FROM mesas WHERE id = ?").get(id) as Mesa | undefined;
  if (!m) return null;
  const todo = <T>(sql: string) => db.prepare(sql).all(id) as T[];
  const articulos = todo<Omit<Articulo, "paraTodaLaMesa"> & { paraTodaLaMesa: number }>(
    "SELECT id, nombre, monto_centavos AS montoCentavos, para_toda_la_mesa AS paraTodaLaMesa FROM articulos WHERE mesa_id = ? ORDER BY orden",
  ).map((a) => ({ ...a, paraTodaLaMesa: a.paraTodaLaMesa === 1 }));
  const comensales = todo<Omit<ComensalFila, "listo"> & { listo: number }>(
    "SELECT id, nombre, orden, propina_bps AS propinaBps, propina_fija_centavos AS propinaFijaCentavos, listo, snapshot_total_centavos AS snapshotCentavos FROM comensales WHERE mesa_id = ? ORDER BY orden",
  ).map((c) => ({ ...c, listo: c.listo === 1 }));
  const cobros = todo<Omit<CobroFila, "requiereReembolso"> & { requiereReembolso: number }>(
    `SELECT id, mesa_id AS mesaId, comensal_id AS comensalId, monto_centavos AS montoCentavos, consumo_centavos AS consumoCentavos,
            propina_centavos AS propinaCentavos, estado, cubre_cobro_id AS cubreCobroId, requiere_reembolso AS requiereReembolso, reembolsado_en AS reembolsadoEn,
            pey_id AS peyId, enlace, qr, medio, celular_final AS celularFinal, comision_centavos AS comisionCentavos, rastreo, banco_pagador AS bancoPagador, pey_transaccion_id AS peyTransaccionId, metodo_pago AS metodoPago, pagado_pey_en AS pagadoPeyEn, expira_en AS expiraEn, error_detalle AS errorDetalle, creado_en AS creadoEn, pagado_en AS pagadoEn
     FROM cobros WHERE mesa_id = ? ORDER BY rowid`,
  ).map((c) => ({ ...c, requiereReembolso: c.requiereReembolso === 1 }));
  const coberturas = todo<Omit<CoberturaRegla, "activa"> & { activa: number }>(
    `SELECT cobro_origen_id AS cobroOrigenId, tipo, cobro_id AS cobroId, comensal_id AS comensalId, metodo, activa
     FROM coberturas WHERE mesa_id = ? ORDER BY id`,
  ).map((c) => ({ ...c, activa: c.activa === 1 }));
  const alertas = todo<AlertaPago>(
    `SELECT evento_id AS eventoId, cobro_id AS cobroId, comensal_id AS comensalId, tipo, monto_centavos AS montoCentavos,
            esperado_centavos AS esperadoCentavos, recibido_en AS recibidoEn, resuelta_en AS resueltaEn
     FROM alertas_pago WHERE mesa_id = ? ORDER BY rowid`,
  );
  return {
    mesa: m,
    articulos,
    comensales,
    reclamos: todo<Reclamo>("SELECT comensal_id AS comensalId, articulo_id AS articuloId FROM reclamos WHERE mesa_id = ? ORDER BY n"),
    cobros,
    coberturas,
    alertas,
  };
}

/** Mesa de desarrollo (caso §3.4). Ana ya pagó, Beto está pendiente y Carla sigue eligiendo. Nunca en producción. */
export function sembrarPrueba(db: DatabaseSync): void {
  const m = mesaPrueba.id;
  if (db.prepare("SELECT 1 FROM mesas WHERE id = ?").get(m)) return;
  const ahora = new Date().toISOString();
  const cuenta = calcularCuenta({ articulos: articulosPrueba, comensales: comensalesPrueba, reclamos: reclamosPrueba });
  transaccion(db, () => {
    db.prepare("INSERT INTO mesas (id, nombre, estado, creada_en) VALUES (?, ?, 'pagando', ?)").run(m, mesaPrueba.nombre, ahora);
    articulosPrueba.forEach((a, i) =>
      db.prepare("INSERT INTO articulos (id, mesa_id, nombre, monto_centavos, orden) VALUES (?, ?, ?, ?, ?)").run(a.id, m, a.nombre, a.montoCentavos, i + 1));
    for (const c of comensalesPrueba) {
      const fila = cuenta.comensales.find((x) => x.comensalId === c.id)!;
      const listo = c.id !== "carla";
      db.prepare(
        `INSERT INTO comensales (id, mesa_id, nombre, orden, listo, snapshot_total_centavos, snapshot_consumo_centavos, snapshot_propina_centavos, creado_en)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(c.id, m, c.nombre, c.orden, listo ? 1 : 0, listo ? fila.totalCentavos : null, listo ? fila.consumoCentavos : null, listo ? fila.propinaCentavos : null, ahora);
    }
    for (const r of reclamosPrueba) db.prepare("INSERT INTO reclamos (mesa_id, comensal_id, articulo_id) VALUES (?, ?, ?)").run(m, r.comensalId, r.articuloId);
    for (const [id, quien, estado] of [["cobro-ana", "ana", "pagado"], ["cobro-beto", "beto", "pendiente"]] as const) {
      const f = cuenta.comensales.find((x) => x.comensalId === quien)!;
      db.prepare(
        `INSERT INTO cobros (id, mesa_id, comensal_id, monto_centavos, consumo_centavos, propina_centavos, partes_json, estado, creado_en, pagado_en)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(id, m, quien, f.totalCentavos, f.consumoCentavos, f.propinaCentavos, JSON.stringify(f.partes), estado, ahora, estado === "pagado" ? ahora : null);
    }
  });
}
