/*
 * Datos de prueba de la mesa del comensal (issue #12).
 * Caso de Ana, Beto y Carla de AGENTS.md §3.4. Montos en centavos enteros.
 * Se reemplaza por el backend real cuando exista el contrato del API (#6).
 */
window.MESA_DATOS_PRUEBA = {
  mesas: {
    "7": {
      numero: 7,
      estado: "abierta",
      articulos: [
        { id: "a1", nombre: "Tacos", montoCentavos: 12000 },
        { id: "a2", nombre: "Hamburguesa", montoCentavos: 15000 },
        { id: "a3", nombre: "Ensalada", montoCentavos: 11000 },
        { id: "a4", nombre: "Nachos", montoCentavos: 9000 },
        { id: "a5", nombre: "Postre", montoCentavos: 6000 }
      ],
      comensales: [
        { id: "c2", nombre: "Beto", orden: 2 },
        { id: "c3", nombre: "Carla", orden: 3 }
      ]
    },
    /* Mesa abierta pero sin platillos capturados todavía. */
    "8": { numero: 8, estado: "abierta", articulos: [], comensales: [] },
    /* Mesa cerrada: muestra "Esta mesa ya no está abierta". */
    "9": { numero: 9, estado: "cerrada", articulos: [], comensales: [] }
  }
};
