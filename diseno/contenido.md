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
| No se guardó un platillo | — | "No se guardó. Toca para intentar de nuevo." | Tocar la tarjeta |
| Monto inválido | — | "Escribe un monto válido, por ejemplo 25.50." | — |
| Propina negativa | — | "La propina no puede ser menor a $0.00." | — |
| Mesa no encontrada (QR viejo) | "Esta mesa ya no está abierta" | "Pídele al mesero el QR de tu mesa." | — |
| Cobro tradicional no registrado (mesero) | "No se registró el cobro" | "Revisa tu conexión e intenta otra vez. La mesa sigue abierta." | "Reintentar" |

## Avisos (toasts)

Cortos, en pasado, sin acción obligatoria; desaparecen solos a los 4 segundos, salvo los de error.

- "Beto pagó su parte." · "Tu propina quedó en $20.00." · "Enlace copiado." · "Carla cambió su selección."

## Panel del mesero: textos nuevos (API v1.3)

| Dónde | Texto |
|---|---|
| Alerta de reembolso pendiente, botón | "Marcar reembolsado" |
| Aviso al marcar el reembolso | "Reembolso marcado como devuelto." |
| Error al marcar el reembolso | "No se pudo marcar el reembolso. " + el mensaje del servidor |
| Lista de mesas recientes, título | "Mesas recientes" |
| Lista cargando | "Cargando mesas…" |
| Lista vacía | "Aún no hay mesas. Abre la primera arriba." |
| Lista con error | "No pudimos cargar las mesas. Revisa tu conexión e intenta otra vez." (botón "Reintentar") |
| Insignias de mesa | "Abierta", "Pagando", "Cerrada" |
| Detalle de la fila | "3 comensales · Pagado $203.50 · Falta $379.50" (cerrada: "3 comensales · Pagado $583.00") |
| Botón de la fila | "Abrir" (nombre accesible: "Abrir Mesa 4") |

## Panel del mesero: marcar mesa como pagada y eliminar mesa (API v1.6)

| Dónde | Texto |
|---|---|
| Botón en la cuenta | "Marcar mesa como pagada" |
| Ayuda bajo el botón | "Si ya cobraste lo que falta en efectivo o con tarjeta, regístralo aquí." |
| Diálogo, título | "Marcar mesa como pagada" |
| Diálogo, monto | "Se registran $X como cobrados de forma tradicional." |
| Diálogo, aviso | "Ese dinero no pasa por CoDi. Confírmalo solo cuando ya lo tengas." |
| Diálogo, método (grupo de opciones) | "Cómo cobraste": "Efectivo", "Tarjeta" |
| Diálogo, confirmar / cancelar | "Ya cobré $X" / "Cancelar" |
| Aviso al registrar | "La mesa quedó pagada." |
| Error: mesa ya cerrada | "Esta mesa ya se cerró." |
| Error: sin comensales | "Esta mesa todavía no tiene comensales." |
| Botón en la cuenta y en cada fila de mesas recientes | "Eliminar mesa" / "Eliminar" (nombre accesible: "Eliminar Mesa 4") |
| Diálogo de eliminar, título | "¿Eliminar esta mesa?" |
| Diálogo de eliminar, texto | "Se borra Mesa 4 con sus platillos, comensales y cobros. No se puede deshacer." |
| Diálogo de eliminar, confirmar / cancelar | "Sí, eliminar mesa" / "Cancelar" |
| Aviso al eliminar | "Eliminaste Mesa 4." |
| Error: pagos reales de Pey | "Esta mesa tiene pagos reales de Pey y se conserva como registro." |
| Comensal, mesa eliminada (sustituye el título de "Mesa no encontrada") | "Esta mesa ya no existe" / "Pídele al mesero el QR de tu mesa." |
| Comensal, pagar con enlace (botón, misma pestaña) | "Pagar con mi banco" |
| Comensal, QR plegado (solo si el cobro trae QR además del enlace) | "Pagar desde otro dispositivo" |
| Comensal, aviso con enlace | "Paga antes de que se acabe el tiempo. Si pagas después, avísale al mesero." |
| Comensal, al volver del banco (`?pago=ok`) | "Estamos confirmando tu pago." / "Puede tardar unos segundos. No lo pagues otra vez." |
| Comensal, al volver sin pagar (`?pago=cancelado`) | "Cancelaste el pago." / "Puedes intentarlo otra vez." |
| Comensal, cobro vencido con enlace | "Si ya pagaste con el enlace, avísale al mesero: tu pago puede tardar en verse." |
| Error 502 sin URL pública configurada | "Falta configurar la URL pública de Mesa (MESA_URL_PUBLICA) para generar el enlace de pago." |

