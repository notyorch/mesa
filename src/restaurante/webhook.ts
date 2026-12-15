// Webhook saliente opcional hacia un POS (#36): al cerrar una mesa, POST con el mismo JSON de GET /api/pos/v1/mesas/:id.
// Firma: HMAC-SHA256 hex de `${marcaDeTiempo}.${cuerpo}` con POS_WEBHOOK_SECRETO, en la cabecera X-Mesa-Firma (`sha256=<hex>`).
// shortcut: los reintentos viven en memoria; si el proceso se reinicia entre intentos, el aviso se pierde y el POS puede consultar GET /api/pos/v1/mesas.
import { createHmac } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { leerMesa } from "../db.ts";
import { mesaPos, VERSION_POS } from "./pos.ts";

export type ConfigWebhookPos = { url: string; secreto: string; esperasMs?: number[]; timeoutMs?: number; permitirHttpLocal?: boolean };

const ESPERAS_POR_OMISION = [1_000, 5_000, 30_000];

/** URL https (o http solo a localhost/127.0.0.1 cuando `permitirHttpLocal`, para pruebas). Devuelve null si no vale. */
export function urlWebhookValida(v: string, permitirHttpLocal = false): URL | null {
  try {
    const u = new URL(v);
    const local = u.hostname === "127.0.0.1" || u.hostname === "localhost";
    if (u.protocol === "https:" || (permitirHttpLocal && u.protocol === "http:" && local)) return u;
  } catch {
    // cae abajo
  }
  return null;
}

export const firmar = (secreto: string, marca: string, cuerpo: string) => `sha256=${createHmac("sha256", secreto).update(`${marca}.${cuerpo}`).digest("hex")}`;

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function crearNotificadorPos(db: DatabaseSync, cfg: ConfigWebhookPos, ahoraMs: () => number = Date.now) {
  const url = urlWebhookValida(cfg.url, cfg.permitirHttpLocal);
  if (!url) throw new Error("POS_WEBHOOK_URL debe ser una URL https.");
  const esperas = cfg.esperasMs ?? ESPERAS_POR_OMISION;

  /** Nunca lanza: devuelve true si el POS respondió 2xx. Quien llama no la espera. */
  return async function notificar(mesaId: string): Promise<boolean> {
    await Promise.resolve(); // que el cierre de la mesa termine primero
    const d = leerMesa(db, mesaId);
    if (!d) return false;
    const eventoId = `mesa_cerrada:${mesaId}:${d.mesa.cerradaEn ?? ""}`;
    const cuerpo = JSON.stringify({ version: VERSION_POS, evento: "mesa_cerrada", eventoId, mesa: mesaPos(db, d) });
    for (let intento = 0; intento <= esperas.length; intento++) {
      try {
        const marca = String(Math.floor(ahoraMs() / 1000));
        const r = await fetch(url, {
          method: "POST", redirect: "manual", signal: AbortSignal.timeout(cfg.timeoutMs ?? 10_000), body: cuerpo,
          headers: { "content-type": "application/json", "x-mesa-evento-id": eventoId, "x-mesa-marca-de-tiempo": marca, "x-mesa-firma": firmar(cfg.secreto, marca, cuerpo) },
        });
        if (r.status >= 200 && r.status < 300) return true;
        console.error(`Webhook al POS (${url.host}): respondió ${r.status} (intento ${intento + 1}).`);
      } catch (e) {
        console.error(`Webhook al POS (${url.host}): ${e instanceof Error ? e.message : "falló"} (intento ${intento + 1}).`);
      }
      if (intento < esperas.length) await dormir(esperas[intento]!);
    }
    return false;
  };
}
