// Conexión con el POS guardada en la base (#44). Los secretos se guardan cifrados (src/seguridad/cifrado.ts) y nunca salen de aquí en claro hacia el API.
import type { DatabaseSync } from "node:sqlite";
import { cifrar, descifrar, type LlaveMaestra } from "../seguridad/cifrado.ts";
import { generarParDeLlaves, huella } from "../seguridad/firmas.ts";

export type IdentificadorMesa = "numero" | "nombre";

export type ConfigPos = {
  activo: boolean;
  url: string;
  /** Solo para decidir si hay API key y mostrar sus últimos 4; el valor cifrado no se expone. */
  apiKeyConfigurada: boolean;
  apiKeyUltimos4: string | null;
  hmacConfigurado: boolean;
  identificadorMesa: IdentificadorMesa;
  incluirPropinas: boolean;
  incluirNombres: boolean;
  restauranteNombre: string;
  llavePosPublica: string | null;
};

type Fila = {
  activo: number; url: string; apiKeyCifrada: string | null; apiKeyUltimos4: string | null; hmacCifrado: string | null;
  identificadorMesa: IdentificadorMesa; incluirPropinas: number; incluirNombres: number; restauranteNombre: string; llavePosPublica: string | null;
};

const SELECT = `SELECT activo, url, api_key_cifrada AS apiKeyCifrada, api_key_ultimos4 AS apiKeyUltimos4, hmac_cifrado AS hmacCifrado,
  identificador_mesa AS identificadorMesa, incluir_propinas AS incluirPropinas, incluir_nombres AS incluirNombres,
  restaurante_nombre AS restauranteNombre, llave_pos_publica AS llavePosPublica FROM pos_config WHERE id = 1`;

const ID_API_KEY = "pos_config:api_key";
const ID_HMAC = "pos_config:hmac";
const idPrivada = (id: string) => `llaves_mesa:${id}:privada`;

const leerFila = (db: DatabaseSync) => db.prepare(SELECT).get() as Fila | undefined;

/** null si el restaurante todavía no guardó nada desde el panel (entonces vale el respaldo por variables de entorno). */
export function leerConfigPos(db: DatabaseSync): ConfigPos | null {
  const f = leerFila(db);
  if (!f) return null;
  return {
    activo: f.activo === 1, url: f.url, apiKeyConfigurada: f.apiKeyCifrada !== null, apiKeyUltimos4: f.apiKeyUltimos4, hmacConfigurado: f.hmacCifrado !== null,
    identificadorMesa: f.identificadorMesa, incluirPropinas: f.incluirPropinas === 1, incluirNombres: f.incluirNombres === 1,
    restauranteNombre: f.restauranteNombre, llavePosPublica: f.llavePosPublica,
  };
}

export type CambiosPos = Partial<{
  activo: boolean; url: string; identificadorMesa: IdentificadorMesa; incluirPropinas: boolean; incluirNombres: boolean; restauranteNombre: string;
  llavePosPublica: string | null;
  /** Texto nuevo: se cifra. null: se borra. */
  apiKey: string | null;
  hmacSecreto: string | null;
}>;

