# TarjetaPlatillo

Una fila de la cuenta que el comensal toca para decir "esto es mío"; si varios la tocan, el platillo se divide entre ellos en partes iguales (R1).

**Variantes**
| Variante | Qué muestra |
|---|---|
| Sin reclamar | "Nadie lo ha reclamado · se reparte entre los 3" y la parte de cada quien (R3) |
| Mío, solo | Casilla `primario` con palomita, fondo `primario-suave`, sombra dura y la tarjeta "se levanta" 2px; "Solo tú" y "Tu parte" |
| Mío, compartido con N | Avatares de quienes lo reclamaron, "Tú y Beto" y tu parte ($90.00 ÷ 2 = $45.00) |
| De otra persona | Avatar y nombre, con la invitación a tocarlo si también comiste |
| Para toda la mesa | Fondo `mango`, icono `grupo`, sin casilla; no se toca (R2) |

**Estados:** normal; seleccionado (`aria-pressed="true"`); presionado (`:active`); guardando (`aria-busy="true"`: la palomita se vuelve indicador de carga); error (`data-estado="error"`, el detalle dice qué hacer); bloqueado (`aria-disabled="true"` + icono `candado`, después de "Listo", R9 propuesta).

**Qué pone quien lo usa:** nombre y precio del platillo, quiénes lo reclamaron (nombre y color de avatar), y la parte calculada por el backend en centavos. **No calcules partes en el navegador**: muéstralas tal como las devuelve el backend, para que siempre cuadren con el cobro.

**Accesibilidad:** es un `<button aria-pressed>`; el lector lee "Tacos, $120.00, Solo tú, Tu parte $120.00, presionado". La sección "Para toda la mesa" usa un `<div>`, no un botón.

**Pendiente:** la regla "desde el inicio" (cada platillo con dueño desde que se pide) cambiaría esta tarjeta de "reclamar" a "confirmar". La mecánica no está definida.
