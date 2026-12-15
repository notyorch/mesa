# Guion del video para Blender (versión de 2:53)

Reemplaza el enfoque de three.js (que queda como respaldo en `guion.md`). La animación la hace Jorge en Blender 3D; Bella graba la voz en off; el resto es grabación real del flujo de hoy. Fuentes: `AGENTS.md` (§1, §2.1, §2.2, §8.2), `diseno/README.md` (sección 6 y «Para Isa»), `docs/entrega/descripcion.md` y la sección Pey del `README.md`.

**Duración total: 2:53 (173 s = 5190 frames a 30 fps).** Margen de 7 s bajo el límite de 3:00 y bajo el tope de 2:55 pedido. Medir el archivo final, no el guion.
**Demo real: 118 s (68 % del video)** (escenas 4.1 a 4.7, incluida la marca de ejemplo). Animación en Blender: 55 s.

## Qué cambió frente al guion de three.js

- Animación en Blender (render a video), no three.js. Ya no hay tipografía en `troika-three-text`; el texto 3D usa las mismas fuentes (ver `blender-escenas.md`).
- El flujo real es **push CoDi**: el comensal escribe su celular, le llega una solicitud de pago en la app de su banco y la acepta. No hay QR de pago ni enlace en la demo.
- Mesa confirma por webhook de Pey o por consulta de respaldo, cierra la mesa, y hay un **recibo simbólico** (animación de ticket impreso, se guarda en PDF). No es una factura.
- Pagos reales de **$0.05 o $1**.
- Voz: Bella (`voz-bella.md`). Está contada a 150 palabras por minuto.

## Marcas

- **[BLENDER]** escena 3D renderizada, con voz en off. **[REAL]** grabación de pantalla o celular del flujo en producción; nada simulado.
- **[CONFIRMAR EN LA PRUEBA REAL]** depende de algo que aún no se ha confirmado con un pago real. No se da por bueno hasta grabarlo.

## Estructura

| # | Bloque | Inicio | Duración | Frames | Tipo | Palabras de voz |
|---|---|---|---|---|---|---|
| 1 | Gancho | 0:00 | 6 s | 180 | BLENDER | 11 |
| 2 | Problema | 0:06 | 12 s | 360 | BLENDER | 24 |
| 3 | Idea | 0:18 | 13 s | 390 | BLENDER | 29 |
| 4.1 | El mesero abre la mesa | 0:31 | 12 s | 360 | REAL | 17 |
| 4.2 | Los comensales reclaman | 0:43 | 20 s | 600 | REAL | 25 |
| 4.3 | Tu total y tu propina | 1:03 | 14 s | 420 | REAL | 23 |
| 4.4 | La solicitud llega a tu banco | 1:17 | 26 s | 780 | REAL | 28 |
| 4.5 | Mesa reacciona | 1:43 | 16 s | 480 | REAL | 27 |
| 4.6 | Cierre de mesa y recibo | 1:59 | 18 s | 540 | REAL | 39 |
| 4.7 | Tu marca | 2:17 | 12 s | 360 | REAL | 23 |
| 5 | Por qué importa | 2:29 | 14 s | 420 | BLENDER | 31 |
| 6 | Cierre | 2:43 | 10 s | 300 | BLENDER + REAL opcional | 17 |
| | **Total** | | **173 s** | **5190** | | **294** |

Check: 6 + 12 + 13 + 118 + 14 + 10 = 173 s. Real: 118 / 173 = 68.2 %.

## Reglas de estilo

- Voz amistosa, tuteo, frases cortas. Juguetona al celebrar, **sobria al hablar de dinero**: montos exactos y sin exclamaciones.
- Paleta del brandbook: uva protagonista; rosa, alberca y mango para formas y fondo. **El limón solo cuando alguien paga** (primera vez: escena 4.5, salvo la animación final del cierre).
- Formas redondas con contorno oscuro y sombra dura, sin degradados. Rebote corto en lo que aparece.
- Sin logos, colores ni tipografía de CoDi, Pey o Banxico. Se nombran solo en la voz o como texto. (La app del banco puede mostrar marcas ajenas: ver 4.4.)
- Montos como `$203.50`, con dos decimales. Textos de pantalla copiados de `diseno/contenido.md`; los de la interfaz real se graban tal cual.
- Sin métricas ni testimonios inventados. No se afirma que CoDi cueste menos que la tarjeta, ni «nadie adelanta», ni «sin reembolsos».

---

