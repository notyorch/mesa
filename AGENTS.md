# AGENTS.md — Contexto del proyecto Mesa

Este archivo es la fuente de contexto para cualquier agente de IA (Kiro, Claude u otro) y para cualquier persona del equipo que trabaje en este repositorio. Léelo completo antes de escribir código o documentación.

- **Versión actual:** 2.0 (15 de diciembre de 2026). Ver el historial de versiones al final de este archivo.
- **Última actualización:** 15 de diciembre de 2026, día de la demo (versión 0.0.1).
- **Cómo versionar:** cada vez que alguien (persona o agente) modifique este archivo, debe subir la versión y agregar una fila a la tabla de la sección 14, diciendo qué cambió. Cambios menores (redacción, ortografía) suben el segundo número (1.1 → 1.2). Cambios de reglas, alcance, roles o plan suben el primero (1.x → 2.0).
- **Estado del repo:** versión 0.0.1 en `main`: backend Node 24 + TypeScript + Fastify + SQLite, apps del comensal, mesero y restaurante, integración real con Pey. Ver `README.md` y `docs/`.
- **Idioma de trabajo:** español de México. La interfaz, la documentación y los commits van en español.
- **Regla de oro:** si algo de este archivo contradice lo que te piden, pregunta antes de seguir. Lo marcado como **Propuesto** o **Pendiente** no está decidido; no lo presentes como acuerdo.

---

## 1. Qué es Mesa

**Mesa** es una aplicación web para pagar entre todos en una comida en grupo. Cada comensal paga su parte con **CoDi**, y el mesero cobra y cierra **una sola cuenta**.

**Lema:** *Una cuenta, y cada quien paga lo suyo.*

**El problema.** Cuando un grupo come en un restaurante, la cuenta se complica: se pasan cinco tarjetas, alguien adelanta todo y el resto reembolsa después ("luego te pago"), y a veces alguien paga de más por entradas compartidas, propinas o centavos. El mesero tarda en dividir y cobrar, y la mesa tarda en cerrar.

**La solución.**
1. Cada comensal escanea el QR de la mesa y abre la cuenta en su celular, sin instalar app ni crear cuenta.
2. Toca lo que consumió. Un platillo puede ser de varias personas o de toda la mesa.
3. Revisa su total, con propina del 10% editable.
4. Paga con un cobro CoDi propio (por QR, notificación push o enlace).
5. El mesero ve en una sola pantalla quién ya pagó y cuánto falta. La mesa se cierra cuando se cubre el 100%.

**Para quién.** Los comensales, el mesero y el restaurante. El restaurante cobra por CoDi sin cambiar su caja ni su forma de trabajar.

**Qué NO es.** No es un punto de venta (POS), no reemplaza a Soft Restaurant ni a ningún sistema de caja, y no es un sistema de crédito: nadie adelanta dinero y la cuenta debe cerrarse al 100%.

---

## 2. El hackatón

**Hackatón México 2026** es un hackatón abierto de cuatro semanas para crear nuevas experiencias de pago con **CoDi** (el sistema de transferencias bancarias instantáneas de México) y el **API de Pey**. Mesa compite en él.

- **Fechas:** abrió el 14 de noviembre de 2026. **Entrega: 15 de diciembre de 2026, 23:59 (hora de CDMX).** Resultados: 19 de diciembre.
- **Organizan:** SpaceXAI, Pey y AI Builders México. Apoyan SEDECO y Utopía. Entre los mentores hay gente de Scale AI, ADTD, OpenBank y Primero AI.
- **Premios:** más de 1 millón de pesos en valor (créditos de herramientas de IA, créditos de nube y premios en efectivo). El detalle por premio está por anunciarse.
- **Categorías (cuatro):** negocios que cobran y entregan; servicios que se activan automáticamente tras un pago; experiencias para demos en vivo; herramientas de coordinación y control para negocios. Mesa encaja en la primera y en la cuarta.
- **Participantes:** 1,936 al 8 de diciembre, según se comentó en la llamada del equipo.
- **Equipos:** de 1 a 10 personas. La lista de integrantes se congela al cierre de postulación y solo puede reducirse.
- **Fuentes oficiales:** https://hackatonmexico.com/ y https://hackatonmexico.com/reglas (leídas el 8 de diciembre de 2026). Ante cualquier duda, el reglamento del sitio manda sobre este archivo.

