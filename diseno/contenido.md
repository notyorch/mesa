# Reglas de contenido

## Dinero

- Formato: **`$1,234.50`**. Signo de pesos pegado, coma de miles, punto decimal, siempre dos decimales (`$45.00`, no `$45`). Usa `Mesa.dinero()`, que aplica `Intl.NumberFormat('es-MX')`.
- Agrega **MXN** solo donde el monto se lee fuera de contexto: el monto del cobro en la pantalla de pago (`$203.50 MXN`) y el total de la mesa en el panel. En listas y desgloses, sin MXN.
- Calcula y guarda en **centavos enteros**; formatea solo al mostrar (`Mesa.dineroDeCentavos(20350)` → `$203.50`).
- Nunca redondees en pantalla. Si un platillo compartido no se divide exacto, muestra los centavos reales de cada parte (la regla R8, el centavo sobrante, está **pendiente**).
- Porcentajes sin decimales: `10%`, `15%`. Fracciones de platillo con su parte en pesos: "Nachos · ½ · $45.00".
- Horas en el formato de 12 horas de México: `9:34 p. m.`. En el panel, mejor tiempo relativo: "hace 2 min".
- Cuenta regresiva en `m:ss`: `9:41`, `0:58`.

## Tono: juguetón en lo que celebra, claro en lo que cobra

| Momento | Tono | Ejemplo |
|---|---|---|
| Unirse, elegir platillos | Amistoso, con preguntas | "¡Hola! Estás en la Mesa 7" · "¿Qué te comiste?" |
| Cargas cortas | Ligero | "Poniendo la mesa…" · "La cuenta viene en camino" |
| Montos, propina y cobro | Sobrio y exacto, sin exclamaciones | "Total a pagar $203.50" · "Paga con CoDi desde la app de tu banco." |
| Pago confirmado, mesa completa | Festivo | "¡Listo, pagaste tu parte!" · "¡La mesa quedó pagada! Gracias." |
| Errores y vencimientos | Calmado y concreto, nunca chistoso | "Tu banco rechazó el pago. No se te cobró nada." |

Sin emojis, sin juegos de palabras en botones y sin culpar a nadie. Una exclamación por pantalla, como máximo.

## Palabras que usamos

| Decimos | No decimos |
|---|---|
| tu parte, tu cobro, la cuenta, la mesa | transacción, orden, ticket (para el cobro) |
| pagar, pagaste | liquidar, abonar |
| reclamar, "es mío", "lo compartimos" | asignar, adjudicar |
| falta $X | saldo pendiente, deuda, adeudo |
| vencido | expirado, caducado |
| tu banco rechazó el pago | transacción declinada, fallo |
| sin conexión | error de red, offline |
| comensal (en el panel), tú (al comensal) | usuario, cliente |

"CoDi" se escribe así y solo como método de pago en texto: "Paga con CoDi desde la app de tu banco". Sin logos ni colores de CoDi, Pey o Banxico.

## La regla de la mesa: microcopy de "la mesa se cierra al 100%"

| Dónde | Texto |
|---|---|
| Al unirse (comensal) | "Cada quien paga lo suyo. La mesa se cierra cuando se cubre toda la cuenta." |
| Platillo sin reclamar | "Nadie lo ha reclamado · se reparte entre los 3." |
| Sección "Para toda la mesa" | "Lo que compartieron todos. Se divide entre los 3." |
| Al revisar el total | "Tu parte incluye lo que reclamaste y lo que se reparte entre todos." |
| Después de pagar | "Pagaste tu parte. A la mesa le faltan $379.50 para cerrarse." |
| Mesa completa (comensal) | "¡La mesa quedó pagada! Gracias." |
| Panel, mesa abierta | "Falta $379.50" (grande) · "Pagado $203.50 de $583.00" |
| Panel, botón de cierre deshabilitado | "Cerrar mesa" + ayuda: "Se cierra al llegar al 100%. Falta $379.50." |
| Panel, mesa completa | "Cubierta al 100%" · "¡Todo pagado! Ya puedes cerrar la mesa." |
| Panel, mesa cerrada | "Mesa cerrada · $583.00 pagados · 9:42 p. m." |

## Textos por estado (comensal)

