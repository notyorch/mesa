// Puerto hacia el procesador de cobros. Mesa no sabe hablar con Pey: lo hace quien implemente este puerto
// (src/pey/). Contrato en docs/api.md, sección "Puerto de cobros y webhook".

export type PeticionCobro = {
  /** Referencia de Mesa (`cobros.id`). Úsala como referencia o llave de idempotencia en Pey. */
  cobroId: string;
  mesaId: string;
  comensalId: string;
  comensalNombre: string;
  montoCentavos: number;
  /** Texto para el comensal, por ejemplo "Mesa 4 · Ana". */
  concepto: string;
  /** Plazo de Mesa (R7), ISO 8601. */
  expiraEn: string;
  /** Solo con push CoDi: 10 dígitos. Viaja a Pey y no se guarda ni se registra en ningún lado. */
  celular?: string;
};

/** Lo que Pey devolvió. Cualquiera puede ser null si el procesador no lo da. */
export type CobroCreado = { peyId: string | null; enlace: string | null; qr: string | null; medio?: "link" | "qr" | "push_notification"; codiId?: string | null };

/** Error de un puerto cuyo mensaje es seguro y útil para el comensal (por ejemplo, configuración que falta). Mesa lo muestra tal cual en el 502. */
export class ErrorCobro extends Error {
  /** `celular_rechazado`: Pey no pudo enviar el push a ese número; el comensal puede reintentar con otro. */
  readonly codigo: "pey_no_disponible" | "celular_rechazado";
  constructor(mensaje: string, codigo: "pey_no_disponible" | "celular_rechazado" = "pey_no_disponible") {
    super(mensaje);
    this.codigo = codigo;
    this.name = "ErrorCobro";
  }
}

export interface PuertoCobros {
  /** true con push CoDi: el comensal debe dar su celular al tocar Listo. */
  readonly requiereCelular?: boolean;
  /** Debe lanzar si el cobro no se pudo crear: Mesa lo deja en `error` y responde 502. */
  crearCobro(p: PeticionCobro): Promise<CobroCreado>;
  /** De mejor esfuerzo: si lanza, Mesa lo registra y sigue. */
  cancelarCobro(p: { cobroId: string; peyId: string | null }): Promise<void>;
}

/**
 * Implementación por omisión: NO llama a Pey. Deja el cobro pendiente sin referencia, enlace ni QR.
 * Sirve para desarrollo y pruebas; no es una integración y no debe usarse en la demo.
 */
export const puertoSinPey: PuertoCobros = {
  async crearCobro() {
    return { peyId: null, enlace: null, qr: null };
  },
  async cancelarCobro() {},
};