### 2.1 Cómo evalúan (calificación de 1 a 10, ponderada)

| Criterio | Peso | Cómo responde Mesa |
|---|---|---|
| Uso de CoDi y del API de Pey | 30% | Un cobro CoDi por comensal y webhooks de estatus que cierran la mesa |
| Impacto y relevancia | 25% | Problema cotidiano de restaurantes y grupos |
| Ejecución técnica | 15% | Flujo completo funcionando en producción |
| Experiencia y diseño | 15% | Escanear, tocar y pagar, sin instalar nada; simple, rápido y seguro |
| Originalidad | 15% | Reclamo por platillo y regla de cierre de la mesa |

**Desempates:** primero el puntaje de uso de CoDi y API, luego el de impacto, y después decide la presidencia del Jurado.

### 2.2 Qué hay que entregar (en el Portal, antes del 15 de diciembre a las 23:59 CDMX)

**Obligatorio:**
- Nombre y descripción de hasta **500 palabras** que explique cómo usa el API de Pey.
- **Demo pública** accesible sin invitación. Si pide inicio de sesión, incluir credenciales de prueba.
- **Video de máximo 3 minutos** del flujo completo de cobro CoDi: desde que el proyecto genera el Mensaje de Cobro CoDi hasta que reacciona al resultado. Debe verse funcionando; no se exige calidad profesional.
- **Declaración de componentes previos y de terceros.**
- **Instrucciones de prueba** de hasta 1000 palabras.
- **Lista final de integrantes**, que debe coincidir con la del Portal.

**Opcional:** repositorio, presentación o pitch deck, sitio, métricas y testimonios.

El Jurado puede pedir una demo en vivo o por videollamada de hasta 20 minutos (reglas, sección 11.6). Una presentación no es obligatoria.

