// Entidades de AGENTS.md §3.1. Todo el dinero va en centavos enteros.

export type Articulo = {
  id: string;
  nombre: string;
  montoCentavos: number;
};

export type Comensal = {
  id: string;
  nombre: string;
  /** Orden de llegada a la mesa (1, 2, 3…). Define el color del avatar. */
  orden: number;
};

/** Un comensal dice "esto es mío". El orden del arreglo es el orden en que reclamaron (R8). */
export type Reclamo = {
  comensalId: string;
  articuloId: string;
};

export type EstadoCobro = "pendiente" | "pagado" | "faltante" | "cancelado" | "error";

/** Mensaje de Cobro CoDi de un comensal (R5). Aún sin referencia a Pey: eso es otro issue. */
export type Cobro = {
  id: string;
  comensalId: string;
  montoCentavos: number;
  estado: EstadoCobro;
};

export type Mesa = {
  id: string;
  nombre: string;
  estado: "abierta" | "cerrada";
};
