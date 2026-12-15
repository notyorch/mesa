// Verificación opcional del certificado TLS que sirve Mesa (release 0.1.0). Sin dependencias: solo node:tls, node:https y node:crypto.
// Uso en el compose del instalador: `docker compose --profile verificar-tls run --rm verificar-tls`.
// Variables: MESA_DOMINIO (obligatoria), MESA_TLS_DESTINO (a dónde conectar; por omisión el dominio), MESA_TLS_PUERTO (443),
// MESA_TLS_CA (archivo PEM de una CA extra, p. ej. la interna de Caddy en pruebas locales), MESA_TLS_CADDY_DIR (carpeta de datos de Caddy
// montada en solo lectura; de ahí sale la huella del certificado que Caddy guardó), MESA_TLS_DIAS_AVISO (15),
// MESA_TLS_CADA_HORAS (si es > 0, repite la verificación cada N horas y escribe el resultado en el log).
// Salida: código 0 si no hay fallos (los avisos no fallan), 1 si algo falla, 2 si falta configuración.
import tls from "node:tls";
import https from "node:https";
import net from "node:net";
import { X509Certificate } from "node:crypto";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

export type Estado = "ok" | "aviso" | "fallo" | "omitido";
export type Comprobacion = { id: string; estado: Estado; detalle: string };
export type Opciones = {
  dominio: string;
  /** A dónde conectar; el nombre que se valida sigue siendo `dominio`. */
  destino?: string;
  puerto?: number;
  /** CA extra en PEM (se suma a las raíces incluidas en Node). */
  ca?: string;
  /** Carpeta de datos de Caddy (la que contiene `certificates/`). Sin ella, la comprobación de huella se omite. */
  dirCaddy?: string;
  diasAviso?: number;
  /** Reloj para las fechas; la cadena sí se valida con el reloj real. */
  ahora?: Date;
  tiempoMs?: number;
};

type Sesion = { autorizado: boolean; errorAutorizacion: string | null; protocolo: string | null; hoja: X509Certificate; emisor: string; ocsp: boolean };

const MS_DIA = 86_400_000;

const cas = (o: Opciones): string[] => (o.ca ? [...tls.rootCertificates, o.ca] : [...tls.rootCertificates]);

function conectar(o: Opciones, extra: { minVersion: tls.SecureVersion }): Promise<Sesion> {
  return new Promise((resolver, rechazar) => {
    const host = o.destino || o.dominio;
    let ocsp = false;
    const s = tls.connect({
      host, port: o.puerto ?? 443, minVersion: extra.minVersion, rejectUnauthorized: false, requestOCSP: true,
      servername: net.isIP(o.dominio) ? undefined : o.dominio,
      ca: cas(o),
    });
    s.setTimeout(o.tiempoMs ?? 10_000, () => s.destroy(new Error("tiempo de espera agotado")));
    s.once("error", rechazar);
    s.on("OCSPResponse", (r: Buffer | null) => { ocsp = !!r && r.length > 0; });
    s.once("secureConnect", () => {
      try {
        const par = s.getPeerCertificate(true);
        const err = s.authorizationError as unknown;
        resolver({
          autorizado: s.authorized, errorAutorizacion: err ? String((err as { code?: string }).code ?? err) : null,
          protocolo: s.getProtocol(), hoja: new X509Certificate(par.raw), emisor: String(par.issuer?.O ?? par.issuer?.CN ?? "?"), ocsp,
        });
      } catch (e) { rechazar(e); } finally { s.destroy(); }
    });
  });
}

function huellaDeCaddy(dirCaddy: string, dominio: string): { archivo: string; huella: string } | null {
  const raiz = join(dirCaddy, "certificates");
  if (!existsSync(raiz)) return null;
  for (const e of readdirSync(raiz, { recursive: true, withFileTypes: true })) {
    if (e.isFile() && e.name === `${dominio}.crt`) {
      const archivo = join(e.parentPath, e.name);
      return { archivo, huella: new X509Certificate(readFileSync(archivo)).fingerprint256 };
    }
  }
  return null;
}

