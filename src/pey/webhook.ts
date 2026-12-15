// Receptor de webhooks de Pey (#9). Firma: Standard Webhooks (docs/pey.md §6; https://www.standardwebhooks.com/).
// Contenido firmado = `${webhook-id}.${webhook-timestamp}.${cuerpo crudo}`, HMAC-SHA256 con el secreto,
// en base64, en `webhook-signature` como "v1,<firma>" (varias separadas por espacio).
// Nunca se registra el cuerpo ni el secreto en logs.

import { createHmac, timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { Servicio } from "../api/servicio.ts";
import { mxnACentavos, leerTransaccionesEnlace, texto } from "./cliente.ts";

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
  metadata?: { externalMetadata?: { cobroId?: unknown }; trackingKey?: unknown; bankCode?: unknown } | null;
  datePaid?: unknown;
  // payment_link.status_updated (D:pl-wh): sin `amount` ni `metadata` de primer nivel; todo viene en `transactions[]`.
  paymentLinkId?: unknown;
  status?: unknown;
  clientReferenceId?: unknown;
  transactions?: unknown;
};

const EVENTOS_DE_PAGO = new Set(["codi.qr.payment_received", "codi.pn.payment_received"]);
// `payment_link.status_updated`: solo `status` PAID registra pagos (PROCESSING y PARTIAL se acusan y se ignoran).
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

    /** Link de pago: cada transacción pagada se aplica con `tx:<transactionId>`, la misma llave que la consulta. */
    function aplicarLink(ev: Evento, id: string, res: FastifyReply) {
      if (ev.status !== "PAID") {
        log(`Webhook de Pey ${id}: link de pago en estado "${String(ev.status).slice(0, 20)}"; no se registra pago.`);
        return res.code(200).send({ ok: true, resultado: "ignorado" });
      }
      const peyId = typeof ev.paymentLinkId === "string" ? ev.paymentLinkId : null;
      const referencia = typeof ev.clientReferenceId === "string" && ev.clientReferenceId ? ev.clientReferenceId : null;
      const txs = leerTransaccionesEnlace(ev.transactions);
      if (txs.length === 0) {
        log(`Webhook de Pey ${id}: link PAID sin transacciones legibles. Revisar a mano.`);
        return res.code(200).send({ ok: true, resultado: "sin_monto" });
      }
      const resultados: string[] = [];
      let cerrada = false;
      for (const t of txs) {
        // Orden: metadata de la transacción (cobroId que mandó Mesa) → link guardado en `cobros.pey_id` → clientReferenceId (= cobroId).
        const porPeyId = peyId && op.buscarPorPeyId ? op.buscarPorPeyId(peyId) : null;
        const cobroId = t.cobroId ?? porPeyId ?? referencia;
        if (!cobroId) {
          log(`Webhook de Pey ${id}: link PAID sin cobro ubicable (metadata, paymentLinkId ni clientReferenceId). Revisar a mano.`);
          resultados.push("no_encontrado");
          continue;
        }
        if (t.montoCentavos === null || t.montoCentavos <= 0) {
          log(`Webhook de Pey ${id}: transacción sin monto válido para el cobro ${cobroId}; no se registró. Revisar a mano.`);
          resultados.push("sin_monto");
          continue;
        }
        const r = servicio.registrarPago(cobroId, claveDePago(t.id, `${id}:${t.id}`), { montoCentavos: t.montoCentavos, comisionCentavos: t.comisionCentavos, pago: { transaccionId: t.id, rastreo: t.rastreo, banco: t.banco, pagadoEnSeg: t.pagadoEn, metodo: t.metodo } });
        log(`Webhook de Pey ${id}: payment_link.status_updated cobro ${cobroId} → ${r.resultado}${r.mesaCerrada ? " (mesa cerrada)" : ""}.`);
        resultados.push(r.resultado);
        cerrada ||= r.mesaCerrada;
      }
      return res.code(200).send({ ok: true, resultado: resultados.length === 1 ? resultados[0] : resultados.join(","), mesaCerrada: cerrada });
    }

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
      if (tipo === "payment_link.status_updated") return aplicarLink(ev, String(id), res);
      if (!EVENTOS_DE_PAGO.has(tipo)) {
        log(`Webhook de Pey ${id}: evento ${EVENTOS_CONOCIDOS.has(tipo) ? "conocido" : "desconocido"} "${tipo.slice(0, 60)}" ignorado.`);
        return res.code(200).send({ ok: true, resultado: "ignorado" });
      }

      const externo = ev.metadata?.externalMetadata?.cobroId;
      const porMetadata = typeof externo === "string" && externo ? externo : null;
      // Respaldo: `codiQrId` (QR) o `transactionId` (push: es el `peyId` que guardó Mesa, docs/pey.md §6).
      const idPey = typeof ev.codiQrId === "string" ? ev.codiQrId : tipo === "codi.pn.payment_received" && typeof ev.transactionId === "string" ? ev.transactionId : null;
      const porPeyId = !porMetadata && idPey ? (op.buscarPorPeyId?.(idPey) ?? null) : null;
      const cobroId = porMetadata ?? porPeyId;
      if (!cobroId) {
        log(`Webhook de Pey ${id}: no se pudo ubicar el cobro (sin cobroId en metadata ni codiQrId/transactionId conocido). Revisar a mano.`);
        return res.code(200).send({ ok: true, resultado: "no_encontrado" });
      }
      if (typeof ev.amount !== "number" || !Number.isFinite(ev.amount) || ev.amount <= 0) {
        log(`Webhook de Pey ${id}: pago sin monto válido para el cobro ${cobroId}; no se registró. Revisar a mano.`);
        return res.code(200).send({ ok: true, resultado: "sin_monto" });
      }

      // Misma llave que la conciliación por consulta (src/pey/conciliacion.ts): el pago se aplica una sola vez venga por donde venga.
      const r = servicio.registrarPago(cobroId, claveDePago(ev.transactionId, id!), {
        montoCentavos: mxnACentavos(ev.amount),
        // Datos para el recibo: `metadata.trackingKey` y `bankCode` (docs/pey.md §6). No se guarda `clabe`.
        pago: { transaccionId: texto(ev.transactionId), rastreo: texto(ev.metadata?.trackingKey), banco: texto(ev.metadata?.bankCode), pagadoEnSeg: typeof ev.datePaid === "number" ? ev.datePaid : null, metodo: tipo.startsWith("codi.") ? "CODI" : null },
      });
      // Un pago que no cuadra no cierra la mesa: queda para revisión del mesero/Jorge. Se responde 2xx igual (Pey no documenta reintentos).
      log(`Webhook de Pey ${id}: ${tipo} cobro ${cobroId} → ${r.resultado}${r.mesaCerrada ? " (mesa cerrada)" : ""}.`);
      return res.code(200).send({ ok: true, resultado: r.resultado, mesaCerrada: r.mesaCerrada });
    });
  };
}
