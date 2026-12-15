// Aviso saliente al POS (#36, #44): al cerrar una mesa, POST con el evento `mesa.cerrada` del contrato `mesa.pos.v1` (docs/contrato-pos.md).
// - La API key del POS va en `Authorization: Bearer`, nunca en el cuerpo (el cuerpo termina en logs del POS y de proxies).
// - Autenticación: firma ML-DSA-65 de `id.timestamp.cuerpo` en `Mesa-Firma`. HMAC-SHA256 (`X-Mesa-Firma`) solo si el restaurante guardó un secreto HMAC, por compatibilidad.
// - Tránsito: https con TLS 1.3 como mínimo y el grupo híbrido X25519MLKEM768 preferido (cae a X25519 si el POS no lo soporta). Se reporta el grupo negociado.
// shortcut: los reintentos viven en memoria; si el proceso se reinicia entre intentos, el aviso se pierde y el POS puede consultar GET /api/pos/v1/mesas.
// SSRF (docs/seguridad.md §3): una IP literal interna se rechaza al guardar la URL; un nombre se resuelve al conectar y se rechaza si ALGUNA de sus
// direcciones es interna (servicio de metadatos de la nube, loopback, privadas, CGNAT…), y la conexión usa justo la dirección validada (sin DNS rebinding).
// Es la misma lista que la descarga del favicon (`ipBloqueada`). No se siguen redirecciones. Aun así conviene un firewall de salida (docs/seguridad.md).
import { createHmac } from "node:crypto";
import { request as pedirHttp } from "node:http";
import { Agent, request as pedirHttps } from "node:https";
import { lookup as dnsLookup } from "node:dns";
import { isIP } from "node:net";
import type { TLSSocket } from "node:tls";
import type { DatabaseSync } from "node:sqlite";
import type { LlaveMaestra } from "../seguridad/cifrado.ts";
import { firmarMensaje, mensajeAviso } from "../seguridad/firmas.ts";
import { eventoMesaCerrada, opcionesDe, type EventoMesaCerrada, type OpcionesContrato } from "./contrato.ts";
import { leerConfigPos, llaveMesa, secretosPos } from "./posConfig.ts";
import { leerMesa } from "../db.ts";
import { ipBloqueada } from "../marca/favicon.ts";

export const GRUPOS_TLS = "X25519MLKEM768:X25519";

/** Respaldo por variables de entorno (POS_WEBHOOK_URL y POS_WEBHOOK_SECRETO): vale solo si el panel no guardó configuración. */
export type ConfigWebhookPos = { url: string; secreto: string; apiKey?: string; esperasMs?: number[]; timeoutMs?: number; permitirHttpLocal?: boolean };
/** Solo para pruebas: CA propia del servidor falso, http a localhost, esperas y timeout cortos. */
export type OpcionesEnvio = { ca?: string; esperasMs?: number[]; timeoutMs?: number; permitirHttpLocal?: boolean };

const ESPERAS_POR_OMISION = [1_000, 5_000, 30_000];

function esInterna(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".internal") || h.endsWith(".local") || h.endsWith(".localdomain")) return true;
  return isIP(h) !== 0 && ipBloqueada(h);
}

/** `lookup` de la conexión saliente: resuelve, rechaza si alguna dirección es interna y conecta a la primera, ya validada. */
export function lookupSeguro(host: string, opciones: { all?: boolean }, cb: (...a: unknown[]) => void): void {
  dnsLookup(host, { all: true }, (err, dirs) => {
    if (err) return cb(err);
    if (dirs.length === 0 || dirs.some((d) => ipBloqueada(d.address))) return cb(Object.assign(new Error("destino no permitido: resuelve a una dirección interna"), { code: "EDESTINO" }));
    const d = dirs[0]!;
    return opciones?.all ? cb(null, [{ address: d.address, family: d.family }]) : cb(null, d.address, d.family);
  });
}

/** localhost, loopback o una IP privada literal (10/8, 172.16/12, 192.168/16). No incluye el servicio de metadatos (169.254/16) ni nombres. */
function redLocal(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (h === "localhost" || h === "::1" || /^127(\.\d{1,3}){3}$/.test(h)) return true;
  return /^(10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2})$/.test(h);
}