## Escena 1. Gancho · 0:00 · 6 s (180 frames) · [BLENDER]

### (a) Voz · 11 palabras · ~4.4 s de lectura

> ¿Cuántas tarjetas se pasan en tu mesa … cuando llega la cuenta?

Tono: juguetón, con una sonrisa; pregunta directa.

### (b) Pantalla

[BLENDER]

### (c) Escena 3D

- **Objetos y paleta:** Fondo mango `#ffc233` liso. Cinco tarjetas de pago (losetas redondeadas, grosor 0.6 cm) en uva `#6a2bd8`, rosa `#ff4f96`, alberca `#3d7bff`, blanco `#ffffff` y tinta `#1c1233`, sin logos ni números. Un centro de mesa vacío (disco blanco).
- **Cámara:** Plano cenital (de arriba), lente 50 mm, fijo. Empuje lento de 5 % hacia el centro en toda la escena.
- **Duración:** 180 frames a 30 fps (6 s).
- **Qué se anima:** Las 5 tarjetas entran volando desde los bordes con rebote corto (sobrepaso de 8 % y asentamiento en 6 frames), se amontonan y se atoran unas con otras, sacudida corta. Rótulo «La cuenta. Cinco tarjetas. Un lío.» en Bricolage 800, tinta, entra con rebote en el frame 60. Corte seco al final.

---

## Escena 2. Problema · 0:06 · 12 s (360 frames) · [BLENDER]

### (a) Voz · 24 palabras · ~9.6 s de lectura

> Comes con amigos y, al final, alguien tiene que dividir todo. Unos adelantan, otros dicen «luego te pago». … Y la mesa tarda en irse.

Tono: cercano, un poco cansado; sin dramatizar.

### (b) Pantalla

[BLENDER]

### (c) Escena 3D

- **Objetos y paleta:** Mesa redonda vista desde arriba (disco blanco con contorno tinta), cinco avatares (cápsulas con cabeza esférica, colores uva, rosa, alberca, mango, blanco), una tarjeta, un papelito de cuenta y un reloj de pared o de pulsera (esfera blanca, manecillas tinta). Paleta apagada: fondo `#ddd3ee`, formas `#564c6e` y `#ece4fa`, un solo toque de uva `#6a2bd8`. **Sin limón.**
- **Cámara:** Plano cenital, lente 35 mm, con deriva lenta en círculo de 10° alrededor de la mesa. Termina en un primer plano suave del papelito y el reloj.
- **Duración:** 360 frames a 30 fps (12 s).
- **Qué se anima:** Una tarjeta pasa de mano en mano (arco con rebote). Un avatar «adelanta» y otro encoge los hombros (rotación de cabeza y torso). El papelito se tacha y se reescribe (texto que se borra y reaparece, cifras sin sentido: no usar montos reales aquí). El reloj gira rápido todo el tiempo. Al final un bostezo: la mesa sigue llena.

---

## Escena 3. Idea · 0:18 · 13 s (390 frames) · [BLENDER]

### (a) Voz · 29 palabras · ~11.6 s de lectura

> Mesa es una sola cuenta para toda la mesa. Escaneas el QR, tocas lo que te comiste y pagas tu parte con CoDi. Sin instalar nada, sin crear cuenta.

Tono: juguetón, con energía; aquí se presenta Mesa.

### (b) Pantalla

[BLENDER]

### (c) Escena 3D

- **Objetos y paleta:** Fondo `#f6f1ff`. Mesa redonda blanca con contorno tinta. Tres celulares (losetas verticales, bisel redondo, pantalla uva `#6a2bd8` con tres franjas rosa, alberca y mango como «platillos»), un QR hecho de cubos negros sobre cuadro blanco (patrón de adorno, **no** debe ser un QR real) y tres avatares. Texto 3D: «Mesa», lema «Una cuenta, y cada quien paga lo suyo.» con «cada quien paga lo suyo» resaltado en mango `#ffc233`.
- **Cámara:** Plano medio frontal con ligera elevación, lente 50 mm. Empuje lento al QR y luego retroceso a plano general para los tres pasos.
- **Duración:** 390 frames a 30 fps (13 s).
- **Qué se anima:** La palabra «Mesa» cae con rebote. El lema aparece palabra por palabra. Tres losetas de pasos entran con rebote: «Escanea el QR», «Toca lo tuyo», «Paga con CoDi» (texto, sin logo). Los celulares flotan 4 cm y rotan 6° en bucle suave. **Sin limón.**

---