## Cobro por push CoDi (API v1.8)

| Dónde | Texto |
|---|---|
| Comensal, campo antes de pagar (con `inputmode=tel`) | "Tu celular (10 dígitos)" |
| Comensal, ayuda bajo el campo | "Te llegará una solicitud de pago CoDi en la app de tu banco. Solo se usa para enviarte este cobro." |
| Comensal, celular inválido | "Escribe los 10 dígitos de tu celular, sin el +52." |
| Comensal, título de la pantalla de espera | "Abre la app de tu banco y acepta la solicitud de $X" |
| Comensal, a quién se envió | "Enviado al ****1234" |
| Comensal, botón de reenvío (activo solo si la anterior venció o falló) | "Reenviar la solicitud" |
| Comensal, ayuda bajo el botón | "¿No te llegó? Cuando se venza podrás reenviarla. Si no la aceptas a tiempo, no se te cobra nada." |
| Comensal, solicitud vencida | "Tu solicitud venció" / "No se te cobró nada. Reenvíala para pagar tu parte." |
| Error: falta el celular | "Falta tu celular" / "Escribe los 10 dígitos de tu celular para enviarte la solicitud de pago. No se te cobró nada." |
| Error: Pey no pudo enviar al número | "No pudimos enviar la solicitud" / "No se te cobró nada. Revisa que sea el celular donde tienes CoDi activo, o prueba con otro número." |
| Error: reenviar con la solicitud vigente | "Tu solicitud sigue vigente" / "Ábrela en la app de tu banco. Si vence, podrás reenviarla." |
| Panel, nota de una fila pagada por enlace con comisión | "Pey cobró $X de comisión al pagador" |

## Recibos simbólicos (API v1.9)

| Dónde | Texto |
|---|---|
| Comensal, botón cuando su parte está pagada o cubierta | "Ver mi recibo" |
| Comensal, botón mientras se abre | "Abriendo tu recibo…" |
| Recibo, título (comensal) / (mesa, panel) | "Recibo de Mesa" / "Recibo de la mesa" |
| Recibo, aviso obligatorio | "Recibo de Mesa. No es un comprobante fiscal." |
| Recibo, botones (comensal) | "Guardar en PDF" / "Cerrar" |
| Recibo, botones (panel) | "Guardar o imprimir" / "Cerrar" |
| Recibo, con clave de rastreo de un pago CoDi | "El comprobante oficial de tu transferencia es el CEP de Banxico: consúltalo en https://www.banxico.org.mx/cep/ con la clave de rastreo." |
| Recibo, pago de Pey sin clave de rastreo | "El comprobante de tu transferencia está en la app de tu banco." |
| Recibo, pago de Pey con tarjeta y sin clave | "Tu banco emite el comprobante de tu pago con tarjeta." |
| Recibo, secciones | "Lo que consumiste", "Cómo se pagó", "Devoluciones", "Cobrado por medio" |
| Recibo, etiquetas de parte | "Solo tuyo" / "Compartido entre N" / "Para toda la mesa" / "Sin reclamar, entre N" |
| Recibo, medio de un enlace | "Enlace de pago" (con "pagado con CoDi" o "pagado con tarjeta" solo si Pey lo informa) |
| Recibo, parte cubierta | "Ana cubrió tu parte." / "El mesero cobró tu parte en efectivo." / "El mesero cobró tu parte en tarjeta." |
| Recibo, parte de $0 | "Tu parte fue de $0.00. No hubo cobro." |
| Recibo, devolución | "Pago repetido de $X. El mesero lo devuelve." / "Ya se devolvió." |
| Error: recibo sin pagar (409) | "Tu recibo estará listo cuando tu parte esté pagada o cubierta." |
| Error: recibo de mesa abierta (409) | "El recibo de la mesa estará listo cuando la mesa esté cerrada." |
| Panel, botones en una mesa cerrada | "Recibo de la mesa" / "Recibo de Ana" |
| Nombre sugerido del PDF | "Recibo Mesa <mesa> <nombre>" |

