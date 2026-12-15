// Cliente REAL del API de Pey (https://api.pey.mx). Todo sale de docs/pey.md (OA = docs/pey-openapi.json).
// Tres medios, uno por cobro (nunca dos a la vez: se podría pagar dos veces):
//   - `push_notification` (por omisión): push CoDi `POST /codi/pn`. El comensal da su celular y acepta la solicitud en la app de su banco (docs/pey.md §3.2).
//   - `link`: link de pago `POST /payment-link/create`. Pey puede sumarle una comisión al pagador (`amountBreakdown.fee`; en una prueba un cobro de $0.05 mostró $2.55).
//   - `qr`: QR CoDi `POST /codi/qr`. Sirve para pagar desde OTRO dispositivo; no se puede escanear la propia pantalla.
// La credencial viene solo del entorno y nunca se escribe en errores ni logs.

import { ErrorCobro, type CobroCreado, type PeticionCobro, type PuertoCobros } from "../api/puertos.ts";

export const PEY_BASE_URL_POR_OMISION = "https://api.pey.mx"; // OA servers
export const EXPIRACION_MINIMA_SEG = 360; // OA /codi/qr: mínimo 360 si no es 0
const CONCEPTO_MAX = 40; // OA /codi/qr: concepto de hasta 40 caracteres
export const EXPIRACION_PUSH_SEG = 600; // R7: 10 minutos (OA /codi/pn: mínimo 360)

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
  /** Medio de cobro: `push_notification` (por omisión), `link` o `qr`. */
  medio?: MedioPey;
  /** `MESA_URL_PUBLICA`: base HTTPS pública de Mesa, para `successUrl` y `backUrl` del link. */
  urlPublica?: string;
};

/** Nombre anterior del medio push en `PEY_MEDIO` (no confundir con la ruta `/codi/pn` de Pey). */
export const ALIAS_OBSOLETO_PUSH = "pn";

export type MedioPey = "push_notification" | "link" | "qr";

/** `PEY_MEDIO`: vacío = push_notification; `pn` es el nombre obsoleto de push_notification y se acepta (la config avisa); otra cosa que no sea `push_notification`, `link` o `qr` es un error de arranque. */
export function leerMedioPey(valor: string | undefined): MedioPey {
  const v = (valor ?? "").trim().toLowerCase();
  if (v === "" || v === ALIAS_OBSOLETO_PUSH) return "push_notification";
  if (v !== "push_notification" && v !== "link" && v !== "qr") throw new Error(`PEY_MEDIO inválido: "${v.slice(0, 20)}". Usa "push_notification", "link" o "qr".`);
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
  transacciones: { id: string; montoCentavos: number | null; comisionCentavos: number | null; pagadoEn: number | null; metodo: string | null; cobroId: string | null; rastreo?: string | null; banco?: string | null }[];
};

/** Transacciones de un link tal como las traen el webhook y `GET /payment-link/{id}` (mismo objeto, docs/pey.md §3.3). Defensivo. */
export function leerTransaccionesEnlace(crudo: unknown): EnlacePey["transacciones"] {
  if (!Array.isArray(crudo)) return [];
  return crudo.flatMap((t: { transactionId?: unknown; amount?: unknown; amountBreakdown?: { base?: unknown; fee?: unknown } | null; datePaid?: unknown; paymentMethod?: unknown; metadata?: { externalMetadata?: { cobroId?: unknown }; trackingKey?: unknown; bankCode?: unknown } | null } | null) => {
    if (typeof t?.transactionId !== "string" || !t.transactionId) return [];
    // Con `hasTip` false no hay propina; la comisión (`fee`) puede sumarse al `amount`, por eso se prefiere `amountBreakdown.base`.
    const monto = typeof t.amountBreakdown?.base === "number" ? t.amountBreakdown.base : typeof t.amount === "number" ? t.amount : null;
    const cobroId = t.metadata?.externalMetadata?.cobroId;
    return [{
      id: t.transactionId,
      montoCentavos: monto !== null && Number.isFinite(monto) ? mxnACentavos(monto) : null,
      comisionCentavos: typeof t.amountBreakdown?.fee === "number" && t.amountBreakdown.fee > 0 ? mxnACentavos(t.amountBreakdown.fee) : null,
      pagadoEn: typeof t.datePaid === "number" ? t.datePaid : null,
      metodo: typeof t.paymentMethod === "string" ? t.paymentMethod.slice(0, 20) : null,
      cobroId: typeof cobroId === "string" && cobroId ? cobroId : null,
      // Solo si Pey los manda (el OpenAPI de payment-link no los documenta; los de CoDi sí, en /transaction).
      rastreo: texto(t.metadata?.trackingKey),
      banco: texto(t.metadata?.bankCode),
    }];
  });
}

/** Texto o número corto de un campo de Pey; null si falta. */
export const texto = (v: unknown): string | null => (typeof v === "string" && v ? v.slice(0, 40) : typeof v === "number" && Number.isFinite(v) ? String(v) : null);

