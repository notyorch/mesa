# Guion del video de 3 minutos (#18)

> **Nota (15 dic 2026): guion de respaldo.** La animación ya no será en three.js: Jorge la hace en Blender y Bella graba la voz. El guion vigente es [`guion-blender.md`](guion-blender.md) (voz en [`voz-bella.md`](voz-bella.md), técnica en [`blender-escenas.md`](blender-escenas.md)). Este archivo se conserva solo como respaldo; su demo describe el cobro por QR, no el push CoDi de hoy.


Borrador para aprobación de Jorge. Responsable de producción: Isa. Fuentes: `AGENTS.md` (§1, §2, §3.4, §8), `diseno/README.md` (secciones 1, 6 y "Para Isa") y [reglamento](https://hackatonmexico.com/reglas).

**Duración total: 2:50** (10 s de margen bajo el límite de 3:00).
**Demo real: 1:35 (56% del video).** Es la parte más larga a propósito: el reglamento exige mostrar el flujo CoDi funcionando, y el criterio de uso de CoDi y API pesa 30%.

## Marcas que se usan

- **[ANIMACIÓN]** escena explicativa en three.js con voz en off.
- **[REAL]** grabación de pantalla o de celular del flujo en producción. Nada simulado.
- **[PENDIENTE DE DEMO REAL]** la escena depende de que el cobro real funcione. Hoy no existe. No se puede grabar ni dar por buena hasta la prueba interna del 13 dic (#21).

## Estructura (formato de video viral corto)

| # | Bloque | Tiempo | Duración | Tipo |
|---|---|---|---|---|
| 1 | Gancho | 0:00–0:08 | 8 s | ANIMACIÓN |
| 2 | Problema | 0:08–0:25 | 17 s | ANIMACIÓN |
| 3 | Solución (la idea) | 0:25–0:40 | 15 s | ANIMACIÓN |
| 4 | Prueba: demo real | 0:40–2:15 | 95 s | REAL [PENDIENTE DE DEMO REAL] |
| 5 | Por qué importa | 2:15–2:35 | 20 s | ANIMACIÓN + texto |
| 6 | Cierre | 2:35–2:50 | 15 s | ANIMACIÓN + REAL |

Total: 8 + 17 + 15 + 95 + 20 + 15 = 170 s = 2:50.

## Tono y reglas de estilo (de `diseno/README.md`)

- Voz amistosa, tuteo, frases cortas, sin tecnicismos. Juguetona al celebrar (unirse, elegir, pagar) y **sobria al hablar de dinero**: los montos se dicen exactos y sin exclamaciones.
- Paleta de las escenas animadas: uva de protagonista; rosa, alberca y mango para formas y fondo. **El limón aparece solo cuando alguien paga.** La palomita del pago es el clímax.
- Movimiento con rebote corto en lo que aparece. Formas redondas con contorno oscuro y sombra dura, sin degradados.
- Sin logos, colores ni tipografía de CoDi, Pey o Banxico. Se nombran solo en la voz o como texto.
- Montos siempre como `$203.50`, con dos decimales.
- Textos en pantalla copiados de `diseno/contenido.md`. Los que salgan de la interfaz real se graban tal cual.
- Fuentes de las animaciones: Bricolage Grotesque 800 y Figtree. En three.js requieren `troika-three-text` o `facetype.js`. Anotarlo en `docs/terceros.md`.

---

## Escena 1. Gancho · 0:00–0:08 · 8 s · [ANIMACIÓN]

**En pantalla:** fondo mango. Cinco tarjetas (losetas redondeadas) vuelan hacia el centro y se amontonan. Texto grande en Bricolage: "La cuenta. Cinco tarjetas. Un lío." Corte seco al siguiente bloque.

**Voz en off:**
> "¿Cuántas tarjetas se pasan en tu mesa cuando llega la cuenta?"

Nota: el gancho es una pregunta que el espectador contesta con "demasiadas". Nada de logo ni presentación antes.

## Escena 2. Problema · 0:08–0:25 · 17 s · [ANIMACIÓN]

**En pantalla:** una mesa vista desde arriba con cinco avatares. Una mano pasa una tarjeta, otra la devuelve. Aparece un papelito con la cuenta que se tacha y se vuelve a escribir. Un reloj gira. Colores apagados (uva y gris), sin limón.

**Voz en off:**
> "Comes con amigos y al final alguien tiene que dividir todo. Uno adelanta, los demás dicen 'luego te pago', las entradas se reparten a ojo y el mesero tarda en cobrar. La mesa tarda en irse y nadie queda del todo contento."

Nota de cuidado: aquí se describe el problema de hoy. No se promete todavía que Mesa elimina los reembolsos.

## Escena 3. Solución · 0:25–0:40 · 15 s · [ANIMACIÓN]

**En pantalla:** aparece el logotipo "Mesa" (solo texto) y el lema "Una cuenta, y *cada quien paga lo suyo*." con la segunda mitad resaltada en mango. Después, tres pasos como losetas que entran con rebote: "Escanea el QR", "Toca lo tuyo", "Paga con CoDi".

**Voz en off:**
> "Mesa es una cuenta para toda la mesa. Escaneas el QR, tocas lo que te comiste y pagas tu parte con CoDi. Sin instalar nada y sin crear cuenta."

## Escena 4. Prueba: demo real · 0:40–2:15 · 95 s · [REAL] [PENDIENTE DE DEMO REAL]

Se graba con la mesa interna de 3 personas (Ana, Beto y Carla en el caso de `AGENTS.md` §3.4) con montos pequeños de $1 o $2 que después se devuelven. Los $530 de la cuenta del ejemplo se usan solo en las animaciones y en la explicación. En la grabación real los montos son los de la prueba y deben leerse tal cual salen.

Todas las subescenas siguientes dependen de que el cobro real funcione. Ninguna se puede sustituir por una animación.

### 4.1 El mesero abre la mesa · 0:40–0:50 · 10 s · [REAL] [PENDIENTE DE DEMO REAL]

**En pantalla:** panel del mesero (tablet o navegador). Captura la cuenta, abre la mesa y aparece el QR. Se ve "Falta" con el total completo.

**Voz en off:**
> "Esto es en vivo. El mesero abre la mesa, captura la cuenta y le sale un QR. No cambia su caja ni su forma de trabajar."

### 4.2 Los comensales escanean y reclaman · 0:50–1:10 · 20 s · [REAL] [PENDIENTE DE DEMO REAL]

**En pantalla:** celular del comensal. Escanea el QR y entra a "¡Hola! Estás en la Mesa …". Toca sus platillos. Un platillo se comparte entre dos y otro se manda a "Para toda la mesa". Se ve la parte de cada quien. Pantalla dividida con otro celular para mostrar que son dos comensales distintos.

**Voz en off:**
> "Cada quien escanea y toca lo suyo. Si un platillo es de dos, se divide entre los dos. Lo de toda la mesa se reparte entre todos."

### 4.3 Revisa su total y genera su cobro · 1:10–1:25 · 15 s · [REAL] [PENDIENTE DE DEMO REAL]

**En pantalla:** pantalla "Tu total" con subtotal, propina del 10% editable y total. Un dedo cambia la propina y regresa. Toca "Listo, generar mi cobro". Primer plano del monto. Sin exclamaciones junto al monto.

**Voz en off (tono sobrio):**
> "Ves tu consumo, la propina sugerida del diez por ciento, que puedes cambiar, y el total. Al tocar listo, Mesa genera tu propio cobro por CoDi, con tu monto exacto."

Este es el momento que cumple el requisito del reglamento: el proyecto genera el Mensaje de Cobro CoDi. Debe verse en pantalla el cobro generado (QR, notificación o enlace) y que viene de Mesa.

### 4.4 Paga desde su banco · 1:25–1:40 · 15 s · [REAL] [PENDIENTE DE DEMO REAL]

**En pantalla:** grabación del celular. Llega el cobro (QR, notificación o enlace), se abre la app del banco, se confirma el pago. Se muestra la pantalla de pago del banco con cuidado de no enseñar datos personales ni número de cuenta. Se ve la cuenta regresiva `m:ss` de la pantalla de pago de Mesa.

**Voz en off:**
> "Pagas desde la app de tu banco, con CoDi. Cada comensal tiene su propio cobro."

### 4.5 Mesa reacciona al resultado · 1:40–2:00 · 20 s · [REAL] [PENDIENTE DE DEMO REAL]

**En pantalla:** pantalla dividida. Izquierda, celular del comensal: aparece "¡Listo, pagaste tu parte!" y, **por primera vez en el video, el limón con la palomita**. Derecha, panel del mesero: esa persona cambia a "Pagado" y el contador baja de "Falta $X" a un monto menor. Se muestra, como texto en un rótulo breve, que Mesa recibió el aviso de estatus (webhook) de Pey y por eso se actualizó sola.

**Voz en off:**
> "Cuando el banco confirma, Pey le avisa a Mesa y la mesa se actualiza sola. El comensal ve que pagó su parte. El mesero ve quién ya pagó y cuánto falta."

Este es el segundo requisito del reglamento: reaccionar al resultado del cobro. Aquí debe verse la reacción real, no una animación.

### 4.6 La mesa se cierra · 2:00–2:15 · 15 s · [REAL] [PENDIENTE DE DEMO REAL]

**En pantalla:** pagan los comensales restantes y el panel baja hasta "Falta $0.00". Aparece "Cubierta al 100%", se habilita "Cerrar mesa" y el mesero la cierra. Rótulo: "Mesa cerrada · $… pagados". Un cierre festivo con "¡La mesa quedó pagada! Gracias.".

**Voz en off:**
> "La mesa se cierra solo cuando se cubre el cien por ciento de la cuenta. Una cuenta, cerrada."

**Alternativa si no alcanza el tiempo de grabación:** mostrar solo dos de los tres pagos completos y cortar al cierre. Nunca simular un pago que no ocurrió.

**Regla del faltante (R7):** no entra en la demo principal. Ya no depende de que Pey cancele un cobro: Mesa vence el cobro con su propio reloj a los 10 minutos. Solo aparece si la prueba interna lo muestra funcionando de punta a punta (vence, otro comensal cubre o el mesero cobra de la forma tradicional). Si no, no se menciona en el video. Marcar como [PENDIENTE DE DEMO REAL] y decidir tras #21.

## Escena 5. Por qué importa · 2:15–2:35 · 20 s · [ANIMACIÓN + texto]

**En pantalla:** tres losetas con rebote, cada una con una frase corta:
1. "Un cobro CoDi por comensal."
2. "Sin app, sin cuenta, sin integrar tu caja."
3. "Una sola cuenta para el mesero."
Fondo mango y uva. Sin limón.

**Voz en off:**
> "Dividir la cuenta por platillo ya existe. Lo que Mesa suma es que cada comensal paga con su propio cobro CoDi, que funciona en cualquier restaurante sin cambiar su caja, y que la mesa se cierra completa. El mesero cobra y cierra una sola cuenta."

Notas de honestidad (de `AGENTS.md` §8.2):
- Se dice que dividir por platillo ya existe.
- No se afirma que CoDi cueste menos que la tarjeta. Es una hipótesis por validar.
- No se dice "nadie adelanta" ni "sin reembolsos" mientras #11 siga abierto.

## Escena 6. Cierre · 2:35–2:50 · 15 s · [ANIMACIÓN + REAL]

**En pantalla:** vuelve la mesa del gancho, ahora con una sola cuenta y todos los avatares con palomita limón. Luego, una toma real corta de la gente de la prueba levantando el celular o brindando (solo con consentimiento firmado). Logotipo "Mesa" y lema. Rótulo con la URL de la demo pública (`mesa.ichkin.com` si queda lista, de lo contrario la que se publique).

**Voz en off:**
> "Mesa. Una cuenta, y cada quien paga lo suyo. Pruébala en la dirección que ves en pantalla."

La toma real del cierre es opcional. Si no hay consentimiento firmado de quien salga, se usa solo la animación.

---

## Revisión contra los criterios de evaluación (`AGENTS.md` §2.1)

### Uso de CoDi y del API de Pey (30%)

| Qué pide | Dónde lo cubre el guion |
|---|---|
| Generar el Mensaje de Cobro CoDi | 4.3 y 4.4: el cobro se genera en Mesa y llega al comensal |
| Reaccionar a su resultado (webhook de estatus) | 4.5: se ve que Mesa se actualiza al recibir el aviso, y el panel cambia |
| Cobro por comensal con monto fijo | 3, 4.3 y 5 |
| Ambiente productivo, nada simulado | Toda la escena 4 es grabación real. Es el 56% del tiempo |

Ajuste hecho tras la revisión: el rótulo del webhook en 4.5 y el cierre de mesa en 4.6 se dejaron en pantalla suficiente tiempo para que el jurado los lea sin pausar. Lo que se diga del API en el video debe coincidir con la descripción de 500 palabras de la entrega.

### Impacto y relevancia (25%)

| Qué pide | Dónde lo cubre el guion |
|---|---|
| Problema cotidiano y reconocible | Escenas 1 y 2 (25 s) |
| Beneficio para comensal, mesero y restaurante | Escenas 3, 4.1 y 5 |
| Sin exagerar | La escena 5 reconoce lo que ya existe y no afirma ahorro de costos |

Pendiente: no hay cifras propias de impacto. No se dice ninguna. Si el equipo consigue un dato verificable, se agrega a la escena 5 con su fuente.

### Otros criterios

- **Experiencia y diseño (15%):** se ve el flujo móvil sin instalar nada (4.2 a 4.4) y el estilo del brandbook.
- **Originalidad (15%):** reclamo por platillo y "Para toda la mesa" (4.2) y la regla de cierre (4.6).
- **Ejecución técnica (15%):** el flujo completo se ve funcionando, de punta a punta, en producción.

---

## Lista de verificación del reglamento

Antes de subir el video, marcar cada punto. Fuente: [reglamento](https://hackatonmexico.com/reglas) y `AGENTS.md` §2.2.

- [ ] Dura **3:00 o menos** (objetivo 2:50). Medir el archivo final, no el guion.
- [ ] Es **público o accesible por enlace** (§10.1.3). Abrir el enlace en una ventana sin sesión iniciada.
- [ ] Está en **español** (§6.7) y la voz es clara.
- [ ] Muestra el flujo completo: Mesa **genera el Mensaje de Cobro CoDi** y **reacciona al resultado** (webhook).
- [ ] **Sin integraciones simuladas ni decorativas.** La escena 4 es grabación real en producción.
- [ ] Se ve el flujo **funcionando**. Lo animado no sustituye ninguna parte de la demo.
- [ ] Todas las escenas marcadas [PENDIENTE DE DEMO REAL] se grabaron con el cobro real y la marca se quitó.
- [ ] **Consentimiento** firmado de toda persona identificable (§9.5). Ver `docs/video/tomas.md`.
- [ ] Sin credenciales, llaves, números de cuenta ni datos personales visibles en pantalla.
- [ ] Sin logos ni colores de CoDi, Pey o Banxico. Nada sugiere un producto oficial.
- [ ] No afirma que CoDi cueste menos que la tarjeta.
- [ ] No dice "nadie adelanta" ni "sin reembolsos" mientras #11 siga abierto.
- [ ] Disponible al menos hasta el 19 dic (resultados) y **hasta el 31 ene 2027** (§10.5). Elegir una plataforma que no borre el video y no cambiarlo de enlace.
- [ ] El enlace del video funciona el 14 dic, antes de entregar. Una entrega con video que no funciona cuenta como no entregada (§10.3).
- [ ] El uso de IA en el video no necesita declararse (§9.2 y §9.3). Si se usó material de terceros (fuentes, música, librerías), está en `docs/terceros.md`.

## Pendientes

- La plataforma de alojamiento del video no está definida. El reglamento no la especifica.
- La URL final de la demo pública depende de Jorge.
- Aprobación del guion y de la lista de tomas por Jorge (criterio de #18).
- Si #11 se resuelve, se puede reforzar el mensaje de "cada quien paga en el momento" en las escenas 3 y 5. Hasta entonces, queda como está.
