# Chip

Dos piezas pequeñas en pastilla: el **chip seleccionable** (`m-chip`, por ejemplo los porcentajes de propina) y la **insignia de estado de pago** (`m-estado`), que nunca se toca.

**Chip seleccionable**
- `<button class="m-chip" aria-pressed="true|false">` con `<span class="m-chip__marca" data-icono="check">` dentro. Seleccionado: fondo `mango`, sombra dura y la palomita entra con un rebote; la selección no depende solo del color.
- En grupos de opción única, envuelve los chips en `role="radiogroup"` y usa `role="radio"` + `aria-checked` en lugar de `aria-pressed`.
- Estados: normal, seleccionado, presionado (`:active`), deshabilitado (`disabled`). No tiene estado de carga: si el cambio tarda, la carga la muestra el componente padre.

**Insignia de estado** (`m-estado m-estado--{pendiente|pagado|faltante|cancelado|error|neutro}`)
- Siempre icono + palabra, con contorno de 2px en el color del estado. Los textos exactos están en Reglas de contenido.
- `m-estado--grande` en el panel del mesero.
- Si el estado cambia en vivo, ponla dentro de una región `role="status"`.

**No hagas:** un estado solo con color o un punto de color; chips para acciones (para eso está Boton).
