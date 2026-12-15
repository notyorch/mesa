// Cliente REAL del API de Pey (https://api.pey.mx). Todo sale de docs/pey.md (OA = docs/pey-openapi.json).
// Dos medios, uno por cobro (nunca los dos a la vez: se podría pagar dos veces):
//   - `link` (por omisión): link de pago `POST /payment-link/create`. El comensal paga desde su propio celular (docs/pey.md §3.3).
//   - `qr`: QR CoDi `POST /codi/qr`. Sirve para pagar desde OTRO dispositivo; no se puede escanear la propia pantalla.
// La credencial viene solo del entorno y nunca se escribe en errores ni logs.

import { ErrorCobro, type CobroCreado, type PeticionCobro, type PuertoCobros } from "../api/puertos.ts";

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
  /** Medio de cobro: `link` (por omisión) o `qr`. */
  medio?: MedioPey;
  /** `MESA_URL_PUBLICA`: base HTTPS pública de Mesa, para `successUrl` y `backUrl` del link. */
  urlPublica?: string;
};

export type MedioPey = "link" | "qr";

/** `PEY_MEDIO`: vacío = link; otra cosa que no sea `link` o `qr` es un error de arranque. */
export function leerMedioPey(valor: string | undefined): MedioPey {
  const v = (valor ?? "").trim().toLowerCase();
  if (v === "") return "link";
  if (v !== "link" && v !== "qr") throw new Error(`PEY_MEDIO inválido: "${v.slice(0, 20)}". Usa "link" o "qr".`);
  return v;
}

/** `MESA_URL_PUBLICA` normalizada (sin barra final) o null si falta o no es una URL https. */
export function normalizarUrlPublica(valor: string | undefined): string | null {
  const v = (valor ?? "").trim().replace(/\/+$/, "");
  if (!v) return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && !u.search && !u.hash ? v : null;
  } catch {
    return null;
  }
}

export type EnlacePey = {
  id: string;
  estado: "PENDING" | "PROCESSING" | "PAID" | "PARTIAL" | "otro";
  restanteCentavos: number | null;
  metodos: string[];
  /** Solo transacciones con `transactionId`; `montoCentavos` es la base (sin propina ni comisión de Pey) si viene, si no el total. */
  transacciones: { id: string; montoCentavos: number | null; pagadoEn: number | null; metodo: string | null; cobroId: string | null }[];
};

/** Transacciones de un link tal como las traen el webhook y `GET /payment-link/{id}` (mismo objeto, docs/pey.md §3.3). Defensivo. */
export function leerTransaccionesEnlace(crudo: unknown): EnlacePey["transacciones"] {
  if (!Array.isArray(crudo)) return [];
  return crudo.flatMap((t: { transactionId?: unknown; amount?: unknown; amountBreakdown?: { base?: unknown } | null; datePaid?: unknown; paymentMethod?: unknown; metadata?: { externalMetadata?: { cobroId?: unknown } } | null } | null) => {
    if (typeof t?.transactionId !== "string" || !t.transactionId) return [];
    // Con `hasTip` false no hay propina; la comisión (`fee`) puede sumarse al `amount`, por eso se prefiere `amountBreakdown.base`.
    const monto = typeof t.amountBreakdown?.base === "number" ? t.amountBreakdown.base : typeof t.amount === "number" ? t.amount : null;
    const cobroId = t.metadata?.externalMetadata?.cobroId;
    return [{
      id: t.transactionId,
      montoCentavos: monto !== null && Number.isFinite(monto) ? mxnACentavos(monto) : null,
      pagadoEn: typeof t.datePaid === "number" ? t.datePaid : null,
      metodo: typeof t.paymentMethod === "string" ? t.paymentMethod.slice(0, 20) : null,
      cobroId: typeof cobroId === "string" && cobroId ? cobroId : null,
    }];
  });
}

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
     * `POST /payment-link/create` (monto en pesos, una sola vez: `isMultiplePayments` false, sin propina propia de Pey porque
     * la propina ya va en el monto). `successUrl`/`backUrl` deben ser HTTPS (OA): salen de `MESA_URL_PUBLICA`.
     */
    async crearEnlace(p: PeticionCobro): Promise<CobroCreado> {
      const base = normalizarUrlPublica(op.urlPublica);
      if (!base) {
        throw new ErrorCobro(
          op.urlPublica?.trim() ? "La URL pública de Mesa debe ser https. Revisa MESA_URL_PUBLICA." : "Falta configurar la URL pública de Mesa (MESA_URL_PUBLICA) para generar el enlace de pago.",
        );
      }
      const mesa = encodeURIComponent(p.mesaId);
      const r = (await llamar("POST", "/payment-link/create", {
        amount: p.montoCentavos / 100,
        successUrl: `${base}/m/${mesa}?pago=ok`,
        backUrl: `${base}/m/${mesa}?pago=cancelado`,
        clientReferenceId: p.cobroId,
        metadata: { cobroId: p.cobroId, mesaId: p.mesaId, comensalId: p.comensalId },
        hasTip: false,
        isMultiplePayments: false,
      })) as { id?: unknown; url?: unknown };
      if (typeof r.id !== "string" || typeof r.url !== "string") throw new ErrorPey("Pey respondió sin `id` o `url` al crear el link de pago.");
      let url: URL;
      try {
        url = new URL(r.url);
      } catch {
        throw new ErrorPey("Pey respondió un `url` que no es una URL válida.");
      }
      if (url.protocol !== "https:") throw new ErrorPey("Pey respondió un `url` que no es https; no se muestra al comensal.");
      return { peyId: r.id, enlace: url.toString(), qr: null };
    },

    /** `GET /payment-link/{id}`: respaldo del webhook `payment_link.status_updated`. */
    async consultarEnlace(peyId: string): Promise<EnlacePey> {
      const r = (await llamar("GET", `/payment-link/${encodeURIComponent(peyId)}`)) as { id?: unknown; status?: unknown; remainingAmount?: unknown; paymentMethods?: unknown; transactions?: unknown };
      const estados = ["PENDING", "PROCESSING", "PAID", "PARTIAL"] as const;
      return {
        id: typeof r.id === "string" ? r.id : peyId,
        estado: estados.find((e) => e === r.status) ?? "otro",
        restanteCentavos: typeof r.remainingAmount === "number" && Number.isFinite(r.remainingAmount) ? mxnACentavos(r.remainingAmount) : null,
        metodos: Array.isArray(r.paymentMethods) ? r.paymentMethods.filter((m): m is string => typeof m === "string").slice(0, 10) : [],
        transacciones: leerTransaccionesEnlace(r.transactions),
      };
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
    crearCobro: (p) => (op.medio === "qr" ? cliente.crearQr(p) : cliente.crearEnlace(p)),
    // Pey no tiene endpoint para cancelar (docs/pey.md §5). Mesa ya marcó el cobro; si alguien lo paga después,
    // el webhook lo deja `requiereReembolso` (docs/api.md). El QR vence solo por `expiration`; el link de pago nunca vence.
    async cancelarCobro() {},
  };
}
