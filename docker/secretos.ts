// Secretos y configuración de la imagen todo en uno (release 0.2.0). Sin dependencias; lo usan arranque.ts y herramientas.ts.
// Regla: las variables -e / --env-file siempre ganan; si falta un secreto se genera una vez y se guarda en /datos/secretos.env (600).
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export const CLAVES = ["PANEL_TOKEN", "RESTAURANTE_TOKEN", "MESA_LLAVE_MAESTRA"] as const;
export type Clave = (typeof CLAVES)[number];
/** La llave maestra cifra los secretos de la base: nunca se imprime. */
export const SECRETA: Clave = "MESA_LLAVE_MAESTRA";

export const RE_DOMINIO = /^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,}$/;
export const RE_CORREO = /^[^\s@"{}]+@[^\s@"{}]+\.[^\s@"{}]+$/;

export function leerArchivo(ruta: string): Record<string, string> {
  if (!existsSync(ruta)) return {};
  const r: Record<string, string> = {};
  for (const l of readFileSync(ruta, "utf8").split("\n")) {
    const m = /^([A-Z_][A-Z0-9_]*)=(.*)$/.exec(l.trim());
    if (m) r[m[1]!] = m[2]!;
  }
  return r;
}

// Tokens: 24 bytes aleatorios en base64url (32 caracteres). Llave maestra: 32 bytes en base64 estándar, como exige Mesa.
const generar = (clave: Clave) => clave === SECRETA ? randomBytes(32).toString("base64") : randomBytes(24).toString("base64url");

/** Valores efectivos: entorno > archivo > generado (y guardado). `nuevos` lista lo que se generó en esta llamada. */
export function resolverSecretos(env: NodeJS.ProcessEnv, ruta: string, aleatorio: (c: Clave) => string = generar) {
  const archivo = leerArchivo(ruta);
  const valores = {} as Record<Clave, string>;
  const nuevos: Clave[] = [];
  for (const c of CLAVES) {
    const delEntorno = (env[c] ?? "").trim();
    if (delEntorno) { valores[c] = delEntorno; continue; }
    if (archivo[c]) { valores[c] = archivo[c]; continue; }
    let v = aleatorio(c);
    while (Object.values(valores).includes(v)) v = aleatorio(c); // los tres secretos deben ser distintos
    valores[c] = v; archivo[c] = v; nuevos.push(c);
  }
  if (nuevos.length) {
    mkdirSync(dirname(ruta), { recursive: true });
    const cuerpo = "# Generado por Mesa la primera vez. Las variables -e / --env-file tienen prioridad sobre este archivo.\n"
      + Object.entries(archivo).map(([k, v]) => `${k}=${v}`).join("\n") + "\n";
    writeFileSync(ruta, cuerpo, { mode: 0o600 });
    chmodSync(ruta, 0o600);
  }
  return { valores, nuevos };
}

export type Config = { dominio: string; correo: string; interno: boolean; proxy: boolean; urlPublica: string };

/** Lee y valida la configuración de red. Lanza Error con un mensaje claro para el log. */
export function configuracion(env: NodeJS.ProcessEnv): Config {
  const dominio = (env.MESA_DOMINIO ?? "").trim();
  const correo = (env.MESA_CORREO ?? "").trim();
  if (dominio && !RE_DOMINIO.test(dominio)) throw new Error(`MESA_DOMINIO no es un dominio válido: ${dominio}`);
  if (correo && !RE_CORREO.test(correo)) throw new Error("MESA_CORREO no es un correo válido.");
  const urlPublica = (env.MESA_URL_PUBLICA ?? "").trim().replace(/\/+$/, "") || (dominio ? `https://${dominio}` : "");
  return { dominio, correo, interno: env.MESA_TLS_INTERNO === "1", proxy: (env.MESA_PROXY_INTERNO ?? "1") !== "0", urlPublica };
}

/** Caddyfile generado. Los valores ya pasaron las validaciones de arriba (sin espacios, llaves ni comillas). */
export function caddyfile(c: Config, puertoMesa: number): string {
  const global = ["admin off", c.dominio ? "" : "auto_https off", c.correo ? `email ${c.correo}` : ""].filter(Boolean);
  const sitio = c.dominio || "http://:80";
  const tls = c.dominio && c.interno ? "\ttls internal\n" : "";
  return `{\n${global.map((l) => `\t${l}`).join("\n")}\n}\n\n${sitio} {\n${tls}\tencode zstd gzip\n\t# El cuerpo de /webhooks/pey pasa intacto (la firma se calcula sobre los bytes exactos).\n\treverse_proxy 127.0.0.1:${puertoMesa}\n}\n`;
}
