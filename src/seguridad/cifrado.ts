// Secretos en reposo (#44): AES-256-GCM con una llave maestra de 32 bytes (MESA_LLAVE_MAESTRA, base64).
// Formato guardado: `<versionDeLlave>.<iv>.<cifrado>.<tag>` (base64url). IV aleatorio de 12 bytes por cada cifrado (nunca se reutiliza),
// tag de 16 bytes y AAD = `mesa:llave<versión>:<id del dato>`: un secreto copiado a otra fila o a otra versión de llave no se descifra.
// shortcut: hay una sola versión de llave (1). Para rotarla, hay que aceptar varias versiones aquí y volver a cifrar cada secreto con `cifrar`.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export const VERSION_LLAVE = 1;
const IV_BYTES = 12;
const TAG_BYTES = 16;

export class ErrorCifrado extends Error {
  readonly codigo: "sin_llave_maestra" | "dato_invalido" | "descifrado_fallido";
  constructor(codigo: ErrorCifrado["codigo"], mensaje: string) {
    super(mensaje);
    this.codigo = codigo;
    this.name = "ErrorCifrado";
  }
}

export type LlaveMaestra = { version: number; llave: Buffer };

/** Lee MESA_LLAVE_MAESTRA (base64 de 32 bytes). Devuelve null (y el motivo) si falta o no sirve; el motivo nunca incluye el valor. */
export function leerLlaveMaestra(valor: string | undefined): { llave: LlaveMaestra | null; motivo: string | null } {
  const v = valor?.trim();
  if (!v) return { llave: null, motivo: "MESA_LLAVE_MAESTRA no está definida." };
  const b = Buffer.from(v, "base64");
  if (b.length !== 32 || b.toString("base64").replace(/=+$/, "") !== v.replace(/=+$/, "")) return { llave: null, motivo: "MESA_LLAVE_MAESTRA debe ser base64 de exactamente 32 bytes." };
  return { llave: { version: VERSION_LLAVE, llave: b }, motivo: null };
}

const aad = (version: number, id: string) => Buffer.from(`mesa:llave${version}:${id}`, "utf8");

export function cifrar(maestra: LlaveMaestra | null | undefined, id: string, claro: string | Buffer): string {
  if (!maestra) throw new ErrorCifrado("sin_llave_maestra", "Falta MESA_LLAVE_MAESTRA en el servidor: no se pueden guardar secretos.");
  const iv = randomBytes(IV_BYTES);
  const c = createCipheriv("aes-256-gcm", maestra.llave, iv, { authTagLength: TAG_BYTES });
  c.setAAD(aad(maestra.version, id));
  const ct = Buffer.concat([c.update(claro), c.final()]);
  return [String(maestra.version), iv.toString("base64url"), ct.toString("base64url"), c.getAuthTag().toString("base64url")].join(".");
}

export function descifrar(maestra: LlaveMaestra | null | undefined, id: string, guardado: string): Buffer {
  if (!maestra) throw new ErrorCifrado("sin_llave_maestra", "Falta MESA_LLAVE_MAESTRA en el servidor: no se pueden leer los secretos guardados.");
  const [v, iv, ct, tag, ...resto] = guardado.split(".");
  if (resto.length > 0 || !v || !iv || ct === undefined || !tag || Number(v) !== maestra.version) throw new ErrorCifrado("dato_invalido", "El secreto guardado no tiene el formato esperado.");
  const ivB = Buffer.from(iv, "base64url");
  const tagB = Buffer.from(tag, "base64url");
  if (ivB.length !== IV_BYTES || tagB.length !== TAG_BYTES) throw new ErrorCifrado("dato_invalido", "El secreto guardado no tiene el formato esperado.");
  try {
    const d = createDecipheriv("aes-256-gcm", maestra.llave, ivB, { authTagLength: TAG_BYTES });
    d.setAAD(aad(maestra.version, id));
    d.setAuthTag(tagB);
    return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]);
  } catch {
    throw new ErrorCifrado("descifrado_fallido", "No se pudo descifrar el secreto: la llave maestra cambió o el dato fue alterado.");
  }
}
