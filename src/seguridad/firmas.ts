// Firmas ML-DSA-65 (FIPS 204) con node:crypto (OpenSSL 3.5+, Node 24). Autentican los avisos de Mesa al POS y, opcionalmente, las peticiones del POS a Mesa.
// Se firma `id.timestamp.cuerpo` (aviso) o `timestamp.MÉTODO.ruta.sha256(cuerpo)` (entrada). Sin hash previo: ML-DSA firma el mensaje completo (`crypto.sign(null, …)`).
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify, type KeyObject } from "node:crypto";

export const ALGORITMO = "ml-dsa-65";
export const VENTANA_SEG = 300;

export function generarParDeLlaves(): { publicaPem: string; privadaPem: string } {
  const { publicKey, privateKey } = generateKeyPairSync(ALGORITMO);
  return { publicaPem: publicKey.export({ type: "spki", format: "pem" }) as string, privadaPem: privateKey.export({ type: "pkcs8", format: "pem" }) as string };
}

/** Huella de una llave pública: SHA-256 (hex) del DER SPKI. */
export const huella = (publica: KeyObject | string) =>
  createHash("sha256").update((typeof publica === "string" ? createPublicKey(publica) : publica).export({ type: "spki", format: "der" })).digest("hex");

/** Importa una llave pública PEM y comprueba que sea ML-DSA-65. Devuelve null si no lo es. */
export function importarPublica(pem: string): KeyObject | null {
  try {
    if (!/^\s*-----BEGIN PUBLIC KEY-----/.test(pem)) return null; // createPublicKey también acepta una llave privada y deriva su pública: aquí no
    const k = createPublicKey(pem);
    return k.asymmetricKeyType === ALGORITMO ? k : null;
  } catch {
    return null;
  }
}

export const firmarMensaje = (privada: string | KeyObject, mensaje: string | Buffer) =>
  sign(null, Buffer.from(mensaje), typeof privada === "string" ? createPrivateKey(privada) : privada).toString("base64");

export function verificarMensaje(publica: KeyObject, mensaje: string | Buffer, firmaBase64: string): boolean {
  try {
    return verify(null, Buffer.from(mensaje), publica, Buffer.from(firmaBase64, "base64"));
  } catch {
    return false;
  }
}

/** Cadena que firma Mesa en cada aviso. */
export const mensajeAviso = (id: string, timestamp: string, cuerpo: string) => `${id}.${timestamp}.${cuerpo}`;
/** Cadena que firma el POS al llamar a Mesa. `ruta` incluye la query tal como se envió. */
export const mensajeEntrada = (timestamp: string, metodo: string, ruta: string, cuerpo: string) =>
  `${timestamp}.${metodo.toUpperCase()}.${ruta}.${createHash("sha256").update(cuerpo).digest("hex")}`;