function cabeceraHsts(o: Opciones): Promise<string | null> {
  return new Promise((resolver, rechazar) => {
    const req = https.request({
      host: o.destino || o.dominio, port: o.puerto ?? 443, path: "/salud", method: "GET", minVersion: "TLSv1.2",
      servername: net.isIP(o.dominio) ? undefined : o.dominio, headers: { host: o.dominio },
      ca: cas(o), timeout: o.tiempoMs ?? 10_000,
    }, (res) => { res.resume(); const h = res.headers["strict-transport-security"]; resolver(h ? String(h) : null); });
    req.on("timeout", () => req.destroy(new Error("tiempo de espera agotado")));
    req.on("error", rechazar);
    req.end();
  });
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function verificar(o: Opciones): Promise<Comprobacion[]> {
  const r: Comprobacion[] = [];
  const poner = (id: string, estado: Estado, detalle: string) => r.push({ id, estado, detalle });
  const ahora = o.ahora ?? new Date();
  const diasAviso = o.diasAviso ?? 15;

  let s: Sesion;
  try { s = await conectar(o, { minVersion: "TLSv1.2" }); } catch (e) {
    poner("conexion", "fallo", `No se pudo abrir una conexión TLS 1.2 o superior con ${o.destino || o.dominio}:${o.puerto ?? 443}: ${msg(e)}`);
    return r;
  }
  poner("conexion", "ok", `Conexión TLS abierta con ${o.destino || o.dominio}:${o.puerto ?? 443}.`);

  // 1. Cadena contra las raíces de confianza (las incluidas en Node, más MESA_TLS_CA si se dio). El nombre se juzga aparte.
  if (s.autorizado || s.errorAutorizacion === "ERR_TLS_CERT_ALTNAME_INVALID") poner("cadena", "ok", `Cadena completa válida, emitida por ${s.emisor}.`);
  else poner("cadena", "fallo", `La cadena no es de confianza (${s.errorAutorizacion ?? "error desconocido"}).`);

  // 2. Nombre (SAN)
  const coincide = net.isIP(o.dominio) ? s.hoja.checkIP(o.dominio) : s.hoja.checkHost(o.dominio);
  if (coincide) poner("nombre", "ok", `El certificado cubre ${o.dominio} (SAN: ${s.hoja.subjectAltName ?? "sin SAN"}).`);
  else poner("nombre", "fallo", `El certificado NO cubre ${o.dominio} (SAN: ${s.hoja.subjectAltName ?? "sin SAN"}).`);

  // 3. Fechas
  const desde = new Date(s.hoja.validFrom), hasta = new Date(s.hoja.validTo);
  const dias = Math.floor((hasta.getTime() - ahora.getTime()) / MS_DIA);
  if (ahora < desde) poner("fechas", "fallo", `El certificado empieza a valer el ${desde.toISOString()}.`);
  else if (ahora > hasta) poner("fechas", "fallo", `El certificado venció el ${hasta.toISOString()}.`);
  else if (dias < diasAviso) poner("fechas", "aviso", `Vence en ${dias} días (${hasta.toISOString()}); Caddy lo renueva solo, revisa que pueda hacerlo.`);
  else poner("fechas", "ok", `Vigente; vence en ${dias} días (${hasta.toISOString()}).`);

  // 4. Protocolo
  poner("protocolo", "ok", `Se negoció ${s.protocolo}; el mínimo exigido es TLSv1.2.`);
  try { const t13 = await conectar(o, { minVersion: "TLSv1.3" }); poner("tls13", "ok", `El servidor negocia ${t13.protocolo}.`); }
  catch (e) { poner("tls13", "aviso", `El servidor no negoció TLS 1.3 (${msg(e)}).`); }

  // 5. Integridad: huella del certificado servido contra el que Caddy guardó en su volumen
  const servida = s.hoja.fingerprint256;
  if (!o.dirCaddy) poner("huella", "omitido", "Sin carpeta de datos de Caddy (MESA_TLS_CADDY_DIR): no se compara la huella.");
  else {
    try {
      const g = huellaDeCaddy(o.dirCaddy, o.dominio);
      if (!g) poner("huella", "omitido", `Caddy no tiene guardado un certificado de ${o.dominio} en ${o.dirCaddy}/certificates (¿aún no lo obtiene?).`);
      else if (g.huella === servida) poner("huella", "ok", `La huella SHA-256 servida coincide con la que Caddy guardó (${servida}).`);
      else poner("huella", "fallo", `La huella SHA-256 servida (${servida}) NO coincide con la guardada por Caddy (${g.huella}). Puede haber un intermediario o un proxy que cambia el certificado, o una renovación en curso: repite la prueba en unos minutos.`);
    } catch (e) { poner("huella", "fallo", `No se pudo leer el certificado guardado por Caddy: ${msg(e)}`); }
  }

  // 6. OCSP (opcional: nunca falla)
  poner("ocsp", s.ocsp ? "ok" : "omitido", s.ocsp ? "El servidor entregó una respuesta OCSP grapada." : "El servidor no grapó una respuesta OCSP (es opcional; Let's Encrypt ya no la ofrece).");

  // 7. HSTS
  try {
    const h = await cabeceraHsts(o);
    const edad = h ? /max-age=(\d+)/i.exec(h)?.[1] : undefined;
    if (edad && Number(edad) > 0) poner("hsts", "ok", `Strict-Transport-Security: ${h}`);
    else poner("hsts", "fallo", h ? `HSTS sin max-age válido: ${h}` : "Falta la cabecera Strict-Transport-Security (revisa TRUST_PROXY=1 y que el proxy envíe X-Forwarded-Proto).");
  } catch (e) { poner("hsts", "fallo", `No se pudo pedir /salud por https: ${msg(e)}`); }
  return r;
}

const ROTULO: Record<Estado, string> = { ok: "OK    ", aviso: "AVISO ", fallo: "FALLO ", omitido: "OMITIDO" };

export function formatear(res: Comprobacion[], dominio: string): string {
  const fallos = res.filter((c) => c.estado === "fallo").length, avisos = res.filter((c) => c.estado === "aviso").length;
  const cuerpo = res.map((c) => `  [${ROTULO[c.estado]}] ${c.id}: ${c.detalle}`).join("\n");
  return `Verificación TLS de ${dominio}\n${cuerpo}\nResultado: ${fallos ? `FALLÓ (${fallos} fallo${fallos > 1 ? "s" : ""})` : avisos ? `correcto con ${avisos} aviso${avisos > 1 ? "s" : ""}` : "correcto"}`;
}

export const hayFallos = (res: Comprobacion[]) => res.some((c) => c.estado === "fallo");

function opcionesDeEntorno(env: NodeJS.ProcessEnv): Opciones | null {
  const dominio = (env.MESA_DOMINIO ?? "").trim();
  if (!dominio) return null;
  return {
    dominio, destino: env.MESA_TLS_DESTINO || undefined, puerto: Number(env.MESA_TLS_PUERTO) || 443,
    ca: env.MESA_TLS_CA ? readFileSync(env.MESA_TLS_CA, "utf8") : undefined,
    dirCaddy: env.MESA_TLS_CADDY_DIR || undefined, diasAviso: Number(env.MESA_TLS_DIAS_AVISO) || 15,
  };
}

async function principal(): Promise<number> {
  let o: Opciones | null;
  try { o = opcionesDeEntorno(process.env); } catch (e) { console.error(`verificar-tls: ${msg(e)}`); return 2; }
  if (!o) { console.error("verificar-tls: define MESA_DOMINIO (el dominio público de Mesa). Sin dominio no hay certificado que verificar."); return 2; }
  const horas = Number(process.env.MESA_TLS_CADA_HORAS) || 0;
  if (horas <= 0) { const res = await verificar(o); console.log(formatear(res, o.dominio)); return hayFallos(res) ? 1 : 0; }
  process.once("SIGTERM", () => process.exit(0));
  console.log(`verificar-tls: modo periódico, cada ${horas} h, para ${o.dominio}.`);
  for (;;) {
    const res = await verificar(o);
    console.log(`[${new Date().toISOString()}] ${formatear(res, o.dominio)}`);
    await new Promise((ok) => setTimeout(ok, horas * 3_600_000));
  }
}

if (import.meta.main) process.exit(await principal());