/**
 * Lee POS_PERMITIR_RED_LOCAL (solo "1" lo activa). Es una opción de desarrollo: permite que el aviso al POS vaya a loopback o a la red privada,
 * con http o https. Con NODE_ENV=production se ignora y se devuelve el aviso para escribirlo al arrancar.
 */
export function redLocalDeEntorno(env: Record<string, string | undefined>): { permitida: boolean; aviso: string | null } {
  if (env.POS_PERMITIR_RED_LOCAL !== "1") return { permitida: false, aviso: null };
  if (env.NODE_ENV === "production") return { permitida: false, aviso: "POS_PERMITIR_RED_LOCAL se ignora con NODE_ENV=production: el aviso al POS sigue rechazando direcciones internas." };
  return { permitida: true, aviso: "POS_PERMITIR_RED_LOCAL=1: el aviso al POS acepta receptores en loopback y red privada. Solo para desarrollo; no lo uses en producción." };
}

/** URL https (o http solo a la red local cuando `permitirHttpLocal`, para pruebas). Sin permitirHttpLocal tampoco se aceptan IP internas. Null si no vale. */
export function urlWebhookValida(v: string, permitirHttpLocal = false): URL | null {
  try {
    const u = new URL(v);
    const local = redLocal(u.hostname);
    if (u.username || u.password) return null; // credenciales en la URL terminan en logs
    if (permitirHttpLocal && (u.protocol === "https:" || (u.protocol === "http:" && local))) return u;
    if (u.protocol === "https:" && !esInterna(u.hostname)) return u;
  } catch {
    // cae abajo
  }
  return null;
}

/** HMAC-SHA256 hex de `${marca}.${cuerpo}`: solo compatibilidad con un POS que no verifica ML-DSA. */
export const firmar = (secreto: string, marca: string, cuerpo: string) => `sha256=${createHmac("sha256", secreto).update(`${marca}.${cuerpo}`).digest("hex")}`;

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type ResultadoEnvio = {
  ok: boolean; status: number | null; ms: number;
  tls: { protocolo: string | null; grupo: string | null } | null;
  error: string | null;
};

type Destino = { url: URL; apiKey: string | null; hmac: string | null; llave: { id: string; privadaPem: string } | null; opciones: OpcionesEnvio };

/** Un intento. Nunca lanza. La API key y la firma solo viajan en cabeceras. */
export function enviarEvento(dest: Destino, evento: EventoMesaCerrada, ahoraMs: number): Promise<ResultadoEnvio> {
  const cuerpo = JSON.stringify(evento);
  const marca = String(Math.floor(ahoraMs / 1000));
  const cab: Record<string, string> = {
    "content-type": "application/json", "content-length": String(Buffer.byteLength(cuerpo)), "user-agent": "Mesa-POS/1",
    "mesa-evento-id": evento.id, "mesa-timestamp": marca,
  };
  if (dest.apiKey) cab.authorization = `Bearer ${dest.apiKey}`;
  if (dest.llave) {
    cab["mesa-firma"] = firmarMensaje(dest.llave.privadaPem, mensajeAviso(evento.id, marca, cuerpo));
    cab["mesa-llave"] = dest.llave.id;
    cab["mesa-algoritmo"] = "ML-DSA-65";
  }
  if (dest.hmac) cab["x-mesa-firma"] = firmar(dest.hmac, marca, cuerpo);

  const inicio = performance.now();
  const https = dest.url.protocol === "https:";
  return new Promise((resolver) => {
    let tls: ResultadoEnvio["tls"] = null;
    const fin = (r: Omit<ResultadoEnvio, "ms" | "tls">) => resolver({ ...r, ms: Math.round(performance.now() - inicio), tls });
    const agente = https ? new Agent({ ecdhCurve: GRUPOS_TLS, minVersion: "TLSv1.3", ...(dest.opciones.ca && { ca: dest.opciones.ca }), ...(!dest.opciones.permitirHttpLocal && { lookup: lookupSeguro as never }) }) : undefined;
    const req = (https ? pedirHttps : pedirHttp)(dest.url, { method: "POST", headers: cab, agent: agente, timeout: dest.opciones.timeoutMs ?? 10_000 }, (res) => {
      res.resume(); // no seguimos redirecciones ni leemos la respuesta
      res.on("end", () => { agente?.destroy(); fin({ ok: (res.statusCode ?? 0) >= 200 && (res.statusCode ?? 0) < 300, status: res.statusCode ?? null, error: null }); });
    });
    req.on("socket", (s) => {
      if (!https) return;
      const conectado = () => {
        const t = s as TLSSocket;
        tls = { protocolo: t.getProtocol(), grupo: (t.getEphemeralKeyInfo() as { name?: string }).name ?? null };
      };
      s.once("secureConnect", conectado); // agente nuevo por envío: el socket siempre es nuevo (no se consulta antes del apretón de manos)
    });
    req.on("timeout", () => req.destroy(new Error("tiempo de espera agotado")));
    req.on("error", (e) => { agente?.destroy(); fin({ ok: false, status: null, error: e.message.replace(/[\r\n]+/g, " ").slice(0, 200) }); });
    req.end(cuerpo);
  });
}

