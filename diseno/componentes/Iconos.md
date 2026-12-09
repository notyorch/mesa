# Iconos

Los 22 iconos de trazo de Mesa, incluidos en `components/bundle.js`; sin librerías externas.

**Uso:** `<span data-icono="reloj"></span>` y `Mesa.pintarIconos()`, o `Mesa.icono('reloj', 'Etiqueta opcional')` para obtener el SVG como texto. Toman el color del texto (`currentColor`).

**Iconos de estado (no los uses para otra cosa):** `reloj` = pendiente, `pagado` = pagado, `alerta` = vencido o faltante, `cancelado` = cancelado, `error` = error, `sin-red` = sin conexión, `candado` = selección bloqueada.

**Reglas:** siempre al lado de un texto; si van solos, `aria-label`. Tamaño 24px (18–22px dentro de insignias), trazo de 2.5px (3px en palomitas y resultados) para que se vean gorditos junto a los contornos de 2px. Sin emojis.