## Escena 4.1. El mesero abre la mesa · 0:31 · 12 s (360 frames) · [REAL]

### (a) Voz · 17 palabras · ~6.8 s de lectura

> Esto es en vivo. El mesero abre la mesa, captura la cuenta, y le sale un QR.

Tono: natural, en vivo.

### (b) Pantalla

[REAL]

### (d) Qué se graba

Panel del mesero en tablet o laptop (horizontal). Pantalla completa del panel: abrir mesa, capturar 2 o 3 artículos de la prueba, aparece el QR de la mesa y «Falta» con el total completo. Montos pequeños (la cuenta total de la prueba es de centavos o pocos pesos: ver `tomas.md`).

Tomas: T1 (ver `tomas.md`). Duración útil en el video: 12 s; se graban más segundos para editar.

---

## Escena 4.2. Los comensales reclaman · 0:43 · 20 s (600 frames) · [REAL]

### (a) Voz · 25 palabras · ~10.0 s de lectura

> Cada quien escanea y toca lo suyo. … Si un platillo es de dos, se divide entre los dos. Lo de toda la mesa, entre todos.

Tono: juguetón: es la parte divertida de tocar y elegir.

### (b) Pantalla

[REAL]

### (d) Qué se graba

Celular A (vertical): escanea el QR de la pantalla del mesero con la cámara, entra a «¡Hola! Estás en la Mesa …» y toca sus platillos. Un platillo se comparte con la persona B y otro se manda a «Para toda la mesa». Pantalla dividida con el celular B para ver que son dos personas.

Tomas: T2, T3, T4 (ver `tomas.md`). Duración útil en el video: 20 s; se graban más segundos para editar.

---

## Escena 4.3. Tu total y tu propina · 1:03 · 14 s (420 frames) · [REAL]

### (a) Voz · 23 palabras · ~9.2 s de lectura

> Ves tu consumo, la propina sugerida del diez por ciento, que puedes cambiar, y tu total. Al tocar «Listo», Mesa genera tu cobro.

Tono: sobrio: aquí hay dinero; montos exactos, sin exclamaciones.

### (b) Pantalla

[REAL]

### (d) Qué se graba

Celular A: «Tu total» con subtotal, propina del 10 % editable (cambiar y regresar) y total. Primer plano del monto, sin exclamaciones. Toca «Listo» y aparece el campo «Tu celular (10 dígitos)». **Por privacidad se escribe un número de prueba o se difumina el campo en edición**: nunca se muestra el celular real completo.

Tomas: T5, T6 (ver `tomas.md`). Duración útil en el video: 14 s; se graban más segundos para editar.

---

## Escena 4.4. La solicitud llega a tu banco · 1:17 · 26 s (780 frames) · [REAL]

### (a) Voz · 28 palabras · ~11.2 s de lectura

> Escribes tu celular. … A tu banco le llega una solicitud de pago CoDi por tu monto exacto. … La aceptas en tu app. Cada comensal tiene su propio cobro.

Tono: sobrio y claro; deja respirar mientras se ve la app del banco.

### (b) Pantalla

[REAL]

### (d) Qué se graba

Dos tomas pegadas: (a) celular A, pantalla de espera de Mesa «Abre la app de tu banco y acepta la solicitud de $X» con el monto exacto; (b) la solicitud push CoDi llegando a la app del banco y el comensal aceptándola. Cuidar nombres, saldos y número de cuenta (difuminar). [CONFIRMAR EN LA PRUEBA REAL] si el banco deja grabar la pantalla; si no, grabar el celular con una segunda cámara o celular.

Tomas: T7, T8 (ver `tomas.md`). Duración útil en el video: 26 s; se graban más segundos para editar.

---

## Escena 4.5. Mesa reacciona · 1:43 · 16 s (480 frames) · [REAL]

### (a) Voz · 27 palabras · ~10.8 s de lectura

> Cuando el banco confirma, Mesa se entera, y la mesa se actualiza sola. … El comensal ve que ya pagó. El mesero ve quién pagó y cuánto falta.

Tono: sobrio al inicio; sube un poco la energía en la palomita limón.

### (b) Pantalla

[REAL]

### (d) Qué se graba

Pantalla dividida. Izquierda: celular A pasa a «¡Listo, pagaste tu parte!» con el limón y la palomita (primera vez que sale el limón en el video real). Derecha: panel del mesero, A cambia a «Pagado» y «Falta $X» baja. Rótulo breve: «Mesa recibió la confirmación». [CONFIRMAR EN LA PRUEBA REAL] si la confirmación llegó por webhook de Pey (`codi.pn.payment_received`) o por la consulta de respaldo; el rótulo y la voz se ajustan a lo que pasó (la voz ya es neutra: «Mesa se entera»).