export type TransaccionPey = { id: string; estado: "PENDING" | "PAID" | "otro"; montoCentavos: number | null; pagadoEn: number | null; rastreo?: string | null; banco?: string | null; metodo?: string | null };

/** Quita cualquier número de 10 dígitos de un texto de un tercero: el celular del comensal no debe llegar a errores ni logs. */
export const sinCelulares = (t: string): string => t.replace(/\d{10,}/g, "[número]");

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
      const msg = typeof e?.message === "string" ? sinCelulares(e.message.slice(0, 160)) : "sin detalle";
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
      return { peyId: r.id, enlace: null, qr: r.qrString, medio: "qr" };
    },

    /**
     * `POST /codi/pn`: Banxico envía la solicitud de pago al banco del celular. `expiration` 600 s (R7). `amount` en pesos.
     * El celular solo viaja en este cuerpo. Un 400 de parámetros se trata como número rechazado (el comensal puede probar otro).
     */
    async crearPush(p: PeticionCobro): Promise<CobroCreado> {
      if (!p.celular || !/^[0-9]{10}$/.test(p.celular)) throw new ErrorCobro("Escribe los 10 dígitos de tu celular, sin el +52.", "celular_rechazado");
      let r: { transactionId?: unknown; codiId?: unknown };
      try {
        r = (await llamar("POST", "/codi/pn", {
          amount: p.montoCentavos / 100,
          phoneNumber: p.celular,
          concept: p.concepto.slice(0, CONCEPTO_MAX),
          expiration: EXPIRACION_PUSH_SEG,
          metadata: { cobroId: p.cobroId, mesaId: p.mesaId, comensalId: p.comensalId },
        })) as typeof r;
      } catch (e) {
        if (e instanceof ErrorPey && e.status === 400 && (e.tipo === "INVALID_PARAMETER" || e.tipo === "INCOMPLETE_PARAMETERS")) {
          throw new ErrorCobro("No pudimos enviar la solicitud a ese número. Revisa que sea el celular donde tienes CoDi activo, o prueba con otro número.", "celular_rechazado");
        }
        throw e;
      }
      if (typeof r.transactionId !== "string" || !r.transactionId) throw new ErrorPey("Pey respondió sin `transactionId` al enviar la solicitud de pago.");
      return { peyId: r.transactionId, enlace: null, qr: null, medio: "push_notification", codiId: typeof r.codiId === "string" ? r.codiId.slice(0, 40) : null };
    },

    /** `GET /transaction/{id}`: respaldo del webhook `codi.pn.payment_received` (docs/pey.md §4). */
    async consultarTransaccion(peyId: string): Promise<TransaccionPey> {
      const r = (await llamar("GET", `/transaction/${encodeURIComponent(peyId)}`)) as { id?: unknown; status?: unknown; amount?: unknown; amountBreakdown?: { base?: unknown } | null; datePaid?: unknown; paymentMethod?: unknown; metadata?: { trackingKey?: unknown; bankCode?: unknown } | null };
      // Con comisión, `amount` es el total; `amountBreakdown.base` es lo que cobró Mesa.
      const monto = typeof r.amountBreakdown?.base === "number" ? r.amountBreakdown.base : typeof r.amount === "number" ? r.amount : null;
      return {
        id: typeof r.id === "string" ? r.id : peyId,
        estado: r.status === "PAID" ? "PAID" : r.status === "PENDING" ? "PENDING" : "otro",
        montoCentavos: monto !== null && Number.isFinite(monto) ? mxnACentavos(monto) : null,
        pagadoEn: typeof r.datePaid === "number" ? r.datePaid : null,
        rastreo: texto(r.metadata?.trackingKey),
        banco: texto(r.metadata?.bankCode),
        metodo: texto(r.paymentMethod),
      };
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
      return { peyId: r.id, enlace: url.toString(), qr: null, medio: "link" };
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
      return items.flatMap((t: { id?: unknown; status?: unknown; amount?: unknown; datePaid?: unknown; paymentMethod?: unknown; metadata?: { trackingKey?: unknown; bankCode?: unknown } | null }) =>
        typeof t?.id === "string"
          ? [{
              id: t.id,
              estado: t.status === "PAID" ? "PAID" as const : t.status === "PENDING" ? "PENDING" as const : "otro" as const,
              montoCentavos: typeof t.amount === "number" ? mxnACentavos(t.amount) : null,
              pagadoEn: typeof t.datePaid === "number" ? t.datePaid : null,
              rastreo: texto(t.metadata?.trackingKey),
              banco: texto(t.metadata?.bankCode),
              metodo: texto(t.paymentMethod),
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
    requiereCelular: op.medio === "push_notification",
    crearCobro: (p) => (op.medio === "qr" ? cliente.crearQr(p) : op.medio === "link" ? cliente.crearEnlace(p) : cliente.crearPush(p)),
    // Pey no tiene endpoint para cancelar (docs/pey.md §5). Mesa ya marcó el cobro; si alguien lo paga después,
    // el webhook lo deja `requiereReembolso` (docs/api.md). El QR vence solo por `expiration`; el link de pago nunca vence.
    async cancelarCobro() {},
  };
}
