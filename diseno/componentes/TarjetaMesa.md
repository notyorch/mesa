# TarjetaMesa

El encabezado de una mesa en el panel del mesero: nombre, comensales, cuenta, avance de pago y la acción de cierre, que solo se habilita al 100% (R6).

**Partes:** nombre (`mesero-titulo`), insignia de estado de la mesa, línea de datos (comensales, hora de apertura, cuenta + propinas), BarraProgreso en tamaño mesero y el pie con la acción "Cerrar mesa".

**Estados**
| Estado | `data-estado` | Acción |
|---|---|---|
| Abierta | `abierta` | "Cerrar mesa" deshabilitado con la razón: "Se cierra al llegar al 100%. Falta $379.50." |
| Con faltante | `abierta` + insignia "N faltante(s)" | igual, más AlertaFaltante debajo |
| Lista para cerrar | `lista` (fondo `pagado-fondo`) | "Cerrar mesa" primario |
| Cerrando | `lista` | botón con `aria-busy` |
| Error al cerrar | `lista` | "Reintentar" con mensaje |
| Cerrada | `cerrada` (fondo hundido, sin sombra) | "Abrir otra mesa" secundario |

**La meta incluye solo propinas confirmadas.** La propina de cada comensal se conoce al tocar "Listo"; mientras alguien elige, la meta puede subir. Muestra "Cuenta $530.00 + propinas $53.00" para que el mesero vea de dónde sale el total.

**Qué pone quien lo usa:** número o nombre de la mesa, comensales, hora, cuenta, propinas confirmadas, pagado y en espera (en centavos).
