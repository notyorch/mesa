# Boton

El botón de Mesa: una acción con un verbo claro, en tres variantes (primario, secundario y fantasma) y dos tamaños extra (grande para el comensal y mesero para el panel). Lleva el sello de la marca: contorno de 2px en `linea-control` y sombra dura `sombra-1`.

**Cuándo usar cada variante**
- `m-boton--primario`: la acción por la que existe la pantalla. **Una sola por pantalla** ("Entrar a la mesa", "Listo, generar mi cobro", "Cerrar mesa").
- `m-boton--secundario`: acciones de apoyo ("Copiar enlace", "Cobrar de forma tradicional").
- `m-boton--fantasma`: acciones terciarias o de texto ("Mostrar QR", "Ver desglose").
- `m-boton--grande`: ancho completo y 56px de alto, dentro de `m-barra-accion` en el comensal.
- `m-boton--mesero`: 64px de alto y texto de 18px para el panel.

**Estados**
| Estado | Cómo se marca |
|---|---|
| Normal | — |
| Presionado | `:active` (en maquetas, `.es-presionado`): el botón baja 3px y pierde la sombra, como una tecla |
| Deshabilitado | `disabled` en `<button>`; `aria-disabled="true"` en `<a>` |
| Cargando | `aria-busy="true"` + `<span class="m-giro" aria-hidden="true"></span>` y un texto en gerundio ("Generando tu cobro…") |
| Error | El botón vuelve a normal con el texto "Reintentar" y debajo `<p class="m-ayuda m-ayuda--error" role="alert">` con el mensaje de Reglas de contenido |

**Qué pone quien lo usa:** el texto (verbo primero, en tuteo, sin punto final), un icono opcional con `data-icono`, y el manejador del toque. Un botón de solo icono lleva `aria-label`.

**No hagas:** dos primarios en la misma vista; texto en mayúsculas; quitarle el contorno o cambiar la sombra dura por una difusa; deshabilitar sin decir por qué (agrega un `m-ayuda` debajo con la razón).
