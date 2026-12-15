-- Esquema real de la v10 (commit d28cb00), generado desde sqlite_master. Lo usa la prueba de la migración v10 → v11.
CREATE TABLE menu (                     -- menú predefinido del restaurante (#36)
    id TEXT PRIMARY KEY,
    nombre TEXT NOT NULL,
    precio_centavos INTEGER NOT NULL CHECK (precio_centavos >= 0),
    categoria TEXT NOT NULL DEFAULT '',
    activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
    id_externo TEXT,                      -- id del platillo en el POS de origen, para sincronizar sin duplicar
    creado_en TEXT NOT NULL,
    moneda TEXT NOT NULL DEFAULT 'MXN'    -- ISO 4217 (v7)
  );
CREATE UNIQUE INDEX menu_id_externo ON menu(id_externo) WHERE id_externo IS NOT NULL;
CREATE TABLE mesas (
    id TEXT PRIMARY KEY,
    nombre TEXT NOT NULL,
    estado TEXT NOT NULL CHECK (estado IN ('abierta','pagando','cerrada')),
    comensales_esperados INTEGER CHECK (comensales_esperados >= 1), -- la mesa no cierra sola con menos comensales unidos
    creada_en TEXT NOT NULL,
    cerrada_en TEXT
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
    pagado_en TEXT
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
CREATE TABLE marca_guardada (
    ranura TEXT PRIMARY KEY CHECK (ranura IN ('actual','anterior')),
    config_json TEXT NOT NULL,            -- nombre, preset, tipografía, forma, fondo y colores (solo lo que difiere de Mesa)
    logo BLOB,
    logo_tipo TEXT CHECK (logo_tipo IN ('svg','png')),
    publicada_en TEXT NOT NULL
  );
