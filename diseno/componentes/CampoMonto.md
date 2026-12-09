# CampoMonto

Campo para escribir una cantidad en pesos: la propina personalizada del comensal ("Otra") y la captura de artículos de la cuenta en el panel del mesero.

**Qué pone quien lo usa:** la etiqueta (siempre visible, nunca solo *placeholder*), el valor en pesos con dos decimales, y la validación. Usa `<input inputmode="decimal">` para que el celular muestre el teclado numérico con punto.

**Estados**
| Estado | Cómo se marca |
|---|---|
| Normal / vacío | *placeholder* `0.00` |
| Con foco | `:focus-within` (en maquetas, `data-estado="foco"` en `.m-campo`) |
| Error | `aria-invalid="true"` + `aria-describedby` hacia `<span class="m-ayuda m-ayuda--error">` |
| Guardando | `<span class="m-giro">` antes del sufijo |
| Deshabilitado | `disabled` en el input y `data-estado="deshabilitado"` en `.m-campo` |

**Reglas:** acepta coma o punto como decimal y normaliza a punto; guarda en centavos; muestra `MXN` como sufijo; no permite negativos (mensaje: "La propina no puede ser menor a $0.00."). Texto de 24px con cifras tabulares.