| Estado | Título | Texto | Acción |
|---|---|---|---|
| Unirse | "¡Hola! Estás en la Mesa 7" | "Escribe tu nombre para que el mesero sepa quién pagó. No necesitas cuenta ni app." | "Entrar a la mesa" |
| Eligiendo | "¿Qué te comiste?" | "Toca tus platillos. Si compartiste algo, tócalo también: se divide entre quienes lo toquen." | "Revisar mi total" |
| Sin platillos elegidos | — | "Elige al menos un platillo para ver tu total." | Botón deshabilitado |
| Revisar total | "Tu total" | "Sugerimos 10% de propina. Puedes cambiarla o dejarla en $0." | "Listo, generar mi cobro" |
| Generando cobro | — | "Generando tu cobro…" | Botón en carga |
| Esperando pago | "Paga tu parte" | "Paga con CoDi desde la app de tu banco. Tu cobro vence en 9:41." | "Pagar con mi banco" |
| Menos de 2 minutos | — | "Quedan menos de 2 minutos." | — |
| Pagaste, esperando confirmación | "Confirmando tu pago…" | "Tu banco ya lo procesó; en unos segundos aparece aquí." | — |
| Pagado | "¡Listo, pagaste tu parte!" | "Pagaste $203.50. A la mesa le faltan $379.50 para cerrarse." | — |
| Mesa cerrada | "La mesa está cerrada" | "Ya se pagó la cuenta completa. Gracias por comer en grupo." | — |

## Textos por estado (mesero)

| Estado | Insignia | Detalle en la fila |
|---|---|---|
| Eligiendo | "Eligiendo" | "Aún no genera su cobro" |
| Pendiente | "Esperando pago" | "Vence en 6:12" |
| Pagado | "Pagado" | "9:34 p. m." |
| Vencido | "Vencido · falta" | "Su cobro venció hace 2 min" |
| Cancelado | "Cancelado" | "Cambió su selección; generará otro cobro" |
| Rechazado | "Rechazado" | "Su banco rechazó el pago; puede intentar otra vez" |
| Cubierto por otro | "Pagado" | "Lo cubrió Beto" (**pendiente** de la decisión sobre cubrir a otro) |
| Cobro tradicional | "Pagado" | "Cobrado en efectivo" o "Cobrado con tarjeta" |

## Errores

Cada error dice **qué pasó, si se cobró dinero y qué hacer**, en ese orden. Nunca culpes a la persona ni muestres códigos técnicos en pantalla.

