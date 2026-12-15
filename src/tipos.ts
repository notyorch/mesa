// Entidades de AGENTS.md §3.1. Todo el dinero va en centavos enteros. Contrato: docs/api.md.

export type Articulo = {
  id: string;
  nombre: string;
  montoCentavos: number;
  /** R2: se reparte entre todos los comensales y no admite reclamos. Distinto de "sin reclamar" (R3). */
  paraTodaLaMesa?: boolean;
};

export type Comensal = {
  id: string;
  nombre: string;
  /** Orden de llegada a la mesa (1, 2, 3…). Define el color del avatar. */
  orden: number;
};

/** Comensal tal como lo ve el API: con propina editable (R4) y bloqueo "Listo" (R9). */
export type ComensalApi = Comensal & {
  listo: boolean;
  /** Puntos base: 1000 = 10 %. */
  propinaBps: number;
  /** Propina en monto exacto si el comensal la fijó así (R4); null si va por porcentaje. */
  propinaFijaCentavos: number | null;
};

/** Un comensal dice "esto es mío". El orden del arreglo es el orden en que reclamaron (R8). */
export type Reclamo = {
  comensalId: string;
  articuloId: string;
};

export const ESTADOS_COBRO = ["pendiente", "pagado", "expirado", "cancelado", "error"] as const;
export type EstadoCobro = (typeof ESTADOS_COBRO)[number];

/** Mensaje de Cobro CoDi de un comensal (R5), con monto fijo. */
export type Cobro = {
  id: string;
  comensalId: string;
  montoCentavos: number;
  consumoCentavos: number;
  propinaCentavos: number;
  estado: EstadoCobro;
  /** Id del cobro `expirado` que este cobro cubre (R7); null en un cobro propio. */
  cubreCobroId: string | null;
  /** Pagó cuando ya no hacía falta (cobro cancelado o ya cubierto): no cuenta para R6. */
  requiereReembolso: boolean;
  expiraEn: string | null;
  creadoEn: string;
  pagadoEn: string | null;
  /** Cuándo el mesero devolvió un pago tardío (`requiereReembolso`); null si no aplica o sigue pendiente. */
  reembolsadoEn: string | null;
  /** Comisión que Pey sumó al pagador en un link de pago (`amountBreakdown.fee`); null si no hubo. No cuenta para R6. */
  comisionCentavos: number | null;
};

export type MedioCobro = "link" | "qr" | "push_notification";

/** Cobro con los datos de pago de Pey; solo se muestra a su dueño. `celularFinal` son solo los últimos 4 dígitos. */
export type CobroPropio = Cobro & { enlace: string | null; qr: string | null; medio: MedioCobro | null; celularFinal: string | null };

export type Cobertura =
  | { tipo: "comensal"; comensalId: string; cobroId: string }
  | { tipo: "tradicional"; metodo: "efectivo" | "tarjeta" };

/** R7: un cobro vigente `expirado` o `error`. */
export type Faltante = {
  cobroId: string;
  comensalId: string;
  montoCentavos: number;
  cobertura: Cobertura | null;
};

export type EstadoMesa = "abierta" | "pagando" | "cerrada";

export type Mesa = {
  id: string;
  nombre: string;
  estado: EstadoMesa;
  /** Si está, la mesa no cierra sola hasta que se hayan unido tantos comensales. */
  comensalesEsperados: number | null;
  creadaEn: string;
  cerradaEn: string | null;
};

/** Pago que Mesa no aplicó sola (v1.4). `duplicado`: otro pago al mismo QR (hay que devolverlo). `monto_distinto`: Pey cobró otro monto (el mesero decide). */
export type AlertaPago = {
  eventoId: string;
  cobroId: string;
  comensalId: string;
  tipo: "duplicado" | "monto_distinto";
  montoCentavos: number;
  esperadoCentavos: number;
  recibidoEn: string;
  /** Cuándo el mesero la resolvió (devolvió el dinero o decidió); null si sigue pendiente. */
  resueltaEn: string | null;
};
