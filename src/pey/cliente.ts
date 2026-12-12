// Cliente REAL del API de Pey (https://api.pey.mx). Todo sale de docs/pey.md (OA = docs/pey-openapi.json).
// Usa QR CoDi (`POST /codi/qr`): es el único medio que no necesita el celular del comensal (docs/pey.md §8a).
// La credencial viene solo del entorno y nunca se escribe en errores ni logs.

import type { CobroCreado, PeticionCobro, PuertoCobros } from "../api/puertos.ts";

export const PEY_BASE_URL_POR_OMISION = "https://api.pey.mx"; // OA servers
export const EXPIRACION_MINIMA_SEG = 360; // OA /codi/qr: mínimo 360 si no es 0
const CONCEPTO_MAX = 40; // OA /codi/qr: concepto de hasta 40 caracteres

export class ErrorPey extends Error {
  readonly status: number | null;
  readonly tipo: string | null;
  readonly requestId: string | null;
  constructor(mensaje: string, extra: { status?: number; tipo?: string; requestId?: string } = {}) {
    super(mensaje);
    this.name = "ErrorPey";
    this.status = extra.status ?? null;
    this.tipo = extra.tipo ?? null;
    this.requestId = extra.requestId ?? null;
  }
}

export type OpcionesClientePey = {
  apiKey: string | undefined;
  baseUrl?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
  reloj?: () => Date;
};

export type TransaccionPey = { id: string; estado: "PENDING" | "PAID" | "otro"; montoCentavos: number | null; pagadoEn: number | null };

/** MXN (number) → centavos enteros. */
export const mxnACentavos = (mxn: number): number => Math.round(mxn * 100);

export function crearClientePey(op: OpcionesClientePey) {
  const base = (op.baseUrl || PEY_BASE_URL_POR_OMISION).replace(/\/+$/, "");
  const timeoutMs = op.timeoutMs ?? 10_000;
  const doFetch = op.fetch ?? fetch;
  const reloj = op.reloj ?? (() => new Date());

  async function llamar(metodo: "GET" | "POST", ruta: string, cuerpo?: unknown): Promise<unknown> {
    if (!op.apiKey) throw new ErrorPey("Falta PEY_API_KEY: no se puede llamar a Pey.");
    let r: Response;
    try {
      r = await doFetch(base + ruta, {
        method: metodo,
        headers: { authorization: `Bearer ${op.apiKey}`, accept: "application/json", ...(cuerpo !== undefined ? { "content-type": "application/json" } : {}) },
        body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      const agotado = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
      throw new ErrorPey(agotado ? `Pey no respondió en ${timeoutMs} ms (${metodo} ${ruta}).` : `No se pudo conectar con Pey (${metodo} ${ruta}).`);
    }
    const texto = await r.text();
    let json: unknown = null;
    try {
      json = texto ? JSON.parse(texto) : null;
    } catch {
      /* cuerpo no JSON: se trata abajo */
    }
    if (!r.ok) {
      // OA: { error: { message, type, requestId } }. Se recorta: es texto de un tercero.
      const e = (json as { error?: { message?: unknown; type?: unknown; requestId?: unknown } } | null)?.error;
      const tipo = typeof e?.type === "string" ? e.type.slice(0, 60) : undefined;
      const requestId = typeof e?.requestId === "string" ? e.requestId.slice(0, 80) : undefined;
      const msg = typeof e?.message === "string" ? e.message.slice(0, 160) : "sin detalle";
      throw new ErrorPey(`Pey respondió ${r.status}${tipo ? ` ${tipo}` : ""}${requestId ? ` (requestId ${requestId})` : ""}: ${msg}`, { status: r.status, tipo, requestId });
    }
    if (json === null || typeof json !== "object") throw new ErrorPey(`Pey respondió ${r.status} con un cuerpo que no es JSON.`, { status: r.status });
    return json;
  }

  return {
    /** `POST /codi/qr` con monto fijo, `expiration` en segundos y `metadata` para reconocerlo en el webhook. */
    async crearQr(p: PeticionCobro): Promise<CobroCreado> {
      const restanteSeg = Math.ceil((Date.parse(p.expiraEn) - reloj().getTime()) / 1000);
      const expiration = Math.max(EXPIRACION_MINIMA_SEG, Number.isFinite(restanteSeg) ? restanteSeg : EXPIRACION_MINIMA_SEG);
      const r = (await llamar("POST", "/codi/qr", {
        amount: p.montoCentavos / 100,
        concept: p.concepto.slice(0, CONCEPTO_MAX),
        expiration,
        // Valores escalares de hasta 500 caracteres; Pey los devuelve como string en metadata.externalMetadata.
        metadata: { cobroId: p.cobroId, mesaId: p.mesaId, comensalId: p.comensalId },
      })) as { id?: unknown; qrString?: unknown };
      if (typeof r.id !== "string" || typeof r.qrString !== "string") throw new ErrorPey("Pey respondió sin `id` o `qrString` al crear el QR.");
      return { peyId: r.id, enlace: null, qr: r.qrString };
    },

    /**
     * Respaldo si el webhook no llega: `GET /transaction/codi/qr/{id}` (primera página, 20 más recientes).
     * Lo no documentado (qué devuelve un QR sin pagos) se trata como lista vacía.
     */
    async consultarQr(peyId: string): Promise<TransaccionPey[]> {
      const r = (await llamar("GET", `/transaction/codi/qr/${encodeURIComponent(peyId)}`)) as { items?: unknown };
      const items = Array.isArray(r.items) ? r.items : [];
      return items.flatMap((t: { id?: unknown; status?: unknown; amount?: unknown; datePaid?: unknown }) =>
        typeof t?.id === "string"
          ? [{
              id: t.id,
              estado: t.status === "PAID" ? "PAID" as const : t.status === "PENDING" ? "PENDING" as const : "otro" as const,
              montoCentavos: typeof t.amount === "number" ? mxnACentavos(t.amount) : null,
              pagadoEn: typeof t.datePaid === "number" ? t.datePaid : null,
            }]
          : [],
      );
    },
  };
}

export type ClientePey = ReturnType<typeof crearClientePey>;

/** Puerto de cobros sobre el API real. */
export function crearPuertoPey(op: OpcionesClientePey): PuertoCobros & { cliente: ClientePey } {
  const cliente = crearClientePey(op);
  return {
    cliente,
    crearCobro: (p) => cliente.crearQr(p),
    // Pey no tiene endpoint para cancelar (docs/pey.md §5). Mesa ya marcó el cobro; si alguien lo paga después,
    // el webhook lo deja `requiereReembolso` (docs/api.md). El QR vence solo por `expiration`.
    async cancelarCobro() {},
  };
}