Tomas: T9, T10, T11 (ver `tomas.md`). Duración útil en el video: 16 s; se graban más segundos para editar.

---

## Escena 4.6. Cierre de mesa y recibo · 1:59 · 18 s (540 frames) · [REAL]

### (a) Voz · 39 palabras · ~15.6 s de lectura

> La mesa se cierra solo cuando se cubre el cien por ciento de la cuenta. … Y cada quien puede guardar su recibo, que se imprime en pantalla y se baja en PDF. Es un recibo simbólico, no una factura.

Tono: sobrio con el cien por ciento; juguetón al ver el recibo.

### (b) Pantalla

[REAL]

### (d) Qué se graba

Pagan B y C (cortes rápidos de sus solicitudes aceptadas). El panel baja a «Falta $0.00», aparece «Cubierta al 100 %», el mesero toca «Cerrar mesa» y sale «Mesa cerrada · $… pagados». En el celular de A: «¡La mesa quedó pagada! Gracias.», y el **recibo simbólico** se imprime en pantalla (animación de ticket) y se guarda en PDF (se ve el archivo descargado). [CONFIRMAR EN LA PRUEBA REAL]: que el recibo y el PDF funcionen en el celular usado, y que el panel marque el cierre sin pagos extra.

Tomas: T12, T13, T14 (ver `tomas.md`). Duración útil en el video: 18 s; se graban más segundos para editar.

---

## Escena 4.7. Tu marca · 2:17 · 12 s (360 frames) · [REAL]

### (a) Voz · 23 palabras · ~9.2 s de lectura

> Cada restaurante puede ponerle su marca: su nombre, su logo, sus colores y su letra. Esto es un ejemplo, con un restaurante inventado.

Tono: amable y claro; no es venta, es una capacidad del producto.

### (b) Pantalla

[REAL]

### (d) Qué se graba

Una copia de Mesa con la **marca de ejemplo** de un restaurante **ficticio** (nombre, logo, paleta y tipografía propios; el equipo lo inventa y no es un cliente real). Grabación de pantalla: la app del comensal (o el panel del mesero) con la marca de Mesa y, con un corte o un cambio animado, la misma pantalla con la marca del restaurante ficticio: título, botón principal, colores y logo. Se muestra el mismo flujo, no uno distinto. Rótulo: «Ejemplo: restaurante ficticio». Opcional [BLENDER]: transición de 1 s (30 frames) en la que las losetas de Mesa se «giran» y cambian de color. [CONFIRMAR CUANDO ESTÉ LA MARCA DE EJEMPLO]

Tomas: T15 (ver `tomas.md`). Duración útil en el video: 12 s; se graban más segundos para editar.

---

## Escena 5. Por qué importa · 2:29 · 14 s (420 frames) · [BLENDER]

### (a) Voz · 31 palabras · ~12.4 s de lectura

> Dividir la cuenta por platillo ya existe. Lo que suma Mesa: cada comensal paga con su propio cobro CoDi, sin cambiar la caja del restaurante, y la mesa se cierra completa.

Tono: honesto y tranquilo; sin vender de más.

### (b) Pantalla

[BLENDER]

### (c) Escena 3D

- **Objetos y paleta:** Fondo mango `#ffc233` con una franja uva `#6a2bd8` abajo. Tres losetas grandes redondeadas (blancas, contorno tinta, sombra dura desplazada) con textos: «Un cobro CoDi por comensal.», «Sin app, sin cuenta, sin integrar tu caja.», «Una sola cuenta para el mesero.». Iconos 3D simples encima: un celular, una puerta de entrada sin cerradura (o el mismo celular con QR) y un ticket. **Sin limón.**
- **Cámara:** Plano frontal casi ortogonal (lente 85 mm para evitar distorsión) con un leve paneo horizontal de 8°.
- **Duración:** 420 frames a 30 fps (14 s).
- **Qué se anima:** Cada loseta entra desde abajo con rebote, una por una, en el momento en que la voz nombra la idea (frames 50, 160, 290). Al terminar, las tres se acomodan en fila y se mecen 2° en bucle. Si hay una loseta con el texto «Dividir por platillo ya existe», es opcional y va primero, en tinta suave `#564c6e`, a modo de honestidad.

---