export type DepsNotificador = {
  maestra: LlaveMaestra | null;
  /** Respaldo por entorno. */
  entorno?: ConfigWebhookPos;
  opciones?: OpcionesEnvio;
  ahoraMs: () => number;
};

/** Destino vigente: lo guardado en el panel manda; sin configuración guardada vale el entorno. Null = apagado. */
export function destinoPos(db: DatabaseSync, d: DepsNotificador, ignorarActivo = false): { destino: Destino; contrato: OpcionesContrato } | null {
  const cfg = leerConfigPos(db);
  const ahora = new Date(d.ahoraMs()).toISOString();
  const opciones: OpcionesEnvio = { ...d.opciones, ...(d.entorno && !cfg && { esperasMs: d.entorno.esperasMs, timeoutMs: d.entorno.timeoutMs, permitirHttpLocal: d.entorno.permitirHttpLocal }) };
  if (cfg) {
    if (!cfg.url || (!cfg.activo && !ignorarActivo)) return null;
    const url = urlWebhookValida(cfg.url, opciones.permitirHttpLocal);
    if (!url) return null;
    const s = secretosPos(db, d.maestra);
    const k = llaveMesa(db, d.maestra, ahora);
    if (!k && !s.hmac) return null; // sin llave maestra no hay firma: un aviso sin autenticar no se manda
    return { destino: { url, apiKey: s.apiKey, hmac: s.hmac, llave: k ? { id: k.id, privadaPem: k.privadaPem } : null, opciones }, contrato: opcionesDe(cfg) };
  }
  if (!d.entorno) return null;
  const url = urlWebhookValida(d.entorno.url, opciones.permitirHttpLocal);
  if (!url) return null;
  const k = llaveMesa(db, d.maestra, ahora);
  return { destino: { url, apiKey: d.entorno.apiKey ?? null, hmac: d.entorno.secreto, llave: k ? { id: k.id, privadaPem: k.privadaPem } : null, opciones }, contrato: opcionesDe(null) };
}

export function crearNotificadorPos(db: DatabaseSync, d: DepsNotificador) {
  if (d.entorno && !urlWebhookValida(d.entorno.url, d.entorno.permitirHttpLocal)) throw new Error("POS_WEBHOOK_URL debe ser una URL https.");

  /** Nunca lanza: devuelve true si el POS respondió 2xx. Quien llama no la espera. */
  return async function notificar(mesaId: string): Promise<boolean> {
    await Promise.resolve(); // que el cierre de la mesa termine primero
    try {
      return await avisar(mesaId);
    } catch (e) {
      console.error(`Aviso al POS: ${e instanceof Error ? e.message : "falló"}.`); // nunca debe tumbar el servidor ni el cierre
      return false;
    }
  };

  async function avisar(mesaId: string): Promise<boolean> {
    const v = destinoPos(db, d);
    if (!v) return false;
    const mesa = leerMesa(db, mesaId);
    if (!mesa) return false;
    const evento = eventoMesaCerrada(db, mesa, v.contrato);
    const esperas = v.destino.opciones.esperasMs ?? ESPERAS_POR_OMISION;
    for (let intento = 0; intento <= esperas.length; intento++) {
      const r = await enviarEvento(v.destino, evento, d.ahoraMs());
      if (r.ok) return true;
      console.error(`Aviso al POS (${v.destino.url.host}): ${r.status !== null ? `respondió ${r.status}` : r.error ?? "falló"} (intento ${intento + 1}).`);
      if (intento < esperas.length) await dormir(esperas[intento]!);
    }
    return false;
  }
}
