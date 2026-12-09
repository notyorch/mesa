# BarraProgreso

Cuánto de la mesa ya está pagado, cuánto está en espera y cuánto falta; la cifra "Falta $X" es lo más grande, porque la mesa se cierra al 100%.

**Partes:** cifra "Falta $379.50" (`m-progreso__falta`, display; 28px en el comensal, 60px con `m-progreso--mesero`), texto "Pagado $203.50 de $583.00 · 35%", pista con tres tramos y leyenda con montos.

**Tramos**
| Tramo | Aspecto | Significado |
|---|---|---|
| Pagado | sólido `pagado` | Cobros confirmados por webhook |
| En espera | rayado `pendiente` | Cobros generados aún sin pagar |
| Sin cobro | pista vacía `superficie` con contorno | Partes sin cobro activo (eligiendo, vencidas, canceladas) |

Los tramos se distinguen por patrón (sólido / rayado / vacío) y por la leyenda, no solo por color.

**Estados:** normal; sin pagos (todo vacío); completo (`data-estado="completo"`: "Falta $0.00" en `pagado`, junto a la insignia "Cubierta al 100%"); cargando (esqueletos).

**Accesibilidad:** la pista es `role="progressbar"` con valores en centavos y `aria-valuetext="Pagado $203.50 de $583.00. Falta $379.50."`.

**Qué pone quien lo usa:** total de la mesa, pagado y en espera, en centavos. Anima el ancho con `duracion-base` cuando llega un pago.
