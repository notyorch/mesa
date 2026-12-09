# SelectorPropina

Elige la propina del comensal: 10% de su consumo por omisión (R4), editable a 0%, 15% u otra cantidad en pesos, incluso $0.

**Qué pone quien lo usa:** el consumo del comensal (para calcular el monto mostrado) y el valor elegido. El monto de la propina se muestra siempre en pesos a la derecha, no solo el porcentaje.

**Comportamiento**
- Cuatro chips en un `role="radiogroup"`: 0%, 10% (seleccionado al entrar), 15% y Otra.
- "Otra" muestra un CampoMonto en pesos debajo. Si se borra el campo, la propina es $0.00.
- El monto se anuncia con `aria-live="polite"` al cambiar.
- Calcula en centavos: 10% de $185.00 = $18.50. El redondeo de centavos (R8) está **pendiente**; muestra lo que devuelva el backend.

**Estados:** normal; seleccionado; presionado; error (en el campo de "Otra"); bloqueado (chips `disabled` y nota con `candado`, tras "Listo").

**Textos:** "Sugerimos 10% de propina. Puedes cambiarla o dejarla en $0." No uses lenguaje de culpa ("¿Seguro que no dejas propina?").
