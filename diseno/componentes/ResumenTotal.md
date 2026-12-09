# ResumenTotal

El total del comensal antes de pagar: consumo, propina y **total a pagar** en grande, con el desglose de cada platillo y la barra inferior con el botón "Listo, generar mi cobro".

**Partes**
- Desglose (`<details>`, abierto por omisión la primera vez): cada platillo con su fracción ("Nachos · ½ con Beto", "Postre · ⅓ sin reclamar") y su monto.
- Consumo, propina con su porcentaje y total en una banda `mango` al pie (`m-resumen__total-monto`, display de 44px).
- `m-barra-accion` fija abajo con el botón grande y, encima, la nota "Al tocar Listo, tu selección se bloquea." (R9, propuesta).

**Estados del botón "Listo, generar mi cobro"**
| Estado | Detalle |
|---|---|
| Normal | Primario grande |
| Presionado | `primario-presionado`, baja 3px y pierde la sombra |
| Deshabilitado | Sin platillos elegidos; nota "Elige al menos un platillo para ver tu total." enlazada con `aria-describedby` |
| Cargando | `aria-busy="true"`, "Generando tu cobro…" |
| Error | Vuelve a "Reintentar" con el mensaje encima (`role="alert"`) |

**Estados del resumen:** normal; actualizando (esqueletos en los montos mientras el backend recalcula porque alguien más reclamó algo); bloqueado (`data-estado="bloqueado"`, fondo hundido y candado).

**Qué pone quien lo usa:** las líneas y montos que devuelve el backend, en centavos. Si otro comensal cambia un platillo compartido, el total cambia: muéstralo con un Aviso ("Beto también reclamó los Nachos. Tu parte bajó a $45.00.").
