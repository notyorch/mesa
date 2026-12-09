// Datos de prueba compartidos: el caso de AGENTS.md §3.4 (Ana, Beto y Carla), en centavos.
import type { Articulo, Cobro, Comensal, Mesa, Reclamo } from "../tipos.ts";

export const mesaPrueba: Mesa = { id: "demo", nombre: "Mesa 4", estado: "abierta" };

export const articulosPrueba: Articulo[] = [
  { id: "tacos", nombre: "Tacos", montoCentavos: 12000 },
  { id: "hamburguesa", nombre: "Hamburguesa", montoCentavos: 15000 },
  { id: "ensalada", nombre: "Ensalada", montoCentavos: 11000 },
  { id: "nachos", nombre: "Nachos", montoCentavos: 9000 },
  { id: "postre", nombre: "Postre", montoCentavos: 6000 },
];

export const comensalesPrueba: Comensal[] = [
  { id: "ana", nombre: "Ana", orden: 1 },
  { id: "beto", nombre: "Beto", orden: 2 },
  { id: "carla", nombre: "Carla", orden: 3 },
];

// El postre no lo reclama nadie: se reparte entre los tres (R3).
export const reclamosPrueba: Reclamo[] = [
  { comensalId: "ana", articuloId: "tacos" },
  { comensalId: "beto", articuloId: "hamburguesa" },
  { comensalId: "carla", articuloId: "ensalada" },
  { comensalId: "ana", articuloId: "nachos" },
  { comensalId: "beto", articuloId: "nachos" },
];

// Estados variados para que el panel muestre cada caso.
export const cobrosPrueba: Cobro[] = [
  { id: "cobro-ana", comensalId: "ana", montoCentavos: 20350, estado: "pagado" },
  { id: "cobro-beto", comensalId: "beto", montoCentavos: 23650, estado: "pendiente" },
];
