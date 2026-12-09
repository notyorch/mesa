# FilaComensal

Una fila por comensal en el panel del mesero: quién es, qué reclamó, su estado de pago y su monto, legible a distancia.

**Partes:** Avatar, nombre (`mesero-fila`), detalle en `tinta-suave` (platillos y tiempo), insignia de estado grande y monto (`mesero-monto`, tabular, alineado a la derecha). Alto mínimo 64px.

**Estados** (`data-estado` en `.m-fila`)
| Estado | Insignia | Detalle | Borde / monto |
|---|---|---|---|
| Eligiendo | "Eligiendo" | "Aún no genera su cobro" | monto "—" |
| Pendiente | "Esperando pago" | "vence en 6:12" | — |
| Pagado | "Pagado" | hora de pago | monto en `pagado` |
| Faltante | "Vencido · falta" | "su cobro venció hace 2 min" | fondo `faltante-fondo` y sombra dura |
| Cancelado | "Cancelado" | motivo | monto tachado |
| Error | "Rechazado" | qué puede hacer | fondo `error-fondo` y sombra dura |
| Presionada | — | — | `:active` (si la fila abre detalle, usa `<button class="m-fila">`) |
| Cargando | esqueletos | — | `aria-busy="true"` |

**Orden:** primero lo que pide acción (faltante, error), luego pendientes, luego pagados. Mantén el orden estable mientras cambian los estados para que las filas no salten.

**Qué pone quien lo usa:** nombre, orden de llegada (color), platillos resumidos, estado, vencimiento o hora, monto en centavos. Envuelve la lista en `m-lista` con `aria-label` y anuncia los cambios de estado en una región `role="status"` aparte ("Beto pagó su parte").
