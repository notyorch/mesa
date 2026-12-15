// Receptor de webhooks de Pey (#9). Firma: Standard Webhooks (docs/pey.md §6; https://www.standardwebhooks.com/).
// Contenido firmado = `${webhook-id}.${webhook-timestamp}.${cuerpo crudo}`, HMAC-SHA256 con el secreto,
// en base64, en `webhook-signature` como "v1,<firma>" (varias separadas por espacio).
// Nunca se registra el cuerpo ni el secreto en logs.

import { createHmac, timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Servicio } from "../api/servicio.ts";
import { mxnACentavos } from "./cliente.ts";

/** Llave de idempotencia de un pago: `tx:<transactionId>` (docs/pey.md §8c); sin transactionId, el `webhook-id`. */
export const claveDePago = (transactionId: unknown, respaldo: string): string =>
  typeof transactionId === "string" && transactionId ? `tx:${transactionId.slice(0, 80)}` : respaldo;

export const TOLERANCIA_SEG = 5 * 60;

/** Secreto de Standard Webhooks: "whsec_<base64>". Sin prefijo se decodifica igual como base64 (como el SDK de JS). */
function claveDe(secreto: string): Buffer {
  return Buffer.from(secreto.startsWith("whsec_") ? secreto.slice(6) : secreto, "base64");
}

export function firmarWebhook(secreto: string, id: string, timestampSeg: number, cuerpo: string | Buffer): string {
  const h = createHmac("sha256", claveDe(secreto)).update(`${id}.${timestampSeg}.`).update(cuerpo).digest("base64");
  return `v1,${h}`;
}

export function verificarFirma(p: {
  secreto: string;
  id: string | undefined;
  timestamp: string | undefined;
  firma: string | undefined;
  cuerpo: Buffer;
  ahoraSeg: number;
  toleranciaSeg?: number;
}): boolean {
  if (!p.id || !p.timestamp || !p.firma) return false;
  if (!/^\d{1,12}$/.test(p.timestamp)) return false;
  const ts = Number(p.timestamp);
  if (Math.abs(p.ahoraSeg - ts) > (p.toleranciaSeg ?? TOLERANCIA_SEG)) return false;
  const esperada = Buffer.from(firmarWebhook(p.secreto, p.id, ts, p.cuerpo).slice(3), "base64");
  for (const parte of p.firma.split(" ")) {
    const [version, valor] = parte.split(",");
    if (version !== "v1" || !valor) continue;
    const recibida = Buffer.from(valor, "base64");
    if (recibida.length === esperada.length && timingSafeEqual(recibida, esperada)) return true;
  }
  return false;
}

type Evento = {
  type?: unknown;
  amount?: unknown;
  transactionId?: unknown;
  codiQrId?: unknown;
  metadata?: { externalMetadata?: { cobroId?: unknown } } | null;
};

const EVENTOS_DE_PAGO = new Set(["codi.qr.payment_received", "codi.pn.payment_received"]);
// `payment_link.status_updated`: Mesa no crea links de pago (docs/pey.md §8a), se acusa recibo y se ignora.
const EVENTOS_CONOCIDOS = new Set([...EVENTOS_DE_PAGO, "payment_link.status_updated"]);

export type OpcionesWebhook = {
  /** PEY_WEBHOOK_SECRET. Sin él la ruta responde 503. */
  secreto: string | undefined;
  /** Respaldo si el payload no trae `metadata.externalMetadata.cobroId`: busca por `codiQrId` (= `cobros.pey_id`). */
  buscarPorPeyId?: (peyId: string) => string | null;
  reloj?: () => Date;
  log?: (m: string) => void;
};

export function rutaWebhookPey(op: OpcionesWebhook) {
  const log = op.log ?? ((m: string) => console.log(m));
  const reloj = op.reloj ?? (() => new Date());
  return (app: FastifyInstance, servicio: Servicio) => {
    // Parser de cuerpo CRUDO: la firma se verifica sobre los bytes exactos, no sobre el JSON parseado.
    app.removeAllContentTypeParsers();
    app.addContentTypeParser("*", { parseAs: "buffer", bodyLimit: 256 * 1024 }, (_req, body, done) => done(null, body));

    app.post("/webhooks/pey", async (req, res) => {
      if (!op.secreto) return res.code(503).send({ error: "Webhook sin configurar.", codigo: "webhook_sin_secreto" });
      const h = req.headers;
      const un = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
      const id = un(h["webhook-id"]);
      const cuerpo = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const valida = verificarFirma({
        secreto: op.secreto,
        id,
        timestamp: un(h["webhook-timestamp"]),
        firma: un(h["webhook-signature"]),
        cuerpo,
        ahoraSeg: Math.floor(reloj().getTime() / 1000),
      });
      if (!valida) {
        log(`Webhook de Pey rechazado: firma inválida o fuera de tiempo (webhook-id ${String(id).slice(0, 80)}).`);
        return res.code(401).send({ error: "Firma inválida.", codigo: "firma_invalida" });
      }

      let ev: Evento;
      try {
        ev = JSON.parse(cuerpo.toString("utf8")) as Evento;
        if (ev === null || typeof ev !== "object") throw new Error("no es objeto");
      } catch {
        return res.code(400).send({ error: "Cuerpo inválido.", codigo: "peticion_invalida" });
      }
      const tipo = typeof ev.type === "string" ? ev.type : "";
      if (!EVENTOS_DE_PAGO.has(tipo)) {
        log(`Webhook de Pey ${id}: evento ${EVENTOS_CONOCIDOS.has(tipo) ? "conocido" : "desconocido"} "${tipo.slice(0, 60)}" ignorado.`);
        return res.code(200).send({ ok: true, resultado: "ignorado" });
      }

      const externo = ev.metadata?.externalMetadata?.cobroId;
      const porMetadata = typeof externo === "string" && externo ? externo : null;
      const porPeyId = !porMetadata && typeof ev.codiQrId === "string" ? (op.buscarPorPeyId?.(ev.codiQrId) ?? null) : null;
      const cobroId = porMetadata ?? porPeyId;
      if (!cobroId) {
        log(`Webhook de Pey ${id}: no se pudo ubicar el cobro (sin cobroId en metadata ni codiQrId conocido). Revisar a mano.`);
        return res.code(200).send({ ok: true, resultado: "no_encontrado" });
      }
      if (typeof ev.amount !== "number" || !Number.isFinite(ev.amount) || ev.amount <= 0) {
        log(`Webhook de Pey ${id}: pago sin monto válido para el cobro ${cobroId}; no se registró. Revisar a mano.`);
        return res.code(200).send({ ok: true, resultado: "sin_monto" });
      }

      // Misma llave que la conciliación por consulta (src/pey/conciliacion.ts): el pago se aplica una sola vez venga por donde venga.
      const r = servicio.registrarPago(cobroId, claveDePago(ev.transactionId, id!), { montoCentavos: mxnACentavos(ev.amount) });
      // Un pago que no cuadra no cierra la mesa: queda para revisión del mesero/Jorge. Se responde 2xx igual (Pey no documenta reintentos).
      log(`Webhook de Pey ${id}: ${tipo} cobro ${cobroId} → ${r.resultado}${r.mesaCerrada ? " (mesa cerrada)" : ""}.`);
      return res.code(200).send({ ok: true, resultado: r.resultado, mesaCerrada: r.mesaCerrada });
    });
  };
}