/** Guarda solo lo que viene en `c`. Quien llama ya validó los valores; cifrar lanza ErrorCifrado si falta la llave maestra. */
export function guardarConfigPos(db: DatabaseSync, maestra: LlaveMaestra | null, c: CambiosPos, ahora: string): void {
  const f = leerFila(db);
  // Se cifra antes de tocar la base: si falta la llave maestra no se guarda nada.
  const apiKey = c.apiKey === undefined ? undefined : c.apiKey === null ? null : cifrar(maestra, ID_API_KEY, c.apiKey);
  const hmac = c.hmacSecreto === undefined ? undefined : c.hmacSecreto === null ? null : cifrar(maestra, ID_HMAC, c.hmacSecreto);
  const nuevo = {
    activo: c.activo ?? (f ? f.activo === 1 : false),
    url: c.url ?? f?.url ?? "",
    apiKeyCifrada: apiKey === undefined ? f?.apiKeyCifrada ?? null : apiKey,
    apiKeyUltimos4: c.apiKey === undefined ? f?.apiKeyUltimos4 ?? null : c.apiKey === null ? null : c.apiKey.slice(-4),
    hmacCifrado: hmac === undefined ? f?.hmacCifrado ?? null : hmac,
    identificadorMesa: c.identificadorMesa ?? f?.identificadorMesa ?? "numero",
    incluirPropinas: c.incluirPropinas ?? (f ? f.incluirPropinas === 1 : true),
    incluirNombres: c.incluirNombres ?? (f ? f.incluirNombres === 1 : false),
    restauranteNombre: c.restauranteNombre ?? f?.restauranteNombre ?? "",
    llavePosPublica: c.llavePosPublica === undefined ? f?.llavePosPublica ?? null : c.llavePosPublica,
  };
  db.prepare(
    `INSERT INTO pos_config (id, activo, url, api_key_cifrada, api_key_ultimos4, hmac_cifrado, identificador_mesa, incluir_propinas, incluir_nombres, restaurante_nombre, llave_pos_publica, actualizado_en)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET activo = excluded.activo, url = excluded.url, api_key_cifrada = excluded.api_key_cifrada, api_key_ultimos4 = excluded.api_key_ultimos4,
       hmac_cifrado = excluded.hmac_cifrado, identificador_mesa = excluded.identificador_mesa, incluir_propinas = excluded.incluir_propinas,
       incluir_nombres = excluded.incluir_nombres, restaurante_nombre = excluded.restaurante_nombre, llave_pos_publica = excluded.llave_pos_publica, actualizado_en = excluded.actualizado_en`,
  ).run(nuevo.activo ? 1 : 0, nuevo.url, nuevo.apiKeyCifrada, nuevo.apiKeyUltimos4, nuevo.hmacCifrado, nuevo.identificadorMesa, nuevo.incluirPropinas ? 1 : 0,
    nuevo.incluirNombres ? 1 : 0, nuevo.restauranteNombre, nuevo.llavePosPublica, ahora);
}

/** Secretos descifrados, solo para armar la petición saliente. Null si no hay o si no se pueden descifrar (llave maestra distinta). */
export function secretosPos(db: DatabaseSync, maestra: LlaveMaestra | null): { apiKey: string | null; hmac: string | null } {
  const f = leerFila(db);
  const leer = (id: string, v: string | null | undefined) => {
    if (!v || !maestra) return null;
    try {
      return descifrar(maestra, id, v).toString("utf8");
    } catch {
      return null;
    }
  };
  return { apiKey: leer(ID_API_KEY, f?.apiKeyCifrada), hmac: leer(ID_HMAC, f?.hmacCifrado) };
}

export type LlaveMesa = { id: string; publicaPem: string; privadaPem: string };

/** La llave ML-DSA-65 de Mesa: se genera la primera vez y su parte privada se guarda cifrada. Sin llave maestra devuelve null (no se genera nada). */
export function llaveMesa(db: DatabaseSync, maestra: LlaveMaestra | null, ahora: string): LlaveMesa | null {
  if (!maestra) return null;
  const f = db.prepare("SELECT id, publica_pem AS publicaPem, privada_cifrada AS cifrada FROM llaves_mesa ORDER BY creada_en, id LIMIT 1").get() as { id: string; publicaPem: string; cifrada: string } | undefined;
  if (f) {
    try {
      return { id: f.id, publicaPem: f.publicaPem, privadaPem: descifrar(maestra, idPrivada(f.id), f.cifrada).toString("utf8") };
    } catch {
      return null; // la llave maestra cambió: no se inventa otra llave, que dejaría al POS con una huella que ya no es la de Mesa
    }
  }
  const par = generarParDeLlaves();
  const id = huella(par.publicaPem);
  db.prepare("INSERT INTO llaves_mesa (id, publica_pem, privada_cifrada, creada_en) VALUES (?, ?, ?, ?)").run(id, par.publicaPem, cifrar(maestra, idPrivada(id), par.privadaPem), ahora);
  return { id, publicaPem: par.publicaPem, privadaPem: par.privadaPem };
}

/** Solo la parte pública de la llave de Mesa (no necesita la llave maestra), o null si aún no existe. */
export function llavePublicaMesa(db: DatabaseSync): { id: string; publicaPem: string } | null {
  return (db.prepare("SELECT id, publica_pem AS publicaPem FROM llaves_mesa ORDER BY creada_en, id LIMIT 1").get() as { id: string; publicaPem: string } | undefined) ?? null;
}