**Detalles que importan para la entrega** (https://hackatonmexico.com/reglas, leídas el 8 de diciembre de 2026):
- Participamos **a distancia**. Asistir en persona no es obligatorio ni da ventaja (sección 5.2).
- Video, descripción e instrucciones van en **español o inglés** (6.7).
- El video debe ser **público o accesible por enlace** (10.1.3) y seguir disponible al menos hasta los resultados; recomiendan mantenerlo hasta el 31 de enero de 2027 (10.5). El reglamento no dice en qué plataforma subirlo.
- Toda persona identificable que salga en los materiales debe dar su **consentimiento** (9.5).
- La declaración de componentes debe decir qué existía antes y qué se hizo durante el hackatón. El uso de IA no se declara (9.2 y 9.3).
- Una entrega incompleta, o con demo o video que no funcionen al cierre, **cuenta como no entregada** (10.3).
- El acceso productivo al API se pide en el Portal y **no está garantizado antes del cierre** (8.2): hay que pedirlo ya.

**Enfoque del video (Isa):** animación con three.js y voz en off encima. La animación puede explicar el problema y la idea, pero el video **debe mostrar el flujo real funcionando** (cobro CoDi generado por Mesa, pago y reacción al webhook), grabado de pantalla o celular, no simulado.

### 2.3 Reglas técnicas y de negocio del reglamento (no negociables)

- El proyecto debe integrar el API de Pey de forma **funcional y demostrable**. Como mínimo debe generar un **Mensaje de Cobro CoDi** (QR, notificación push o enlace de pago) y **reaccionar a su resultado**, por ejemplo con webhooks de estatus.
- **Las integraciones simuladas o decorativas no cumplen.** El proyecto debe funcionar en el **ambiente productivo** para ser considerado.
- Las credenciales del API pertenecen a **un integrante mayor de edad**. No se comparten ni se usan en otro proyecto.
- Están prohibidos los proyectos que revendan el acceso al API o compitan con él, y eludir los límites de uso.
- El nombre del proyecto no puede sugerir que es un producto oficial de Pey o de Banco de México.
- Algunos giros (juegos con apuesta, remesas, farmacias, entidades financieras, entre otros) están prohibidos o requieren autorización previa por escrito de Pey. No diseñes ni demuestres Mesa para esos giros.

---

## 3. Reglas de negocio de Mesa ("La regla de la mesa")

La cuenta de una mesa **se cierra al 100%**. Si no, Mesa se convertiría en un sistema de crédito. Esta sección es la especificación que debe seguir la lógica de cobro.

### 3.1 Entidades

- **Mesa:** una cuenta abierta por el mesero, con un total (o una lista de artículos) y un QR.
- **Artículo:** un platillo o bebida con un monto.
- **Comensal:** una persona que se une a la mesa escaneando el QR.
- **Reclamo:** la relación entre un comensal y un artículo que consumió.
- **Cobro:** un Mensaje de Cobro CoDi con monto fijo, generado para un comensal.

### 3.2 Reglas

| # | Regla | Estado |
|---|---|---|
| R1 | **Reclama lo tuyo.** Un artículo reclamado por *k* comensales se divide en partes iguales solo entre esos *k*. | Acordado |
| R2 | **Para toda la mesa.** Hay una sección para lo que comparte toda la mesa (por ejemplo, una entrada), en la que entran todos los comensales. | Acordado (idea de Bella) |
| R3 | **Lo que nadie reclama** se reparte en partes iguales entre todos los comensales de la mesa. | Acordado |
| R4 | **Propina:** 10% del consumo de cada comensal, **editable** (puede subir, bajar o ser cero). Va en el mismo cobro. Antes de pagar, el comensal ve su subtotal (consumo) y su total (consumo más propina). | Acordado |
| R5 | **Un cobro CoDi por comensal**, con monto fijo. | Acordado |
| R6 | **Cierre:** la mesa se cierra solo cuando los cobros confirmados suman el total de la cuenta más las propinas. | Acordado |
| R7 | **Faltante:** si un cobro sigue sin pagarse a los **10 minutos**, Mesa lo cancela. Cualquier comensal de la mesa puede cubrir esa parte con un toque. Si nadie lo cubre, el mesero cobra solo ese faltante de la forma tradicional (efectivo o tarjeta). El restaurante nunca queda peor que hoy. | Acordado; requiere validar que Pey permita cancelar o expirar un cobro |
| R8 | **Redondeo:** el centavo sobrante lo absorbe el primero que reclamó el artículo. | Propuesto |
| R9 | **Bloqueo al confirmar:** el comensal edita su selección libremente y toca "Listo". Ahí se genera su cobro y su selección queda bloqueada. Si algo cambia después, se cancela el cobro y se genera otro. | Propuesto |

### 3.3 Pendientes de esta regla

- **Ajustar la regla del faltante "desde el inicio":** acordaron que cada platillo tenga dueño desde que se pide, pero no se definió cómo. Hoy se reclama al final.
- **Cubrir a otro vs. "nadie adelanta":** si un comensal cubre la parte de otro (R7), surge una deuda privada entre ellos ("luego me lo pagas"). Eso contradice el diferenciador "nadie adelanta, sin reembolsos". Hay que decidir cuál de los dos se queda o cómo se redacta.
- **Ventana de 10 minutos:** es una propuesta; puede cambiar según lo que permita el API de Pey.

### 3.4 Ejemplo con números (úsalo como caso de prueba)

Mesa de tres personas, con montos inventados:

| Artículo | Lo reclama | Monto |
|---|---|---|
| Tacos | Ana | $120 |
| Hamburguesa | Beto | $150 |
| Ensalada | Carla | $110 |
| Nachos | Ana y Beto | $90 |
| Postre | Nadie (los 3) | $60 |
| **Total de la cuenta** | | **$530** |

| Persona | Consumo | Propina 10% | Paga |
|---|---|---|---|
| Ana | $185.00 | $18.50 | $203.50 |
| Beto | $215.00 | $21.50 | $236.50 |
| Carla | $130.00 | $13.00 | $143.00 |
| **Mesa** | **$530.00** | **$53.00** | **$583.00** |

Cálculo de Ana: tacos $120 + mitad de nachos $45 + un tercio del postre $20 = $185; propina $18.50; total $203.50. Los nachos salen a $45 por persona y el postre sin reclamar a $20 por persona.

---

## 4. Producto y alcance de la versión del hackatón

### 4.1 Entra

- **Panel del mesero** (web o tablet) para abrir la mesa, capturar la cuenta y ver el estado de cada pago. No es un POS.
- **Web móvil del comensal** con QR de mesa: reclamar platillos, compartir, propina y pago.
- **Un cobro CoDi por comensal** con webhooks de estatus.
- **Cierre de mesa** y regla del faltante.

### 4.2 Se queda fuera (puede mencionarse como siguientes pasos)

- Integración con cajas registradoras (POS). La idea es que Mesa sea un complemento que funcione con cualquier POS sin cambiar su proceso de cobro.
- App nativa y cuentas de usuario.
- Facturación y reportes. Podrían entrar solo si se termina todo lo demás.
- Escaneo del ticket con IA: puede elevar mucho los costos de producción.

### 4.3 Principios de producto

- **Funcional antes que atractivo.** Hay poco tiempo; lo que se entregue debe funcionar de punta a punta en producción.
- **Lo más simple posible** para el comensal y para el restaurante. Debe verse como una alternativa más rápida que lo que existe.
- **Sin app, sin cuenta, sin instalación** para el comensal.
- **Mínimo viable si el tiempo aprieta:** un cobro CoDi, un webhook, una mesa.

### 4.4 Demo

Una mesa **interna** de 3 o 4 personas pagando de verdad con CoDi, con montos pequeños de $1 o $2 que luego se devuelven. La demo debe ser pública y funcionar en producción.

---

## 5. Arquitectura

**Stack: por definir.** No inventes ni asumas tecnologías; propón y confirma con Jorge antes de fijar algo.

**Flujo técnico mínimo** (el que debe mostrar el video):

1. **Generar el cobro:** Mesa genera el Mensaje de Cobro CoDi para un comensal por medio del API de Pey → el comensal lo recibe por QR, notificación push o enlace → paga desde su banco.
2. **Reaccionar al resultado:** CoDi confirma el pago → Pey avisa a Mesa por webhook de estatus → Mesa actualiza la cuenta → el panel del mesero muestra la mesa pagada.

**Diseño de interfaz:** todo lo visual sigue el **brandbook** en [`diseno/README.md`](diseno/README.md): tokens, componentes, textos y accesibilidad. Las dos apps cargan `diseno/tokens.css`, `diseno/bundle.css` y `diseno/bundle.js` sin copiarlos. No inventes colores, tamaños, textos ni componentes fuera de ahí.

**Piezas:**
- Web móvil del comensal (Bella).
- Panel del mesero en web o tablet, con actualización en tiempo real (David).
- Backend de Mesa que guarda las mesas, aplica las reglas de la sección 3 y habla con Pey (Jorge).
- Receptor de webhooks de Pey.

**Dominio previsto:** `mesa.ichkin.com` (Jorge compra `ichkin.com`). Hosting por definir junto con el stack.

**Notas para quien integre con Pey:**
- **Documentación oficial:** https://docs.pey.mx (enlazada desde la sección 8 de las reglas). Hay un OpenAPI en https://docs.pey.mx/openapi.json. **No inventes endpoints, campos ni comportamientos:** léela y cita la fuente.
- Primera lectura de la portada de la documentación, del 8 de diciembre de 2026 y **por verificar en detalle**:
  - Hay cobros CoDi por QR (`POST /codi/qr`) y por notificación push (`POST /codi/pn`), y links de pago.
  - Los webhooks siguen el estándar Standard Webhooks, con el encabezado `webhook-signature`. Un ejemplo de evento es `codi.qr.payment_received`.
  - Solo hay ambiente de **producción** (`api.pey.mx`); el de pruebas aparece como "Próximamente". Recomiendan probar con montos como $0.01 MXN.
- Hay que confirmar si un cobro CoDi se puede **cancelar o expirar** (lo necesita R7). El ejemplo de QR trae un campo `expiration`, pero no se ha confirmado su unidad ni qué pasa al vencer, ni si existe un endpoint para cancelar.
- Las credenciales de producción pertenecen a un integrante mayor de edad. Nunca van en el repositorio.

---

## 6. Equipo y roles

Acordado en la llamada del 8 de diciembre de 2026. Cada quien se identifica en GitHub con su propio usuario y se coordina por el grupo del equipo.

| Persona | GitHub | Rol |
|---|---|---|
| **Jorge** (Jorge Enrique) | `notyorch` | Integración con la API de Pey (cobros CoDi y webhooks); backend; repositorio y flujo de trabajo en GitHub; coordinación |
| **Bella** (Isabella Cuevas) | `Bellapon` | Interfaz web móvil del comensal (escaneo de QR, selección de platillos y pago) |
| **David** (David Martín) | `cr4ck3r-ssh` | Panel web o de tablet para el mesero (gestión y estado de la cuenta) |
| **Isa** (Isabella Morales) | `isabellamorales2079-dot` | Video demostrativo de 3 minutos (three.js y voz en off) y pitch de presentación |

Ojo: hay dos Isabellas. En este repo, **Bella** es Isabella Cuevas y **Isa** es Isabella Morales.

---

## 7. Plan (8 al 15 de diciembre de 2026)

| Fecha | Qué |
|---|---|
| 8 y 9 dic | Credenciales de Pey y primer cobro CoDi real de prueba |
| 10 dic | Flujo del comensal: QR, reclamar y propina (Bella) |
| 11 dic | Cobros por comensal y webhooks de estatus (Jorge) |
| 12 dic | Panel del mesero (David) y regla del faltante |
| 13 dic | Prueba interna con una mesa, montos de $1 o $2, y pulido de la demo |
| 14 dic | Video de 3 minutos (Isa), descripción, instrucciones de prueba y entrega |
| 15 dic | Colchón, solo si algo se atrasa. Límite: 23:59 CDMX |

Jorge avisa el 9 de diciembre cómo va la integración con Pey para que arranquen las interfaces. La intención es entregar el 14 y dejar el 15 de colchón.

---

## 8. Competencia y diferenciadores

### 8.1 Lo que ya existe

| Categoría | Ejemplos | Qué hacen | Qué no resuelven |
|---|---|---|---|
| Apps entre amigos | Splitwise, BBVA "Grupo de gastos" | Dividen el gasto entre personas | Alguien adelanta y el resto reembolsa; el restaurante no participa |
| Pago en mesa ligado a un POS | Toast, Square, SpotOn, Qlub | Dividen la cuenta y cobran desde el celular | Cada una vive dentro de su propio POS o proveedor |
| Software de división para terminales | Pacto (México) | Divide la cuenta entre comensales; los bancos lo integran en sus terminales | Depende de la terminal del banco; no vimos que use CoDi |

Revisión rápida del 8 de diciembre de 2026, no un estudio de mercado. Según Jorge, en Yucatán el POS más usado es Soft Restaurant; no se ha verificado si tiene una función de este tipo.

### 8.2 Qué hace distinta a Mesa

1. **CoDi por comensal.** Cada quien paga su parte con su propio cobro CoDi. En la revisión no encontramos otra solución de división de cuenta que cobre a cada comensal con CoDi.
2. **Sin app ni cuenta.** Escanea un QR y paga desde la app de su banco.
3. **Sin integrar POS.** Funciona en cualquier restaurante sin cambiar su caja.
4. **Una sola cuenta.** El mesero ve toda la mesa y su estado en una pantalla.
5. **Regla de faltante.** Si alguien no paga, la mesa cae al cobro tradicional.
6. **Nadie adelanta.** Cada quien paga en el momento (ver el pendiente de la sección 3.3).

**Sé honesto en el pitch:** dividir por artículo con QR ya existe. La ventaja de Mesa es CoDi por comensal, no depender de un POS y la regla de cierre. Que CoDi le cueste menos al restaurante que la tarjeta es una hipótesis **por validar**; no la presentes como un hecho.

Fuentes: ayuda de Toast, Square y SpotOn; Qlub; Xataka (BBVA Grupo de gastos); Expansión (Pacto).

---

## 9. Riesgos y pendientes

| Riesgo o pendiente | Qué hacemos |
|---|---|
| Credenciales y cuenta de cobro en producción | Ajustarlas en los primeros días. Todos son mayores de edad, como pide el reglamento |
| Un cobro CoDi puede no poder cancelarse o expirar | Jorge revisa la documentación; si no se puede, ajustar la regla de 10 minutos |
| Dinero real en la demo | Demo interna con montos de $1 o $2 que se devuelven |
| Poco tiempo | Que funcione antes que lucir: un cobro, un webhook, una mesa |
| Regla del faltante "desde el inicio" | Definir cómo cada platillo tiene dueño desde que se pide |
| Cubrir a otro vs. "nadie adelanta" | Decidir y alinear regla, pitch y diferenciadores |
| CoDi vs. tarjeta en costo para el restaurante | Validar antes de afirmarlo |
| Acceso productivo al API no garantizado antes del cierre | Pedirlo en el Portal de inmediato |
| No hay ambiente de pruebas en Pey | Probar en producción con montos mínimos; usar dobles de prueba solo en desarrollo |

---

## 10. Cómo trabajar en este repositorio

- **Repositorio:** https://github.com/notyorch/mesa (público). Rama principal: `main`. Lo administra Jorge.
- **Tareas = issues de GitHub.** Jorge asigna el trabajo como issues. Antes de empezar, revisa los que tienes asignados: `gh issue list --assignee @me`.
- **GitHub CLI:** instálalo (en Windows: `winget install --id GitHub.cli --source winget`) e inicia sesión con `gh auth login` (github.com, HTTPS, autenticación por navegador). Así Kiro u otro agente puede leer los issues y el contexto del proyecto.
- **Convenciones (confirmadas por Jorge, 8 dic):** una rama por issue (`issue-<número>-<descripcion-corta>`), commits en español que mencionen el issue (`Refs #12`), y pull request a `main`. Desde el 15 dic (día de la demo) Jorge quitó el requisito de revisión por otra persona: cualquier integrante puede fusionar su PR cuando el CI (tipos y pruebas) pasa.
- **Al probar una interfaz:** levanta el proyecto, pide la URL o el puerto local, revisa cómo se ve y pide cambios de uno en uno.
- **Contexto de la llamada:** las notas, transcripciones y archivos de traspaso (como `contexto.md`) se comparten con el equipo; no se suben a este repositorio. `contexto.md` está en `.gitignore`.

---

## 11. Reglas para agentes de IA

**Hazlo:**
- Lee este archivo y los issues asignados antes de proponer cambios.
- Respeta la sección 3: las reglas de cobro son el corazón del producto. Cualquier cálculo debe poder reproducir el ejemplo de la sección 3.4.
- Escribe pruebas para las reglas de cobro (R1 a R9), empezando por el ejemplo de Ana, Beto y Carla.
- Mantén una lista de **componentes de terceros** (librerías, servicios, plantillas) mientras trabajas: es un entregable obligatorio del hackatón.
- Cita la fuente cuando afirmes algo del API de Pey o del reglamento.
- Mantén la interfaz del comensal simple: pocos toques, móvil primero, sin instalación.
- En cualquier interfaz, sigue [`diseno/README.md`](diseno/README.md): solo `var(--token)`, estados con icono y palabra, textos copiados de `diseno/contenido.md` y la lista de revisión de su sección 10 antes de abrir un PR.

**No lo hagas:**
- **No subas secretos al repo** (credenciales de Pey, tokens, `.env`). El repositorio es **público**. Usa variables de entorno y un `.gitignore` desde el primer commit.
- **No simules la integración con Pey en lo que se muestre como demo.** Para desarrollo puedes usar dobles de prueba, pero la demo debe usar cobros CoDi reales en producción.
- No uses las credenciales de Pey en otro proyecto ni las compartas.
- No inventes endpoints, campos, cifras ni funciones de otras plataformas. Si no lo sabes, dilo y márcalo como pendiente.
- No des al proyecto un nombre ni un diseño que sugiera ser un producto oficial de Pey o de Banco de México.
- No ofrezcas Mesa para giros prohibidos por el reglamento.
- No agregues funciones fuera del alcance de la sección 4 sin acordarlo con Jorge.

---

## 12. Glosario

- **CoDi:** sistema de cobros y transferencias bancarias instantáneas de México, operado con Banco de México.
- **Pey:** plataforma de pagos cuyo API es obligatorio en el hackatón; funciona como un servicio de pagos para México, parecido a Stripe en su propósito.
- **Mensaje de Cobro CoDi:** solicitud de pago que el proyecto genera y que el cliente recibe por QR, notificación push o enlace.
- **Webhook:** aviso automático que Pey envía a Mesa cuando cambia el estatus de un cobro.
- **POS:** punto de venta; el sistema de caja del restaurante, donde se registran órdenes y ventas.
- **Comensal:** persona que come y paga en la mesa.
- **Reclamo:** marcar que un artículo es tuyo (o compartido con otras personas).
- **Faltante:** parte de la cuenta que no se ha pagado al cumplirse el plazo.
- **Mesa:** tanto el producto como la cuenta de una mesa del restaurante.

---

## 13. Registro de decisiones

| Fecha | Decisión |
|---|---|
| 2026-12-08 | El proyecto se llama **Mesa** y se hace en equipo para Hackatón México 2026 |
| 2026-12-08 | Reclamo por platillo; los compartidos pueden ser de varias personas o de toda la mesa |
| 2026-12-08 | Propina de 10% del consumo, editable por cada comensal |
| 2026-12-08 | La mesa se cierra al 100%; lo no reclamado se reparte entre todos |
| 2026-12-08 | Faltante: 10 minutos, cancelar, que otro cubra y, si nadie, cobro tradicional |
| 2026-12-08 | Mesa funciona sin integración con POS |
| 2026-12-08 | Roles: Jorge (Pey), Bella (web del comensal), David (panel del mesero), Isa (video y pitch) |
| 2026-12-08 | Demo interna con montos de $1 o $2 |
| 2026-12-08 | El 15 de diciembre es colchón; la entrega objetivo es el 14 |

---

## 14. Historial de versiones de este archivo

Agrega una fila nueva al final con cada modificación. No borres filas anteriores.

| Versión | Fecha | Quién | Qué se modificó |
|---|---|---|---|
| 1.0 | 2026-12-08 | Claude, a petición de Jorge | Creación del archivo: qué es Mesa, hackatón (criterios, entregables, reglas), regla de la mesa con ejemplo, alcance, arquitectura, roles, plan, competencia, riesgos, flujo de trabajo con GitHub, reglas para agentes, glosario y registro de decisiones |
| 1.1 | 2026-12-08 | Claude, a petición de Jorge | Se agregó este historial de versiones (sección 14), el número de versión en el encabezado y la regla de cómo versionar |
| 1.2 | 2026-12-08 | Claude, a petición de Jorge | Se agregaron los usuarios de GitHub del equipo, el enfoque del video de Isa, los detalles del reglamento sobre la entrega a distancia, la primera lectura de la documentación de Pey, el dominio previsto y dos riesgos nuevos (acceso productivo y falta de ambiente de pruebas) |
| 1.3 | 2026-12-08 | Claude, a petición de Jorge | Se agregó la referencia al brandbook y al sistema de diseño en `diseno/` (sección 5) y la regla de seguirlo en toda interfaz (sección 11) |
| 1.4 | 2026-12-08 | Kiro, a petición de Jorge | Se confirmaron las convenciones de trabajo de la sección 10 (rama por issue, commits con `Refs #n`, PR revisado por otra persona) y se actualizó el estado del repo |
| 2.0 | 2026-12-15 | Kiro, a petición de Jorge | Se quitó el requisito de que otra persona revise cada PR antes de fusionar a `main` (sección 10); el CI con tipos y pruebas queda como condición. Primera versión publicada: 0.0.1 |