## Personalización del restaurante (menú del panel `/restaurante`)

| Dónde | Texto |
|---|---|
| Menú del panel, pestaña | "Personalización" |
| Título y presentación | "Personalización" / "Pon tu marca en la pantalla de pago de tus clientes: nombre, logo, colores, letras y forma. Lo que publiques se ve en toda la app sin reiniciar nada." |
| Sección de temas | "Temas" / "Elige un tema completo de un toque. Después puedes ajustar todo lo demás. Un tema no cambia tu nombre ni tu logo." |
| Etiqueta de contraste de un tema | "Contraste AA · Día 4.6:1 · Noche 6.5:1" |
| Nombre: etiqueta y ayuda | "Nombre del restaurante" / "De 1 a 40 caracteres, sin < ni >. No puede sugerir que eres Pey, CoDi o Banxico." |
| Nombre: errores | "Escribe el nombre de tu restaurante." / "Usa de 1 a 40 caracteres, sin < ni >." / "Ese nombre sugiere que Mesa es un producto oficial de Pey, CoDi o Banxico. Escribe el nombre de tu restaurante." |
| Logo: ayuda y botones | "PNG o SVG de hasta 200 KB. Lo guardamos en Mesa; no hace falta que lo alojes en ningún lado." / "Subir PNG o SVG" / "Quitar logo" |
| Logo: estados | "Logo actual." / "Logo nuevo, todavía sin publicar." / "Sin logo: se muestra solo el nombre." |
| Logo desde la página web | "Dirección de tu página web" / "Mesa busca el icono de tu página (favicon) y lo usa como logo. Solo direcciones https://." / "Usar el favicon de mi página" / "Usamos el icono de {sitio}." |
| Logo: errores de la descarga (mensajes fijos) | "Solo aceptamos direcciones seguras que empiezan con https://." / "Esa dirección no está permitida. Usa la de tu sitio web público." / "El sitio tardó demasiado en responder. Intenta otra vez o sube tu logo como archivo." / "No pudimos conectar con ese sitio. Revisa la dirección o sube tu logo como archivo." / "No encontramos un icono PNG o SVG en esa página. Sube tu logo como archivo." / "Hiciste muchos intentos seguidos. Espera un minuto." |
| Colores: ayuda | "Cada color de texto se revisa contra su fondo con el contraste WCAG AA (4.5:1). El aviso no bloquea: puedes guardar igual." |
| Contraste de un par (con icono y palabra) | "Cumple AA · 7.1:1" / "No cumple AA · 3.1:1" |
| Resumen de contraste | "Día: todo cumple AA." / "Noche: 2 combinaciones no cumplen AA (4.5:1). Puedes guardar, pero ese texto será difícil de leer." |
| Colores: botones | "Día" / "Noche" / "Restablecer al preset" |
| Tipografía | "Tipografía" / "Elige una de las 8 combinaciones: títulos y texto." |
| Forma de los widgets | "Rectangulares" / "Suaves" / "Redondeados" / "Muy redondeados" |
| Fondo de los widgets | "Sólidos" / "Translúcidos" / "Desenfoque (liquid glass)" / "Sin fondo" |
| Fondo "Desenfoque": ayuda | "Vidrio esmerilado con brillo suave. Si el navegador no lo soporta, se ve translúcido; con transparencia reducida, sólido." |
| Vista previa | "Vista previa del pago" / "Así verá tu cliente la pantalla de pago, con datos de ejemplo. No crea cobros ni llama al banco." / "Ocultar vista previa" / "Mostrar vista previa" |
| Acciones | "Guardar y publicar" / "Descartar cambios" / "Deshacer última publicación" / "Confirmar: volver a la versión anterior" |
| Estado de lo guardado | "Tienes cambios sin publicar. La vista previa los muestra, pero tus clientes todavía no los ven." / "Lo que ves está publicado." / "Todavía no publicas una personalización: se usa la marca del archivo del servidor." |
| Avisos | "Publicamos tu personalización. Ya se ve en toda la app." / "Volvimos a la versión anterior." / "No se publicó." / "Todavía no has publicado ninguna personalización." |