## Escena 6. Cierre · 2:43 · 10 s (300 frames) · [BLENDER + REAL opcional]

### (a) Voz · 17 palabras · ~6.8 s de lectura

> Mesa. Una cuenta, y cada quien paga lo suyo. … Pruébala en la dirección que ves en pantalla.

Tono: juguetón y cálido; última frase firme.

### (b) Pantalla

[BLENDER]

### (c) Escena 3D

- **Objetos y paleta:** Vuelve la mesa del gancho, ahora con **una sola cuenta** (un ticket blanco en el centro, sin cifras legibles) y los cinco avatares con una palomita limón `#22d883` sobre la cabeza. Texto «Mesa» y el lema. Rótulo de URL abajo como texto editable (se rellena en edición con la dirección real de la demo).
- **Cámara:** Parte del plano cenital del gancho y baja a un plano a 30° frontal, lente 50 mm, terminando en el logotipo.
- **Duración:** 300 frames a 30 fps (10 s).
- **Qué se anima:** Las 5 palomitas limón aparecen una tras otra con rebote (es el clímax de color: el limón solo sale aquí porque ya pagaron). El ticket se imprime hacia arriba (extrusión) y se acomoda. El texto «Mesa» y el lema entran con rebote. Los últimos 2 s se dejan fijos para el rótulo de URL. **Opcional**: una toma real corta de la gente de la prueba (solo con consentimiento firmado) entre los frames 120 y 220; si no hay consentimiento, se queda solo la animación.

---

## Marca blanca (escena 4.7)

Jorge pidió que el white label salga en el video. Es una capacidad del producto: cada restaurante puede usar su propia marca. La voz **no** dice que ya haya restaurantes usándolo, no da nombres de clientes y no inventa cifras. El restaurante del ejemplo es ficticio y así se rotula. Es la única escena [REAL] que sale de una copia de Mesa con otra marca; el resto usa la marca de Mesa. Pendiente: [CONFIRMAR CUANDO ESTÉ LA MARCA DE EJEMPLO].

## Regla del faltante (R7)

No entra en el video. Aunque Mesa vence el cobro a los 10 minutos con su reloj, no se ha probado de punta a punta con un pago real. Solo se graba si la prueba lo muestra funcionando completo (toma de respaldo B2 en `tomas.md`); si no, no se menciona.

## Cobertura contra los criterios (`AGENTS.md` §2.1)

| Criterio | Dónde |
|---|---|
| Uso de CoDi y del API de Pey (30 %) | 4.3 a 4.6: Mesa genera el cobro push por comensal, llega a la app del banco, Mesa reacciona a la confirmación y cierra la mesa. Es la mayor parte del video |
| Impacto y relevancia (25 %) | Escenas 1, 2 y 5, sin cifras inventadas |
| Ejecución técnica (15 %) | Flujo completo real de 4.1 a 4.6, con el recibo |
| Experiencia y diseño (15 %) | 4.2 y 4.3 (sin instalar nada) y el estilo del brandbook en las escenas 3D |
| Originalidad (15 %) | Reclamo por platillo y «Para toda la mesa» (4.2), regla de cierre (4.6) |

Lo que diga la voz sobre el API debe coincidir con `docs/entrega/descripcion.md`. Esa descripción todavía habla del cobro por QR; hay que actualizarla al push CoDi antes de entregar (fuera de esta carpeta, pendiente de Jorge).

## Lista de verificación antes de subir

- [ ] Dura 3:00 o menos (medir el archivo final).
- [ ] Público o accesible por enlace; abrirlo sin sesión iniciada; disponible hasta el 31 de enero de 2027.
- [ ] Español; voz clara.
- [ ] Se ve que Mesa genera el cobro CoDi y reacciona al resultado, en producción, sin simulaciones.
- [ ] Todas las marcas [CONFIRMAR EN LA PRUEBA REAL] se resolvieron con un pago real y se quitaron.
- [ ] Consentimiento firmado de toda persona identificable, incluida Bella (reglamento 9.5).
- [ ] Sin llaves, `.env`, número de cuenta, celular completo, saldos ni nombres del banco visibles.
- [ ] Sin logos ni colores de CoDi, Pey o Banxico en lo que hace el equipo; las marcas que salgan solas en la app del banco son de terceros y se tapan o se dejan fuera de foco si se puede.
- [ ] No afirma ahorro frente a tarjeta, «nadie adelanta» ni «sin reembolsos».
- [ ] Fuentes, música y modelos 3D de terceros en `docs/terceros.md`.