| Caso | Título | Texto | Acción |
|---|---|---|---|
| Cobro vencido (comensal) | "Tu cobro venció" | "No se te cobró nada. Genera uno nuevo para pagar tu parte." | "Generar un cobro nuevo" |
| Pago rechazado | "Tu banco rechazó el pago" | "No se te cobró nada. Revisa tu saldo o intenta con otra cuenta." | "Intentar de nuevo" |
| No se pudo generar el cobro | "No pudimos generar tu cobro" | "No se te cobró nada. Intenta de nuevo en unos segundos." | "Reintentar" |
| Sin conexión | "Sin conexión" | "Revisa tu internet. Si ya pagaste en tu banco, tu pago no se pierde: lo verás al reconectar." | Reintenta solo |
| Reconectando | "Reconectando…" | — | — |
| Selección bloqueada tras "Listo" | "Tu selección está bloqueada" | "Ya generaste tu cobro. Si necesitas cambiar algo, cancela tu cobro y genera otro." | "Cancelar mi cobro y editar" (R9, **propuesto**) |
| Otro celular cambió algo que mueve tu total (antes de "Listo") | — | "Tu total cambió porque alguien más cambió su selección." | — |
| La mesa cambió después de "Listo": el cobro ya no coincide | — | "Tu parte cambió porque la mesa cambió. Cancela tu cobro y genera uno nuevo." | "Cancelar mi cobro y editar" |
| Pagado, mientras la mesa no se completa | "¡Listo, pagaste tu parte!" | "Pagaste $275.00. A la mesa le faltan $280.00 para cerrarse." · "Ya puedes guardar tu celular. La mesa se cierra cuando todos paguen." | — |
| Pagado, mesa completa | "¡Listo, pagaste tu parte!" | "Pagaste $275.00. ¡La mesa quedó pagada! Gracias." | — |
| Enlace de pago, no se pudo copiar | — | "No se pudo copiar. Mantén presionado el botón de pagar y copia el enlace." | — |
| Cobro simulado (sin Pey todavía) | — | "Modo de prueba: todavía no hay enlace de pago real. Llega cuando se conecte con Pey." (**provisional**: se quita al integrar Pey, #8) | — |
| No se guardó un platillo | — | "No se guardó. Toca para intentar de nuevo." | Tocar la tarjeta |
| Monto inválido | — | "Escribe un monto válido, por ejemplo 25.50." | — |
| Propina negativa | — | "La propina no puede ser menor a $0.00." | — |
| Mesa no encontrada (QR viejo) | "Esta mesa ya no está abierta" | "Pídele al mesero el QR de tu mesa." | — |
| El mesero cerró la entrada y la persona es nueva | "La mesa ya no recibe más personas" | "El mesero cerró la entrada. Pídele que la abra si te falta unirte." | — |
| Cobro tradicional no registrado (mesero) | "No se registró el cobro" | "Revisa tu conexión e intenta otra vez. La mesa sigue abierta." | "Reintentar" |

## Avisos (toasts)

Cortos, en pasado, sin acción obligatoria; desaparecen solos a los 4 segundos, salvo los de error.

- "Beto pagó su parte." · "Tu propina quedó en $20.00." · "Enlace copiado." · "Carla cambió su selección."

## Panel del mesero: abrir la mesa y capturar la cuenta (#16, #17)

Textos agregados por el panel del mesero. Mismo tono: claro y sobrio en lo que cobra.

| Dónde | Texto |
|---|---|
| Inicio, título | "Mesas" |
| Inicio, ayuda | "Abre una mesa para capturar la cuenta y compartir su QR." |
| Campo de la mesa | Etiqueta "Número o nombre de la mesa" · botón "Abrir mesa" |
| Campo de la mesa vacío | "Escribe el número de la mesa." |
| Campo de la mesa inválido | "Usa solo letras, números y guion." |
| Volver a las mesas | "Mesas" · "Ver las mesas" |
| Cuenta sin platillos | "Todavía no hay platillos." |
| Faltante, texto de la alerta | "Su cobro venció hace 2 min. Puedes cobrarlo en efectivo o tarjeta." (sin "otro comensal puede cubrirlo" hasta decidir #11) |
| Lista de mesas vacía | "Todavía no hay mesas abiertas." |
| Mesa en la lista | "3 comensales · cuenta $530.00" · botón "Ver mesa" |
| Cuenta vacía (título y texto) | "La cuenta está vacía" · "Captura los platillos para que los comensales puedan reclamarlos." |
| Sin comensales (título y texto) | "Esperando comensales" · "Muestra el QR de la mesa para que se unan." |
| Captura, título | "Agregar a la cuenta" |
| Captura, campos y botón | "Platillo" (ejemplo "Tacos") · "Monto" · "Agregar a la cuenta" |
| Captura, errores | "Escribe el nombre del platillo." · "Escribe un monto válido, por ejemplo 25.50." |
| Captura, error de red | "No se guardó. Revisa tu conexión e intenta otra vez." |
| Cuenta bloqueada | "La cuenta ya no se puede cambiar: hay cobros generados." |
| Quitar un platillo | "Quitar Tacos de la cuenta" (solo para lectores de pantalla) |
| QR, título y texto | "QR de la mesa" · "Pide a los comensales que lo escaneen para unirse." |
| QR, botones | "Copiar enlace" · "Ocultar QR" |
| QR, solo en esta computadora | "Este enlace solo abre en esta computadora. Para que lo abran los celulares, el panel debe estar en una dirección pública." |
| Entrada | "Cerrar la entrada" · "Abrir la entrada" · insignia "Entrada cerrada" |
| Entrada, ayuda | "Nadie más podrá unirse a la mesa. Hazlo cuando ya estén todos, antes de que generen su cobro." |
| Entrada, aviso | "Entrada cerrada." · "Entrada abierta." |
| Cobros que no suman | "Los cobros no suman la cuenta. Alguien se unió después de que otros generaron su cobro." |
| Comensal nuevo (aviso) | "Beto entró a la mesa." |
| Sin conexión (mesero) | "Sin conexión. Revisa tu internet. La mesa sigue abierta." |
| Cerrar sin cuenta | "Captura la cuenta para poder cerrar la mesa." |
| Cerrar, error | "No se pudo cerrar la mesa. Revisa tu conexión." · "Reintentar" |
| Cerrada, acción | "Abrir otra mesa" |
| Faltante cobrado (aviso) | "Faltante de Carla cobrado en efectivo." |
| Cobro vencido (aviso) | "El cobro de Carla venció. Falta $143.00 para cerrar la mesa." |
| Mesa no encontrada (mesero) | "Esa mesa no existe" · "Revisa el número o abre una mesa nueva." |

Solo para desarrollo (se muestran con `?dev=1`, nunca en la demo): "Simular pago" y "Vencer cobro". Simulan lo que hará el webhook de Pey (#9).

